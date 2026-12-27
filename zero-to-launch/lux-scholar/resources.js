// Lux bootcamp resources: a list of days, and a viewer that shows each guide as page images (no PDF is ever sent).
(() => {
  const API = '/api/lux-resources', $ = id => document.getElementById(id);
  const T = {
    en: { h1: 'Bootcamp resources', lede: 'Guides and assignments for the AI Product Bootcamp, one day at a time.', loading: 'Loading…', back: 'All resources', view: 'View', locked: 'Locked', soon: 'Not open yet',
      failed: 'This didn’t load. Check your connection and refresh the page.', notOpen: 'This one isn’t open yet.', retry: 'Load this page again', copied: 'Copied', copyFail: 'Couldn’t copy', copy: 'Copy this text', day: n => `Day ${n}`, title: 'Bootcamp resources' },
    zh: { h1: '实战营学习资料', lede: 'AI 产品实战营的指南与作业，按天整理。资料内容为英文。', loading: '加载中…', back: '全部资料', view: '查看', locked: '未开放', soon: '尚未开放',
      failed: '加载失败，请检查网络后刷新页面。', notOpen: '这份资料尚未开放。', retry: '重新加载本页', copied: '已复制', copyFail: '复制失败', copy: '复制这段文字', day: n => `第 ${n} 天`, title: '实战营学习资料' },
  };
  const LOCK = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';
  const ARROW = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>';
  const COPY = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h8"/></svg>';
  let lang = 'en', days = null, failed = false, current = null, urls = [], watcher = null, listScroll = 0, run = 0;
  try { lang = localStorage.getItem('lux-lang') || lang; } catch {}
  if (!T[lang]) lang = 'en';
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const icon = (e, svg) => { e.insertAdjacentHTML('beforeend', svg); return e; };

  function date(iso) {
    return new Intl.DateTimeFormat(lang === 'zh' ? 'zh-CN' : 'en-GB', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }).format(new Date(iso + 'T00:00:00Z'));
  }
  function render() {
    const t = T[lang];
    document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
    document.querySelectorAll('[data-t]').forEach(e => { e.textContent = t[e.dataset.t]; });
    document.querySelectorAll('[data-lang]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.lang === lang)));
    $('message').hidden = Boolean(days); $('message').textContent = failed ? t.failed : t.loading;
    if (!current) document.title = t.title + ' | Lux Scholar × Arena School';
    else $('doc-title').textContent = current.title[lang];
    if (!days) return;
    $('days').replaceChildren(...days.map(d => {
      const s = el('section', 'day' + (d.open ? '' : ' locked')), h = el('header'), list = el('ul', 'docs');
      h.append(el('h2', '', t.day(d.day)), el('p', 'date', date(d.date)));
      for (const x of d.docs) {
        const li = el('li'), card = el(d.open ? 'button' : 'div', 'doc'), words = el('span');
        words.append(el('b', '', x.title[lang]), el('span', '', x.about[lang]));
        card.append(words, d.open ? icon(el('span', 'go', t.view), ARROW) : icon(el('span', 'go', t.locked), LOCK));
        if (d.open) { card.type = 'button'; card.addEventListener('click', () => { listScroll = scrollY; location.hash = x.id; }); }
        li.append(card); list.append(li);
      }
      if (!d.docs.length) { const e = icon(el('li', 'empty'), LOCK); e.append(t.soon); list.append(e); }
      s.append(h, list); return s;
    }));
  }
  async function loadDays() {
    try {
      const r = await fetch(API, { cache: 'no-store' }), data = await r.json();
      if (!r.ok || !data.ok) throw 0;
      days = data.days; failed = false;
    } catch { if (!days) failed = true; }
    render();
  }

  let toastTimer;
  function toast(text) { const e = $('toast'); e.textContent = text; e.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => e.classList.remove('on'), 1600); }
  async function copy(text) {
    let ok = false;
    try { await navigator.clipboard.writeText(text); ok = true; } catch {
      const a = el('textarea'); a.value = text; a.readOnly = true; a.style.cssText = 'position:fixed;top:0;opacity:0;font-size:16px';
      document.body.append(a); a.select(); a.setSelectionRange(0, text.length);
      try { ok = document.execCommand('copy'); } catch {} a.remove();
    }
    toast(ok ? T[lang].copied : T[lang].copyFail);
  }
  async function loadPage(box, id, n, mine) {
    try {
      const r = await fetch(`${API}?doc=${encodeURIComponent(id)}&page=${n}`, { headers: { 'X-Arena-Viewer': '1' } });
      if (!r.ok) throw 0;
      const url = URL.createObjectURL(await r.blob());
      if (mine !== run) return URL.revokeObjectURL(url);
      urls.push(url); box.style.backgroundImage = `url("${url}")`;
    } catch {
      if (mine !== run) return;
      const b = el('button', 'retry', T[lang].retry); b.type = 'button';
      b.addEventListener('click', () => { b.remove(); loadPage(box, id, n, mine); }); box.append(b);
    }
  }
  function closeViewer() {
    run++; current = null; watcher?.disconnect(); urls.forEach(u => URL.revokeObjectURL(u)); urls = [];
    $('pages').replaceChildren(); $('viewer').hidden = true; $('home').hidden = false; render(); scrollTo(0, listScroll);
  }
  async function openDoc(id) {
    closeViewer(); const mine = ++run;
    $('home').hidden = true; $('viewer').hidden = false; $('doc-title').textContent = ''; $('count').textContent = ''; $('viewer-message').textContent = T[lang].loading; scrollTo(0, 0);
    let doc;
    try {
      const r = await fetch(`${API}?doc=${encodeURIComponent(id)}`, { cache: 'no-store' });
      if (mine !== run) return;
      if (r.status === 403 || r.status === 404) { $('viewer-message').textContent = T[lang].notOpen; return; }
      doc = await r.json(); if (!doc.ok) throw 0;
    } catch { if (mine === run) $('viewer-message').textContent = T[lang].failed; return; }
    if (mine !== run) return;
    current = doc; $('viewer-message').textContent = ''; $('doc-title').textContent = doc.title[lang]; document.title = doc.title[lang] + ' | Arena School';
    const total = doc.pages.length, boxes = doc.pages.map((p, i) => {
      const box = el('div', 'page'); box.dataset.n = i + 1;
      const words = el('div'); words.setAttribute('role', 'img'); words.setAttribute('aria-label', p.text); words.style.cssText = 'position:absolute;inset:0'; box.append(words);
      const place = (e, [x, y, w, h]) => { e.style.cssText = `left:${x * 100}%;top:${y * 100}%;width:${w * 100}%;height:${h * 100}%`; };
      for (const k of p.links) {
        const a = el(k.page ? 'button' : 'a', 'hot'); place(a, k.box); a.setAttribute('aria-label', k.label);
        if (k.page) { a.type = 'button'; a.addEventListener('click', () => boxes[k.page - 1].scrollIntoView()); }
        else if (/^https:\/\//.test(k.href)) { a.href = k.href; a.target = '_blank'; a.rel = 'noopener noreferrer'; }
        box.append(a);
      }
      for (const c of p.copies) {
        const b = icon(el('button', 'copy'), COPY); b.type = 'button'; b.style.top = c.box[1] * 100 + '%';
        // Two boxes side by side: the left one's button is small and sits inside its empty right end.
        if (c.box[0] + c.box[2] < .7) { b.classList.add('in'); b.style.right = `${(1 - c.box[0] - c.box[2]) * 100 + .4}%`; b.style.height = c.box[3] * 100 + '%'; }
        b.setAttribute('aria-label', T[lang].copy); b.title = T[lang].copy; b.addEventListener('click', () => copy(c.text)); box.append(b);
      }
      return box;
    });
    $('pages').replaceChildren(...boxes); $('doc-title').focus({ preventScroll: true });
    const seen = new Set();
    watcher = new IntersectionObserver(list => list.forEach(e => {
      const n = Number(e.target.dataset.n);
      if (e.isIntersecting && !seen.has(n)) { seen.add(n); loadPage(e.target, id, n, mine); }
    }), { rootMargin: '1200px 0px' });
    boxes.forEach(b => watcher.observe(b));
    count(total);
  }
  function count(total = $('pages').children.length) {
    if (!current || !total) return;
    const boxes = [...$('pages').children], n = Math.max(1, boxes.filter(b => b.getBoundingClientRect().top < innerHeight / 2).length);
    $('count').textContent = `${n} / ${total}`;
  }
  function route() { const id = location.hash.slice(1); if (/^[a-z0-9-]+$/.test(id)) openDoc(id); else if (!$('viewer').hidden) { closeViewer(); loadDays(); } }

  addEventListener('scroll', () => count(), { passive: true });
  addEventListener('hashchange', route);
  $('back').addEventListener('click', () => { history.pushState(null, '', location.pathname + location.search); closeViewer(); loadDays(); });
  $('viewer').addEventListener('contextmenu', e => e.preventDefault());
  $('viewer').addEventListener('dragstart', e => e.preventDefault());
  document.querySelectorAll('[data-lang]').forEach(b => b.addEventListener('click', () => { lang = b.dataset.lang; try { localStorage.setItem('lux-lang', lang); } catch {} render(); }));
  // A day opened during class shows up when students come back to the page.
  document.addEventListener('visibilitychange', () => { if (!document.hidden && $('viewer').hidden) loadDays(); });
  render(); loadDays(); route();
})();
