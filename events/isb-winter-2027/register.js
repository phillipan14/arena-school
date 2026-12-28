// ISB winter 2027 registration: language, the steps (start, then 1 form, 2 pay, 3 the parent WeChat group),
// validation and submission.
// The reference comes from the server after the registration is stored and is only the record key (and the ?ref= link).
// Parents put ISB-[child's name]-1 (deposit) and -2 (balance) in the payment note, built here from the name they typed.
// Every value is shown with textContent only, and the student's name is never logged or put in the URL.
(() => {
  'use strict';
  const API = '/api/isb-register';
  const REF = /^ISB-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}$/;
  const $ = s => document.querySelector(s);
  const form = $('#reg'), panel = $('#panel'), submit = $('#submit'), status = $('#status');
  const steps = { start: $('#step-start'), form: $('#step-form'), pay: $('#step-pay'), group: $('#step-group') };
  const REQUIRED = ['parentName', 'email', 'contact', 'studentName', 'grade', 'school', 'isbStudent'];
  const MSG = {
    required: ['Please fill in this field.', '请填写此项。'],
    email: ['Please enter a valid email address.', '请填写有效的邮箱地址。'],
    grade: ['Please choose a grade.', '请选择年级。'],
    isbStudent: ['Please choose yes or no.', '请选择“是”或“否”。'],
    pickupNames: ['Please list the adults doing drop-off and pick-up.', '请填写负责接送的成人姓名。'],
    check: ['Please check the highlighted fields.', '请检查标红的项目。'],
    network: ['Connection failed. Check your connection and try again. Your answers are still on this page.', '网络连接失败，请检查网络后重试。您填写的内容仍保留在本页。'],
    server: ['We could not save your registration just now. Please try again. Your answers are still on this page.', '暂时无法保存报名，请稍后重试。您填写的内容仍保留在本页。'],
    busy: ['Saving…', '正在提交…'],
    copied: ['Copied', '已复制'],
    copyFail: ['Press and hold the note to copy it', '长按备注即可复制'],
    copyIdFail: ['Press and hold the ID to copy it', '长按微信号即可复制'],
  };
  // The payment note. Same rule as the team view (registrations.js): trim, collapse inner spaces.
  const noteName = name => String(name == null ? '' : name).replace(/\s+/g, ' ').trim();
  const payNote = (name, n) => noteName(name) ? `ISB-${noteName(name)}-${n}` : '';
  const GENERIC = ['ISB-[child’s name]-', 'ISB-孩子姓名-'];   // when the pay step is reopened without the name
  const TITLE = ['Register · AI Fundamentals for Students @ International School of Beijing', '报名 · 学生AI基础营 · 北京顺义国际学校'];

  const params = new URLSearchParams(location.search);
  // ?lang=, then the language chosen on any page of the site (tools/lang_markup.py), then the first zh/en browser language.
  const LANG_KEY = 'arena.lang';
  const isLang = l => l === 'zh' || l === 'en';
  function savedLang() { try { return localStorage.getItem(LANG_KEY); } catch { return null; } }
  function browserLang() {
    const list = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || ''];
    const hit = Array.from(list, l => /^(en|zh)(?![a-z])/i.exec(l)).find(Boolean);
    return hit ? hit[1].toLowerCase() : 'en';
  }
  let lang = [params.get('lang'), savedLang()].find(isLang) || browserLang();
  let errors = {};          // field -> [en, zh]
  let statusMsg = null;     // [en, zh]
  let busy = false;
  let reference = '';
  let studentName = '';     // as typed on this screen; empty when the pay step is reopened from a link
  let submissionId = newId();
  let stepNow = 'start';
  let pushedGroup = false;  // step 3 was opened with pushState, so Back (and the phone's back button) returns to step 2

  const pick = pair => pair[lang === 'zh' ? 1 : 0];

  // Text with no awkward breaks: dates, amounts, ranges and payment notes never split, and the last two words
  // (English) or last four characters (Chinese) stay together, so no line ends with a lone word. DOM only, no HTML.
  // A payment note, ISB-[name]-1 or -2: the name's words, each stopping before a -1 or -2 that ends a word.
  const NOTE_END = '-[12](?![^\\s，。、：；（）“”.,;:!?])';
  const NOTE_WORD = `(?:(?!${NOTE_END})[^\\s，。、：；（）“”])+`;
  const KEEP = new RegExp([
    String.raw`(?:(?:Monday|Tuesday|Wednesday|Thursday|Friday), )?(?:January|December) \d{1,2}(?: to \d{1,2})?(?:, \d{4})?|\d{4}年\d{1,2}月\d{1,2}日(?:（周.）)?(?:至\d{1,2}日(?:（周.）)?)?|\d{1,2}月\d{1,2}日 周.|(?:Tue|Wed|Thu|Fri) · Jan \d|¥[\d,]+`,
    `ISB-${NOTE_WORD}(?: ${NOTE_WORD})*?${NOTE_END}`,
    String.raw`\d{1,2}:\d{2}(?: to |至)\d{1,2}:\d{2}|G?\d{1,2}(?: to |至)G?\d{1,2}|“[^”]{1,24}”|@ \w+|\(?jj-xiaohan\)?|Jing Jing`,
  ].join('|'), 'g');
  const PUNCT = /[\s，。、：；？！（）“”.,:;?!()]/;
  const segmenter = typeof Intl === 'object' && Intl.Segmenter ? new Intl.Segmenter('zh', { granularity: 'word' }) : null;
  // A payment note (ISB-[name]-1) stays on one line. A long one may wrap only between the name's words, with
  // "ISB-" kept on the first word and "-1" on the last; `split` is the length from which that is allowed.
  // Chinese copy may mark its phrases as {…}{…} (as the one-pager does): each phrase stays on one line, and the
  // braces are never shown.
  function setText(el, text, { split = 32 } = {}) {
    text = String(text == null ? '' : text);
    const groups = [];
    if (/[{}]/.test(text)) {
      let plain = '';
      for (const part of text.split(/([{}])/)) {
        if (part === '{') groups.push([plain.length, plain.length]);
        else if (part === '}') { if (groups.length) groups[groups.length - 1][1] = plain.length; }
        else plain += part;
      }
      text = plain;
    }
    // Flex and grid containers would turn each run into its own item, so they keep plain text.
    if (/flex|grid/.test(getComputedStyle(el).display)) { el.textContent = text; return; }
    const tail = !el.closest('h1');   // titles break at their own phrase boundary
    const ranges = groups.filter(([s, e]) => e > s);   // [start, end) runs that must not break inside
    KEEP.lastIndex = 0;
    for (let m; (m = KEEP.exec(text));) {
      if (!m[0]) { KEEP.lastIndex++; continue; }
      const s = m.index, e = s + m[0].length;
      if (m[0].startsWith('ISB-') && m[0].length >= split && m[0].includes(' ')) ranges.push([s, s + m[0].indexOf(' ')], [s + m[0].lastIndexOf(' ') + 1, e]);
      else ranges.push([s, e]);
    }
    const cjkShare = (text.match(/[\u3400-\u9fff]/g) || []).length / Math.max(1, text.replace(/\s/g, '').length);
    if (cjkShare > 0.3) {
      // Chinese: never break inside a word, and end on at least four characters.
      const segs = segmenter ? [...segmenter.segment(text)] : [...text].map((s, i) => ({ segment: s, index: i }));
      for (const s of segs) if (s.segment.length > 1 && /[\u3400-\u9fff]/.test(s.segment)) ranges.push([s.index, s.index + s.segment.length]);
      if (tail && text.length >= 10) {
        // The last line carries at least three Chinese characters and four characters overall.
        let n = 0, cjk = 0, k = segs.length;
        while (k > 0 && (n < 4 || cjk < 3)) { k--; const chars = [...segs[k].segment]; n += chars.filter(ch => !PUNCT.test(ch)).length; cjk += chars.filter(ch => /[\u3400-\u9fff]/.test(ch)).length; }
        if (text.length - segs[k].index <= 14) ranges.push([segs[k].index, text.length]);
      }
    } else {
      const words = text.trim().split(/\s+/);
      if (tail && words.length >= 4) ranges.push([text.lastIndexOf(' ', text.trimEnd().lastIndexOf(' ') - 1) + 1, text.length]);
    }
    if (!ranges.length) { el.textContent = text; return; }
    // Merge overlapping runs; touching runs stay separate so a line may still break between them.
    ranges.sort((x, y) => x[0] - y[0] || y[1] - x[1]);
    const merged = [];
    for (const r of ranges) { const last = merged[merged.length - 1]; if (last && r[0] < last[1]) last[1] = Math.max(last[1], r[1]); else merged.push([...r]); }
    const out = []; let at = 0;
    for (const [s, e] of merged) {
      if (s > at) out.push(document.createTextNode(text.slice(at, s)));
      const span = document.createElement('span'); span.className = 'nw'; span.textContent = text.slice(s, e); out.push(span);
      at = e;
    }
    if (at < text.length) out.push(document.createTextNode(text.slice(at)));
    el.textContent = ''; out.forEach(n => el.appendChild(n));
  }
  // Phones with a larger text size (WeChat's font setting on Android, accessibility settings) can make a kept-together
  // run wider than its box. Let only those runs wrap, so the page never scrolls sideways. Measure all, then change.
  function freeWide() {
    const wide = [];
    document.querySelectorAll('.nw').forEach(n => {
      const w = n.getBoundingClientRect().width;
      if (!w) return;   // hidden right now; checked again when it shows
      let box = n.parentElement;
      while (box && getComputedStyle(box).display === 'inline') box = box.parentElement;
      if (!box) return;
      const cs = getComputedStyle(box);
      const room = box.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      if (room > 0 && w > room + 0.5) wide.push(n);
    });
    wide.forEach(n => { n.className = 'nw-free'; });
  }
  let wideTimer;
  const freeWideSoon = () => { clearTimeout(wideTimer); wideTimer = setTimeout(freeWide, 120); };
  const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  function reveal(el) {
    if (typeof el.scrollIntoView === 'function') el.scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth', block: 'start' });
  }
  function newId() {
    const bytes = new Uint8Array(16);
    if (window.crypto && crypto.getRandomValues) crypto.getRandomValues(bytes);
    else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
    return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
  }

  function syncUrl() {
    const q = new URLSearchParams(location.search);
    q.set('lang', lang);
    if (reference) q.set('ref', reference); else q.delete('ref');
    try { history.replaceState(null, '', urlFor(q)); } catch { /* file:// previews */ }
  }
  // ?ref=…#pay reopens step 2 and ?ref=…#group step 3, like the link in the registration email.
  function urlFor(q) { return location.pathname + '?' + q.toString() + (reference ? (stepNow === 'group' ? '#group' : '#pay') : ''); }

  function applyLang() {
    const zh = lang === 'zh';
    document.documentElement.lang = zh ? 'zh-CN' : 'en';
    document.title = pick(TITLE);
    document.querySelectorAll('[data-en]').forEach(n => { if (n.tagName === 'OPTION') n.textContent = n.dataset[lang]; else if (!n.hasAttribute('data-note')) setText(n, n.dataset[lang]); });
    renderNote();
    document.querySelectorAll('[data-alt-en]').forEach(n => { n.alt = zh ? n.dataset.altZh : n.dataset.altEn; });
    document.querySelectorAll('[data-href-en]').forEach(n => { n.setAttribute('href', zh ? n.dataset.hrefZh : n.dataset.hrefEn); });
    document.querySelectorAll('[data-lang-en]').forEach(n => { n.lang = zh ? n.dataset.langZh : n.dataset.langEn; });
    syncPdfs();
    document.querySelectorAll('[data-lang]').forEach(n => n.setAttribute('aria-pressed', String(n.dataset.lang === lang)));
    renderErrors();
    if (busy) $('#submit-label').textContent = pick(MSG.busy);
    for (const b of copyButtons) { clearTimeout(b.timer); b.btn.classList.remove('is-done'); }
    syncUrl();
    freeWide();
  }

  // Schedule PDFs: hide a link whose file is not published yet, so no parent lands on a 404.
  const missing = new Set();
  function syncPdfs() {
    const links = [$('#pdf-main'), $('#pdf-alt')];
    links.forEach(a => { a.hidden = missing.has(a.getAttribute('href')); });
    $('.rg-pdf').hidden = links.every(a => a.hidden);
  }
  function checkPdfs() {
    if (typeof fetch !== 'function') return;
    for (const url of new Set([].concat(...[...document.querySelectorAll('[data-href-en]')].map(a => [a.dataset.hrefEn, a.dataset.hrefZh])))) {
      fetch(url, { method: 'HEAD', cache: 'no-store' })
        .then(r => { if (!r.ok) { missing.add(url); syncPdfs(); } })
        .catch(() => {});
    }
  }

  // Steps
  function show(step) {
    stepNow = step;
    for (const [k, el] of Object.entries(steps)) el.hidden = k !== step;
    panel.classList.toggle('is-start', step === 'start');
    document.body.classList.toggle('is-pay', step === 'pay' || step === 'group');   // phones: the panel comes first
    freeWide();
  }
  function openForm() {
    show('form');
    reveal(panel);
    $('#form-title').focus({ preventScroll: true });
  }
  // The deposit note (-1) and balance note (-2) for this child, or the generic pattern when the name is not known.
  const note = n => payNote(studentName, n) || pick(GENERIC) + n;
  function renderNote() {
    const known = Boolean(noteName(studentName));
    const deposit = note(1);
    setText($('#note'), deposit, { split: 0 });
    $('#note').classList.toggle('is-long', deposit.length > 18);
    setText($('#note-memo'), deposit);
    $('#copy').hidden = !known;   // a pattern is not something to paste
    $('#note-help').hidden = !known;
    $('#note-help-generic').hidden = known;
    document.querySelectorAll('[data-note]').forEach(n => setText(n, n.dataset[lang].replace(/\{([12])\}/g, (_, k) => note(k))));
    freeWideSoon();
  }
  function showPay(ref, emailedTo, name) {
    reference = ref;
    studentName = noteName(name);
    renderNote();
    $('#emailed').hidden = !emailedTo;
    $('#emailed-to').textContent = emailedTo || '';
    show('pay');
    syncUrl();
  }
  // Step 3. No server call and no payment check: a parent who taps "I've paid" is taken at their word, and the team
  // still matches every deposit by its note.
  function openGroup(push) {
    show('group');
    if (push) {
      const q = new URLSearchParams(location.search); q.set('lang', lang);
      try { history.pushState({ step: 'group' }, '', urlFor(q)); pushedGroup = true; } catch { syncUrl(); }
    } else syncUrl();
    reveal(panel);
    $('#group-title').focus({ preventScroll: true });
  }
  function backToPay() {
    if (pushedGroup) { history.back(); return; }   // popstate shows step 2
    showPayAgain();
  }
  function showPayAgain() {
    show('pay');
    syncUrl();
    reveal(panel);
    $('#pay-title').focus({ preventScroll: true });
  }

  // The group QR code. Jing Jing replaces the file every week (WeChat group codes expire after 7 days), so the address
  // changes every hour to get past in-app browser caches. Until the image loads it stays hidden, and adding Jing Jing on
  // WeChat is the main instruction; the same happens when the file is missing.
  const groupImg = $('#group-img');
  function syncGroupQr() {
    const ok = Boolean(groupImg.complete && groupImg.naturalWidth > 0 && groupImg.getAttribute('src'));
    $('#group-qr').hidden = !ok;
    $('#wx-alt').hidden = !ok;
    $('#wx-main').hidden = ok;
    freeWideSoon();
  }
  function loadGroupQr() {
    groupImg.addEventListener('load', syncGroupQr);
    groupImg.addEventListener('error', syncGroupQr);
    groupImg.src = groupImg.dataset.src + '?h=' + Math.floor(Date.now() / 36e5);
    syncGroupQr();
  }

  // Validation
  const field = name => form.elements[name];
  const wrap = name => (name === 'isbStudent' ? $('#isb-q') : field(name) && field(name).closest('.rg-field'));
  function values() {
    const v = {};
    for (const k of [...REQUIRED, 'pickupNames', 'notes']) v[k] = k === 'isbStudent' ? (form.querySelector('[name=isbStudent]:checked') || {}).value || '' : field(k).value.trim();
    if (v.isbStudent !== 'no') v.pickupNames = '';
    return v;
  }
  function check(v) {
    const e = {};
    for (const k of REQUIRED) if (!v[k]) e[k] = MSG[k === 'grade' || k === 'isbStudent' ? k : 'required'];
    if (v.email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.email)) e.email = MSG.email;
    if (v.isbStudent === 'no' && !v.pickupNames) e.pickupNames = MSG.pickupNames;
    return e;
  }
  function renderErrors() {
    for (const name of [...REQUIRED, 'pickupNames']) {
      const box = wrap(name), msg = errors[name], out = $('#e-' + name);
      if (!box || !out) continue;
      box.classList.toggle('is-invalid', Boolean(msg));
      setText(out, msg ? pick(msg) : '');
      const inputs = name === 'isbStudent' ? form.querySelectorAll('[name=isbStudent]') : [field(name)];
      inputs.forEach(i => (msg ? i.setAttribute('aria-invalid', 'true') : i.removeAttribute('aria-invalid')));
    }
    setText(status, statusMsg ? pick(statusMsg) : '');
  }
  function focusFirstError() {
    const first = [...REQUIRED, 'pickupNames'].find(k => errors[k]);
    if (!first) return;
    const target = first === 'isbStudent' ? form.querySelector('[name=isbStudent]') : field(first);
    if (typeof target.scrollIntoView === 'function') target.scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth', block: 'center' });
    target.focus({ preventScroll: true });
  }
  function syncPickup() {
    const checked = form.querySelector('[name=isbStudent]:checked');
    const needed = Boolean(checked && checked.value === 'no');
    $('#pickup').hidden = !needed;
    field('pickupNames').disabled = !needed;
    field('pickupNames').required = needed;
    form.querySelectorAll('.rg-choice').forEach(l => l.classList.toggle('is-checked', l.querySelector('input').checked));
    if (!needed) delete errors.pickupNames;
  }

  function setBusy(on) {
    busy = on;
    submit.disabled = on;
    submit.setAttribute('aria-busy', String(on));
    $('#submit-label').textContent = on ? pick(MSG.busy) : $('#submit-label').dataset[lang];
    document.querySelectorAll('[data-lang]').forEach(n => { n.disabled = on; });
  }

  function subscribe(email) {
    // README: every form with an email also joins Arena Notes (quiet: no welcome email, no Slack ping).
    try {
      fetch('/api/subscribe', {
        method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, role: 'parent', lang, source: 'register: isb-winter-2027', page: location.pathname, quiet: true }),
      }).catch(() => {});
    } catch { /* never blocks registration */ }
  }

  async function onSubmit(e) {
    e.preventDefault();
    if (busy) return;
    const v = values();
    errors = check(v); statusMsg = null;
    if (Object.keys(errors).length) { statusMsg = MSG.check; renderErrors(); focusFirstError(); return; }
    renderErrors();
    setBusy(true);
    try {
      let res, out = {};
      try {
        res = await fetch(API, {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin',
          body: JSON.stringify({ ...v, lang, submissionId, website: form.elements.website.value }),
        });
      } catch { statusMsg = MSG.network; return; }
      try { out = await res.json(); } catch { out = {}; }
      if (!res.ok || !out.ok || !REF.test(out.reference || '')) {
        const pair = out.error ? [out.error, out.errorZh || out.error] : MSG.server;
        if (out.field && wrap(out.field)) { errors[out.field] = pair; statusMsg = MSG.check; focusFirstError(); }
        else statusMsg = pair;
        return;
      }
      subscribe(v.email);
      submissionId = newId();
      showPay(out.reference, out.emailed ? v.email : '', v.studentName);
      reveal(panel);
      $('#pay-title').focus({ preventScroll: true });
    } finally {
      setBusy(false);
      renderErrors();
      if (statusMsg && statusMsg !== MSG.check) status.focus();
    }
  }

  // Copy buttons: the deposit note (only when the child's name is known) and Jing Jing's WeChat ID.
  const copyButtons = [
    { btn: $('#copy'), label: $('#copy-label'), value: $('#note'), text: () => payNote(studentName, 1), fail: MSG.copyFail },
    { btn: $('#copy-wx'), label: $('#copy-wx-label'), value: $('#wxid'), text: () => $('#wxid').textContent.trim(), fail: MSG.copyIdFail },
  ];
  async function copy(c) {
    const { btn, label } = c;
    let ok = false;
    const text = c.text();
    if (!text) return;
    try { if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); ok = true; } } catch { ok = false; }
    // In-app browsers (WeChat on older Android, some mail apps) may have no clipboard API: copy from a hidden,
    // read-only text box, which also works on iOS. If even that fails, select the value so a long press copies it.
    if (!ok) {
      const box = document.createElement('textarea');
      box.value = text; box.setAttribute('readonly', ''); box.setAttribute('aria-hidden', 'true');
      box.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;padding:0;border:0;opacity:0;font-size:16px';
      document.body.appendChild(box);
      try { box.focus({ preventScroll: true }); box.select(); box.setSelectionRange(0, text.length); ok = document.execCommand('copy'); } catch { ok = false; }
      box.remove();
      btn.focus({ preventScroll: true });
    }
    if (!ok) {
      try {
        const range = document.createRange(); range.selectNodeContents(c.value);
        const sel = getSelection(); sel.removeAllRanges(); sel.addRange(range);
      } catch { /* nothing more to try */ }
    }
    setText(label, pick(ok ? MSG.copied : c.fail));
    btn.classList.toggle('is-done', ok);
    clearTimeout(c.timer);
    c.timer = setTimeout(() => { label.textContent = label.dataset[lang]; btn.classList.remove('is-done'); }, 2600);
  }

  function selectTab(tab, focus) {
    document.querySelectorAll('.rg-tabs [role=tab]').forEach(t => {
      const on = t === tab;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
      document.getElementById(t.getAttribute('aria-controls')).hidden = !on;
    });
    if (focus) tab.focus();
  }

  // Wire up
  document.querySelectorAll('[data-lang]').forEach(n => n.addEventListener('click', () => { try { localStorage.setItem(LANG_KEY, n.dataset.lang); } catch { /* storage blocked */ } if (n.dataset.lang !== lang) { lang = n.dataset.lang; applyLang(); } }));
  $('#start').addEventListener('click', openForm);
  form.addEventListener('submit', onSubmit);
  // Radios and selects fire `change` (and `input` in newer browsers); handle both, idempotently.
  function onEdit(e) {
    const name = e.target.name;
    if (name === 'isbStudent') syncPickup();
    if (errors[name]) { delete errors[name]; if (!Object.keys(errors).length && statusMsg === MSG.check) statusMsg = null; renderErrors(); }
  }
  form.addEventListener('input', onEdit);
  form.addEventListener('change', onEdit);
  copyButtons.forEach(c => c.btn.addEventListener('click', () => copy(c)));
  $('#to-group').addEventListener('click', () => openGroup(true));
  $('#back-pay').addEventListener('click', backToPay);
  // The browser's (or the phone's) back button from step 3 returns to step 2, and forward goes to step 3 again.
  window.addEventListener('popstate', () => {
    if (!reference || (new URLSearchParams(location.search).get('ref') || '').toUpperCase() !== reference) return;
    if (location.hash === '#group') { if (stepNow !== 'group') openGroup(false); }
    else if (stepNow === 'group') { pushedGroup = false; showPayAgain(); }
  });
  const tabs = [...document.querySelectorAll('.rg-tabs [role=tab]')];
  tabs.forEach((t, i) => {
    t.addEventListener('click', () => selectTab(t));
    t.addEventListener('keydown', e => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      e.preventDefault();
      selectTab(tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length], true);
    });
  });
  document.querySelectorAll('.rg-again').forEach(a => a.addEventListener('click', e => {
    e.preventDefault();
    // A sibling: keep the parent's details, clear the student's.
    for (const k of ['studentName', 'grade', 'notes']) field(k).value = '';
    reference = ''; studentName = ''; errors = {}; statusMsg = null; pushedGroup = false;
    show('form'); renderErrors(); syncUrl();
    reveal(panel);
    $('#form-title').focus({ preventScroll: true });
  }));

  // Where the page is open decides how to pay by QR code: WeChat (press and hold the code), a phone in any other
  // app or browser (screenshot, then scan it from the photos), or a computer (scan it with the phone).
  const UA = navigator.userAgent || '';
  const touch = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches && navigator.maxTouchPoints > 0;
  const where = /MicroMessenger/i.test(UA) && !/wxwork/i.test(UA) ? 'wechat'
    : /Android|iPhone|iPad|iPod|Mobile|HarmonyOS/i.test(UA) || touch ? 'phone' : 'desktop';
  document.documentElement.dataset.where = where;
  document.querySelectorAll('.rg-qr-how').forEach(p => { p.hidden = p.dataset.ctx !== where; });
  selectTab(/AlipayClient/i.test(UA) ? $('#tab-alipay') : $('#tab-wechat'));
  syncPickup();
  const linked = (params.get('ref') || '').toUpperCase();
  const linkedStep = location.hash;   // read before showPay rewrites the address
  if (REF.test(linked)) { showPay(linked, '', ''); if (linkedStep === '#group') { show('group'); syncUrl(); } } else show('start');
  applyLang();
  checkPdfs();
  loadGroupQr();
  window.addEventListener('resize', freeWideSoon);
  document.addEventListener('toggle', freeWideSoon, true);   // FAQ answers measure once they open
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(freeWide, () => {});
})();
