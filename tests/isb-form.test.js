// ISB winter 2027 registration page and team view, in a simulated browser.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { JSDOM } = require('jsdom');

const DIR = 'events/isb-winter-2027/';
const tick = () => new Promise(r => setTimeout(r, 15));

function page(query = '', { languages = ['en-US'], fetch } = {}) {
  const dom = new JSDOM(fs.readFileSync(DIR + 'register.html', 'utf8'), { url: 'https://arenaschool.org/events/isb-winter-2027/register' + query, runScripts: 'outside-only' });
  const w = dom.window;
  Object.defineProperty(w.navigator, 'languages', { value: languages, configurable: true });
  w.calls = [];
  w.fetch = async (url, init = {}) => {
    w.calls.push({ url, init, body: init.body ? JSON.parse(init.body) : null });
    if (init.method === 'HEAD') return { ok: true };
    if (fetch) return fetch(url, init);
    return { ok: true, status: 200, json: async () => ({ ok: true }) };
  };
  w.eval(fs.readFileSync(DIR + 'register.js', 'utf8'));
  return dom;
}
function fill(d, values) {
  for (const [k, v] of Object.entries(values)) {
    if (k === 'isbStudent') { const r = d.querySelector(`[name=isbStudent][value=${v}]`); r.checked = true; r.dispatchEvent(new d.defaultView.Event('change', { bubbles: true })); }
    else { const f = d.querySelector(`[name=${k}]`); f.value = v; f.dispatchEvent(new d.defaultView.Event('input', { bubbles: true })); }
  }
}
const VALID = { parentName: 'Parent', email: 'parent@example.com', contact: 'wx-parent', studentName: 'Student', grade: '9', school: 'School' };

test('Language follows ?lang, then the browser, and the toggle keeps answers', () => {
  let dom = page('?lang=zh'), d = dom.window.document;
  assert.equal(d.documentElement.lang, 'zh-CN');
  assert.equal(d.querySelector('h1').textContent, '学生AI基础营 · 北京顺义国际学校');
  assert.equal(d.querySelector('#start').textContent, '报名并支付定金');
  assert.match(d.querySelector('#pdf-main').getAttribute('href'), /schedule-cn\.pdf$/);
  dom.window.close();

  dom = page('', { languages: ['zh-CN', 'en'] }); d = dom.window.document;
  assert.equal(d.documentElement.lang, 'zh-CN');
  d.querySelector('#start').click();
  fill(d, { parentName: '王家长', isbStudent: 'no' });
  d.querySelector('[data-lang=en]').click();
  assert.equal(d.documentElement.lang, 'en');
  assert.equal(d.querySelector('[name=parentName]').value, '王家长');
  assert(d.querySelector('[name=isbStudent][value=no]').checked);
  assert.equal(d.querySelector('label[for=f-pickup]').textContent, 'Adults doing drop-off and pick-up');
  assert.match(d.querySelector('#pdf-main').getAttribute('href'), /schedule-en\.pdf$/);
  assert.match(dom.window.location.search, /lang=en/);
  dom.window.close();

  dom = page(); d = dom.window.document;
  assert.equal(d.documentElement.lang, 'en');
  assert.match(d.querySelector('.rg-fee dd').textContent, /¥12,000.*¥6,000 deposit/);
  assert.equal(d.querySelectorAll('.rg-tt thead th').length, 4);
  assert(d.querySelectorAll('.rg-faq details').length <= 5);
  dom.window.close();
});

test('The four days show the one-pager timetable in both languages, with nothing to tap', () => {
  for (const lang of ['en', 'zh']) {
    const dom = page('?lang=' + lang), d = dom.window.document;
    const t = d.querySelector('.rg-tt');
    assert.deepEqual([...t.querySelectorAll('thead th b')].map(n => n.textContent),
      lang === 'en' ? ['Choose', 'Interview and build', 'Test and design', 'Launch and present'] : ['选定项目', '访谈与第一版', '试用与设计', '上线与展示']);
    assert.deepEqual([...t.querySelectorAll('tbody th b')].map(n => n.textContent), ['9:00', '9:45', '12:00', '13:00', '16:15', '17:00']);
    for (const tr of t.querySelectorAll('tbody tr')) {
      const cells = [...tr.querySelectorAll('td')];
      const spans = cells.reduce((n, c) => n + (c.colSpan || 1), 0);
      assert.equal(spans, 4, tr.className);
      for (const c of cells) assert(c.textContent.trim(), tr.className + ' cell is filled');
    }
    assert.match(t.querySelector('tr.lesson td').textContent, lang === 'en' ? /^What makes a project worth making$/ : /^什么样的项目值得做$/);
    assert.match(t.querySelector('td.final').textContent, lang === 'en' ? /^14:00Students present, and families are welcome\.$/ : /^14:00学生上台展示项目，欢迎家长到场。$/);
    assert.match(t.querySelector('tr.lunch td').textContent, lang === 'en' ? /Until 13:00/ : /到13:00结束/);
    assert.equal(t.querySelectorAll('a, button, [tabindex]').length, 0);
    assert.doesNotMatch(t.textContent, /[{}]/, 'phrase marks are never shown');
    if (lang === 'zh') {
      const runs = [...t.querySelectorAll('.nw')].map(n => n.textContent);
      for (const phrase of ['为谁而做、', '解决什么问题、', '第一版做什么。', '选一件自己在意的事：']) assert(runs.some(r => r.includes(phrase)), phrase);
    }
    dom.window.close();
  }
});

test('The register button opens the form; drop-off and pick-up names are required only for non-ISB students', async () => {
  const dom = page(), d = dom.window.document;
  assert(d.querySelector('#step-form').hidden);
  d.querySelector('#start').click();
  assert(!d.querySelector('#step-form').hidden);
  assert(d.querySelector('#step-start').hidden);
  assert(d.querySelector('#pickup').hidden);
  fill(d, { ...VALID, isbStudent: 'no' });
  assert(!d.querySelector('#pickup').hidden);
  assert(d.querySelector('[name=pickupNames]').required);
  d.querySelector('#reg').dispatchEvent(new dom.window.Event('submit', { cancelable: true }));
  await tick();
  assert.equal(dom.window.calls.filter(c => c.url === '/api/isb-register').length, 0);
  assert.match(d.querySelector('#e-pickupNames').textContent, /drop-off and pick-up/);
  assert(d.querySelector('#pickup').classList.contains('is-invalid'));
  assert.equal(d.querySelector('[name=pickupNames]').getAttribute('aria-invalid'), 'true');
  d.querySelector('[data-lang=zh]').click();
  assert.equal(d.querySelector('#e-pickupNames').textContent, '请填写负责接送的成人姓名。');
  fill(d, { isbStudent: 'yes' });
  assert(d.querySelector('#pickup').hidden);
  assert(d.querySelector('[name=pickupNames]').disabled);
  dom.window.close();
});

test('Every required field is checked before anything is sent', async () => {
  const dom = page(), d = dom.window.document;
  d.querySelector('#start').click();
  fill(d, { email: 'nope' });
  d.querySelector('#reg').dispatchEvent(new dom.window.Event('submit', { cancelable: true }));
  await tick();
  for (const k of ['parentName', 'email', 'contact', 'studentName', 'grade', 'school', 'isbStudent']) assert(d.querySelector('#e-' + k).textContent, k);
  assert.match(d.querySelector('#e-email').textContent, /valid email/);
  assert.equal(dom.window.calls.filter(c => c.url !== '/events/isb-winter-2027/schedule-en.pdf' && c.init.method !== 'HEAD').length, 0);
  dom.window.close();
});

test('A stored registration shows the pay step with the payment note, and joins Arena Notes quietly', async () => {
  const dom = page('?lang=en', { fetch: async () => ({ ok: true, status: 200, json: async () => ({ ok: true, reference: 'ISB-7KQ3', emailed: true }) }) });
  const d = dom.window.document;
  d.querySelector('#start').click();
  fill(d, { ...VALID, email: '<b>x</b>@example.com', studentName: '  Leo \t  Wang ', isbStudent: 'no', pickupNames: 'Adult One' });
  d.querySelector('#reg').dispatchEvent(new dom.window.Event('submit', { cancelable: true }));
  await tick();
  const sent = dom.window.calls.find(c => c.url === '/api/isb-register');
  assert.equal(sent.body.pickupNames, 'Adult One');
  assert.equal(sent.body.lang, 'en');
  assert.match(sent.body.submissionId, /^[0-9a-f]{32}$/);
  assert.equal(sent.body.website, '');
  const sub = dom.window.calls.find(c => c.url === '/api/subscribe');
  assert.equal(sub.body.quiet, true); assert.equal(sub.body.role, 'parent'); assert.equal(sub.body.email, '<b>x</b>@example.com');
  assert(!d.querySelector('#step-pay').hidden);
  assert(d.querySelector('#step-form').hidden);
  assert.equal(sent.body.studentName, 'Leo \t  Wang', 'the name is sent as typed (trimmed); only the note collapses spaces');
  assert.equal(d.querySelector('#note').textContent, 'ISB-Leo Wang-1');
  assert.equal(d.querySelector('#note-memo').textContent, 'ISB-Leo Wang-1');
  assert(!d.querySelector('#copy').hidden);
  assert(!d.querySelector('#note-help').hidden); assert(d.querySelector('#note-help-generic').hidden);
  const next = [...d.querySelectorAll('.rg-next li')].map(li => li.textContent);
  assert.equal(next[0], 'Pay ¥6,000 with the note above.');
  assert.equal(next[2], 'By Tuesday, December 29, 2026, pay the ¥6,000 balance with ISB-Leo Wang-2 in the note.');
  assert.doesNotMatch(d.querySelector('#step-pay').textContent, /ISB-7KQ3|reference/i, 'parents are not asked to use the reference');
  assert.match(d.querySelector('#step-pay').textContent, /¥6,000/);
  assert.match(d.querySelector('#step-pay').textContent, /December 29, 2026/);
  assert.equal(d.querySelector('#emailed-to').textContent, '<b>x</b>@example.com');
  assert.equal(d.querySelectorAll('#step-pay b b, #emailed-to b').length, 0, 'the email address is text, not markup');
  assert.match(dom.window.location.href, /\?lang=en&ref=ISB-7KQ3#pay$/);
  assert.doesNotMatch(dom.window.location.href, /Leo|Wang/, 'the name never goes into the URL');
  // Notes never break inside: each sits in one no-wrap run.
  const runs = [...d.querySelectorAll('#step-pay .nw')].map(n => n.textContent);
  for (const n of ['ISB-Leo Wang-1', 'ISB-Leo Wang-2']) assert(runs.some(r => r.includes(n)), n);
  // Copy puts the deposit note on the clipboard.
  let copied = '';
  Object.defineProperty(dom.window, 'isSecureContext', { value: true, configurable: true });
  Object.defineProperty(dom.window.navigator, 'clipboard', { value: { writeText: async t => { copied = t; } }, configurable: true });
  d.querySelector('#copy').click();
  await tick();
  assert.equal(copied, 'ISB-Leo Wang-1');
  assert.equal(d.querySelector('#copy-label').textContent, 'Copied');
  // Chinese: the same note, Chinese sentences around it.
  d.querySelector('[data-lang=zh]').click();
  assert.equal(d.querySelector('#note').textContent, 'ISB-Leo Wang-1');
  assert.equal(d.querySelector('.rg-next li').textContent, '支付¥6,000定金，付款时填写上面的备注。');
  assert.equal(d.querySelectorAll('.rg-next li')[2].textContent, '2026年12月29日（周二）前付清尾款¥6,000，付款备注填写 ISB-Leo Wang-2。');
  assert.doesNotMatch(d.querySelector('#step-pay').textContent, /编号/);
  dom.window.close();
});

test('A sibling gets their own note; names are text, and a long name wraps only between its words', async () => {
  const dom = page('?lang=en', { fetch: async () => ({ ok: true, status: 200, json: async () => ({ ok: true, reference: 'ISB-7KQ3', emailed: false }) }) });
  const d = dom.window.document;
  const submit = async name => {
    fill(d, { ...VALID, studentName: name, isbStudent: 'yes' });
    d.querySelector('#reg').dispatchEvent(new dom.window.Event('submit', { cancelable: true }));
    await tick();
  };
  d.querySelector('#start').click();
  await submit('<b>Kid</b>');
  assert.equal(d.querySelector('#note').textContent, 'ISB-<b>Kid</b>-1');
  assert.equal(d.querySelectorAll('#step-pay b b, #note b, .rg-next b').length, 0, 'the name is text, not markup');
  d.querySelector('#again').click();
  assert.equal(d.querySelector('[name=studentName]').value, '');
  await submit('王\u3000小明');
  assert.equal(d.querySelector('#note').textContent, 'ISB-王 小明-1');
  d.querySelector('#again').click();
  await submit('Alexandra Christina Montgomery-Wang');
  const note = 'ISB-Alexandra Christina Montgomery-Wang-';
  assert.equal(d.querySelector('#note').textContent, note + '1');
  const runs = el => [...el.querySelectorAll('.nw')].map(n => n.textContent);
  assert.deepEqual(runs(d.querySelector('#note')), ['ISB-Alexandra', 'Montgomery-Wang-1']);
  assert(runs(d.querySelectorAll('.rg-next li')[2]).some(r => r.startsWith('Montgomery-Wang-2')));
  assert(runs(d.querySelectorAll('.rg-next li')[2]).some(r => r.startsWith('ISB-Alexandra')));
  dom.window.close();
});

test('The payment copy asks for the child’s name in the note, never the reference', () => {
  for (const lang of ['en', 'zh']) {
    const dom = page('?lang=' + lang), d = dom.window.document;
    const faq = d.querySelector('.rg-faq').textContent;
    const text = d.querySelector('main').textContent;
    if (lang === 'en') {
      assert.match(faq, /ISB-\[child’s name\]-1 for the deposit and ISB-\[child’s name\]-2 for the balance/);
      assert.match(faq, /each child separately, with that child’s own name in the payment note/);
      assert.doesNotMatch(text, /reference/i);
    } else {
      assert.match(faq, /付款备注请填写：ISB-孩子姓名-1（定金）\/ ISB-孩子姓名-2（尾款）。/);
      assert.match(faq, /付款备注里分别填写各自孩子的姓名/);
      assert.doesNotMatch(text, /编号/);
    }
    assert.doesNotMatch(d.documentElement.outerHTML, /—/, 'no em dashes');
    // The FAQ notes never break inside the pattern.
    const runs = [...d.querySelectorAll('.rg-faq .nw')].map(n => n.textContent);
    for (const n of lang === 'en' ? ['ISB-[child’s name]-1', 'ISB-[child’s name]-2'] : ['ISB-孩子姓名-1', 'ISB-孩子姓名-2']) assert(runs.some(r => r.includes(n)), n);
    dom.window.close();
  }
});

test('A rejected or unreadable response keeps the form and its answers', async () => {
  let reply = { ok: false, status: 400, json: async () => ({ ok: false, field: 'email', error: 'Please enter a valid email address.', errorZh: '请填写有效的邮箱地址。' }) };
  const dom = page('?lang=zh', { fetch: async () => reply });
  const d = dom.window.document;
  d.querySelector('#start').click();
  fill(d, { ...VALID, isbStudent: 'yes' });
  d.querySelector('#reg').dispatchEvent(new dom.window.Event('submit', { cancelable: true }));
  await tick();
  assert.equal(d.querySelector('#e-email').textContent, '请填写有效的邮箱地址。');
  assert(!d.querySelector('#step-form').hidden);
  reply = { ok: true, status: 200, json: async () => ({ ok: true, reference: '<img src=x onerror=alert(1)>' }) };
  d.querySelector('#reg').dispatchEvent(new dom.window.Event('submit', { cancelable: true }));
  await tick();
  assert(d.querySelector('#step-pay').hidden, 'an invalid reference is never shown');
  assert.match(d.querySelector('#status').textContent, /暂时无法保存/);
  assert.equal(d.querySelector('[name=studentName]').value, 'Student');
  assert(!d.querySelector('#submit').disabled, 'busy state ends');
  dom.window.close();
});

test('The email link opens the pay step with the generic note; anything else in ?ref is ignored', () => {
  let dom = page('?lang=zh&ref=ISB-7KQ3');
  let d = dom.window.document;
  assert(!d.querySelector('#step-pay').hidden);
  assert.equal(d.querySelector('#note').textContent, 'ISB-孩子姓名-1');
  assert.equal(d.querySelector('#note-memo').textContent, 'ISB-孩子姓名-1');
  assert.equal(d.querySelectorAll('.rg-next li')[2].textContent, '2026年12月29日（周二）前付清尾款¥6,000，付款备注填写 ISB-孩子姓名-2。');
  assert(d.querySelector('#copy').hidden, 'a pattern is not offered for pasting');
  assert(d.querySelector('#note-help').hidden); assert(!d.querySelector('#note-help-generic').hidden);
  assert.equal(d.querySelector('#pay-title').textContent, '支付定金');
  d.querySelector('[data-lang=en]').click();
  assert.equal(d.querySelector('#note').textContent, 'ISB-[child’s name]-1');
  assert.equal(d.querySelectorAll('.rg-next li')[2].textContent, 'By Tuesday, December 29, 2026, pay the ¥6,000 balance with ISB-[child’s name]-2 in the note.');
  assert.doesNotMatch(d.querySelector('#step-pay').textContent, /undefined|null|ISB--/);
  assert(d.querySelector('#emailed').hidden);
  d.querySelector('#again').click();
  assert(!d.querySelector('#step-form').hidden);
  assert.doesNotMatch(dom.window.location.search, /ref=/);
  dom.window.close();
  for (const bad of ['ISB-0O1I', '<script>x</script>', 'ISB-7KQ3X']) {
    dom = page('?ref=' + encodeURIComponent(bad)); d = dom.window.document;
    assert(d.querySelector('#step-pay').hidden, bad);
    assert(!d.querySelector('#step-start').hidden);
    dom.window.close();
  }
});

function adminPage(registrations) {
  const dom = new JSDOM(fs.readFileSync(DIR + 'registrations.html', 'utf8'), { url: 'https://arenaschool.org/events/isb-winter-2027/registrations', runScripts: 'outside-only' });
  dom.window.fetch = async () => ({ ok: true, status: 200, json: async () => ({ ok: true, registrations, updatedAt: new Date().toISOString() }) });
  dom.window.eval(fs.readFileSync(DIR + 'registrations.js', 'utf8'));
  return dom;
}

test('Team view renders family content as text and counts each status', async () => {
  const evil = '<img src=x onerror=alert(1)>';
  const g = { parentName: evil, email: 'a@b.cn', contact: '<script>bad()</script>', studentName: '<b>Kid</b>', grade: '7', school: evil, isbStudent: 'no', pickupNames: evil, notes: '<iframe src=x>', lang: 'zh' };
  const dom = adminPage([
    { reference: 'ISB-AAAA', submittedAt: new Date().toISOString(), status: 'registered', registration: g },
    { reference: 'ISB-BBBB', submittedAt: new Date().toISOString(), status: 'deposit', registration: { ...g, isbStudent: 'yes', pickupNames: '' } },
  ]);
  await tick();
  const d = dom.window.document;
  assert(!d.querySelector('#dashboard').hidden);
  assert.equal(d.querySelectorAll('#rows img, #rows script, #rows b, #rows iframe').length, 0);
  assert.match(d.querySelector('#rows').textContent, /<img src=x/);
  assert.equal(d.querySelector('#n-all').textContent, '2');
  assert.equal(d.querySelector('#n-registered').textContent, '1');
  assert.equal(d.querySelector('#n-deposit').textContent, '1');
  assert.equal(d.querySelector('#n-paid').textContent, '0');
  d.querySelector('[data-filter=deposit]').click();
  assert.equal(d.querySelectorAll('#rows tr').length, 1);
  assert.match(d.querySelector('#rows').textContent, /ISB-BBBB/);
  dom.window.close();
});

test('Team view shows the expected deposit and balance notes, and search finds a pasted note', async () => {
  const g = { parentName: 'P', email: 'a@b.cn', contact: 'wx', studentName: 'Leo \t Wang', grade: '7', school: 'S', isbStudent: 'yes', pickupNames: '', notes: '', lang: 'en' };
  const dom = adminPage([
    { reference: 'ISB-AAAA', submittedAt: new Date().toISOString(), status: 'registered', registration: g },
    { reference: 'ISB-BBBB', submittedAt: new Date().toISOString(), status: 'registered', registration: { ...g, studentName: '王小明' } },
  ]);
  await tick();
  const d = dom.window.document;
  assert.equal(d.querySelectorAll('thead th').length, d.querySelector('#rows tr').children.length, 'header and rows line up');
  const cells = [...d.querySelectorAll('#rows td.ad-student')].map(td => [...td.querySelectorAll('code')].map(c => c.textContent));
  assert.deepEqual(cells, [['ISB-Leo Wang-1', 'ISB-Leo Wang-2'], ['ISB-王小明-1', 'ISB-王小明-2']]);
  assert.match(d.querySelector('#rows').textContent, /ISB-AAAA/, 'the reference stays visible as the record key');
  const search = d.querySelector('#search');
  search.value = ' isb-leo  wang-2 '; search.dispatchEvent(new dom.window.Event('input'));
  assert.equal(d.querySelectorAll('#rows tr').length, 1);
  assert.match(d.querySelector('#rows').textContent, /ISB-AAAA/);
  search.value = 'ISB-王小明-1'; search.dispatchEvent(new dom.window.Event('input'));
  assert.match(d.querySelector('#rows').textContent, /ISB-BBBB/);
  const out = dom.window.__isbAdmin.csv([{ reference: 'ISB-AAAA', submittedAt: new Date().toISOString(), status: 'deposit', registration: g }]);
  assert(out.includes('"Deposit payment note","Balance payment note"'));
  assert(out.includes('"ISB-Leo Wang-1","ISB-Leo Wang-2"'));
  dom.window.close();
});

test('The register page and the team view build the same note from the same name', async () => {
  const admin = adminPage([]);
  await tick();
  const { payNote } = admin.window.__isbAdmin;
  assert.equal(payNote('', 1), ''); assert.equal(payNote('   ', 2), '');
  for (const name of ['Leo Wang', '  Leo   Wang ', 'Leo\tWang', 'Anna\u00a0Li', '王小明', '王\u3000小明', 'Zoë O’Brien-Lee']) {
    const dom = page('?lang=en', { fetch: async () => ({ ok: true, status: 200, json: async () => ({ ok: true, reference: 'ISB-7KQ3' }) }) });
    const d = dom.window.document;
    d.querySelector('#start').click();
    fill(d, { ...VALID, studentName: name, isbStudent: 'yes' });
    d.querySelector('#reg').dispatchEvent(new dom.window.Event('submit', { cancelable: true }));
    await tick();
    assert.equal(d.querySelector('#note').textContent, payNote(name, 1), JSON.stringify(name));
    assert.doesNotMatch(payNote(name, 1), /\s{2}|ISB-\s|\s-1$/, JSON.stringify(name));
    dom.window.close();
  }
  admin.window.close();
});

test('CSV export escapes spreadsheet formulas and quotes', async () => {
  const dom = adminPage([]);
  await tick();
  const { cell, csv } = dom.window.__isbAdmin;
  assert.equal(cell('=HYPERLINK("http://x")'), '"\'=HYPERLINK(""http://x"")"');
  for (const p of ['+', '-', '@', '\t', '\r']) assert(cell(p + '1').startsWith('"\''), JSON.stringify(p));
  assert.equal(cell('ISB-7KQ3'), '"ISB-7KQ3"');
  const out = csv([{ reference: 'ISB-AAAA', submittedAt: new Date().toISOString(), status: 'paid', registration: { parentName: '=cmd', email: 'a@b.cn', contact: '', studentName: 'S', grade: '6', school: 'X', isbStudent: 'yes', pickupNames: '', notes: '', lang: 'en' } }]);
  assert(out.startsWith('﻿"Reference"'));
  assert(out.includes('"\'=cmd"'));
  assert(out.includes('"Paid in full"'));
  dom.window.close();
});
