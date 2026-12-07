// ISB winter 2027 registration page and team view, in a simulated browser.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { JSDOM } = require('jsdom');

const DIR = 'events/isb-winter-2027/';
const tick = () => new Promise(r => setTimeout(r, 15));

function page(query = '', { languages = ['en-US'], fetch, userAgent, before } = {}) {
  const dom = new JSDOM(fs.readFileSync(DIR + 'register.html', 'utf8'), { url: 'https://arenaschool.org/events/isb-winter-2027/register' + query, runScripts: 'outside-only' });
  const w = dom.window;
  Object.defineProperty(w.navigator, 'languages', { value: languages, configurable: true });
  if (userAgent) Object.defineProperty(w.navigator, 'userAgent', { value: userAgent, configurable: true });
  if (before) before(w);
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

// Parents open the link from WeChat, Gmail, Outlook or Mail, often inside the app's own browser.
const UA = {
  wechatIOS: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MicroMessenger/8.0.50(0x1800323c) NetType/WIFI Language/zh_CN',
  wechatAndroid: 'Mozilla/5.0 (Linux; Android 13; V2148A Build/TP1A.220624.014; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/111.0.5563.116 Mobile Safari/537.36 XWEB/1110005 MMWEBSDK/20230805 MMWEBID/1234 MicroMessenger/8.0.42.2460(0x28002A35) WeChat/arm64 Weixin NetType/WIFI Language/zh_CN ABI/arm64',
  wecom: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 wxwork/4.1.22 MicroMessenger/7.0.1 Language/zh ColorScheme/Light',
  gmailIOS: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
  outlookAndroid: 'Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/124.0.0.0 Mobile Safari/537.36',
  mac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15',
};
const shownHow = d => [...d.querySelectorAll('.rg-qr')].map(fig => [...fig.querySelectorAll('.rg-qr-how')].filter(p => !p.hidden).map(p => p.dataset.ctx));

test('The QR help fits where the page is open: WeChat, a phone in another app, or a computer', () => {
  for (const [ua, where] of [['wechatIOS', 'wechat'], ['wechatAndroid', 'wechat'], ['wecom', 'phone'], ['gmailIOS', 'phone'], ['outlookAndroid', 'phone'], ['mac', 'desktop']]) {
    const dom = page('?lang=zh&ref=ISB-7KQ3', { userAgent: UA[ua] }), d = dom.window.document;
    assert.deepEqual(shownHow(d), [[where], [where], [where]], ua);
    const [wx, ali, group] = [...d.querySelectorAll('.rg-qr')].map(fig => [...fig.querySelectorAll('.rg-qr-how')].find(p => !p.hidden).textContent);
    if (where === 'wechat') { assert.match(wx, /长按二维码/); assert.match(ali, /微信里无法识别支付宝二维码.*截屏/); }
    if (where === 'wechat') assert.equal(group, '长按二维码，选择“识别图中二维码”即可进群。');
    if (where === 'phone') assert.match(group, /截屏.*微信“扫一扫”.*相册/);
    if (where === 'desktop') assert.equal(group, '请用手机微信扫码。');
    if (where === 'phone') { assert.match(wx, /截屏.*微信“扫一扫”.*相册/); assert.match(ali, /截屏.*支付宝“扫一扫”.*相册/); }
    if (where === 'desktop') { assert.equal(wx, '请用手机微信扫码。'); assert.equal(ali, '请用手机支付宝扫码。'); }
    assert.doesNotMatch(wx + ali, /[{}]/);
    dom.window.close();
  }
  // English, in WeChat.
  const dom = page('?lang=en&ref=ISB-7KQ3', { userAgent: UA.wechatIOS }), d = dom.window.document;
  assert.equal([...d.querySelectorAll('#step-pay .rg-qr-how')].filter(p => !p.hidden).map(p => p.textContent).join(' | '),
    'Press and hold the code, then choose “Scan QR Code in Image”. | WeChat can’t open Alipay codes. Take a screenshot, then open Alipay, tap Scan, and choose the screenshot from your photos.');
  assert.equal([...d.querySelectorAll('#step-group .rg-qr-how')].filter(p => !p.hidden).map(p => p.textContent).join(' | '),
    'Press and hold the code, then choose “Scan QR Code in Image”.');
  dom.window.close();
});

test('Copy works in in-app browsers without the clipboard API, and falls back to a long press', async () => {
  const submit = async opts => {
    const dom = page('?lang=en', { fetch: async () => ({ ok: true, status: 200, json: async () => ({ ok: true, reference: 'ISB-7KQ3', emailed: false }) }), ...opts });
    const d = dom.window.document;
    d.querySelector('#start').click();
    fill(d, { ...VALID, studentName: 'Leo Wang', isbStudent: 'yes' });
    d.querySelector('#reg').dispatchEvent(new dom.window.Event('submit', { cancelable: true }));
    await tick();
    return dom;
  };
  // No navigator.clipboard (older WeChat on Android): copy from a hidden, read-only text box.
  let dom = await submit({ userAgent: UA.wechatAndroid }), d = dom.window.document;
  let copied = null;
  d.execCommand = cmd => { const box = d.querySelector('textarea[readonly]'); copied = cmd === 'copy' && box ? box.value.slice(box.selectionStart, box.selectionEnd) : null; return true; };
  d.querySelector('#copy').click(); await tick();
  assert.equal(copied, 'ISB-Leo Wang-1');
  assert.equal(d.querySelector('#copy-label').textContent, 'Copied');
  assert.equal(d.querySelectorAll('textarea[readonly]').length, 0, 'the helper box is removed');
  dom.window.close();
  // Nothing can copy: select the note and say to press and hold it.
  dom = await submit({ userAgent: UA.outlookAndroid }); d = dom.window.document;
  d.execCommand = () => false;
  d.querySelector('#copy').click(); await tick();
  assert.equal(d.querySelector('#copy-label').textContent, 'Press and hold the note to copy it');
  assert.equal(dom.window.getSelection().toString(), 'ISB-Leo Wang-1');
  dom.window.close();
});

test('The page runs on older in-app engines (no replaceChildren, matchAll, flatMap or Intl.Segmenter)', async () => {
  const before = w => {
    delete w.Element.prototype.replaceChildren; delete w.Document.prototype.replaceChildren; delete w.DocumentFragment.prototype.replaceChildren;
    delete w.String.prototype.matchAll; delete w.Array.prototype.flatMap;
    if (w.Intl) w.Intl = Object.assign({}, w.Intl, { Segmenter: undefined });
  };
  // jsdom shares String/Array prototypes with Node, so remove them for the whole run and put them back after.
  const saved = { matchAll: String.prototype.matchAll, flatMap: Array.prototype.flatMap, seg: Intl.Segmenter };
  delete String.prototype.matchAll; delete Array.prototype.flatMap; Intl.Segmenter = undefined;
  try {
    const dom = page('?lang=zh&ref=ISB-7KQ3', { userAgent: UA.wechatAndroid, before }), d = dom.window.document;
    assert.equal(d.querySelector('h1').textContent, '学生AI基础营 · 北京顺义国际学校');
    assert(!d.querySelector('#step-pay').hidden);
    assert.equal(d.querySelector('#note').textContent, 'ISB-孩子姓名-1');
    assert(d.querySelectorAll('.nw').length > 20, 'no-break runs still render');
    d.querySelector('[data-lang=en]').click();
    assert.equal(d.querySelector('.rg-tt .d4 > b').textContent, 'Launch and present');
    assert.doesNotMatch(d.body.textContent, /[{}]/);
    dom.window.close();
  } finally {
    String.prototype.matchAll = saved.matchAll; Array.prototype.flatMap = saved.flatMap; Intl.Segmenter = saved.seg;
  }
});

test('Both scripts parse on ES2019 engines (WeChat on older Android, iOS 12)', () => {
  const acorn = (() => { try { return require('acorn'); } catch { return null; } })();
  for (const f of ['register.js', 'registrations.js']) {
    const src = fs.readFileSync(DIR + f, 'utf8');
    assert.doesNotMatch(src, /\?\?|\?\.[\w([]|\.replaceChildren\(|\.matchAll\(|\.flatMap\(|\.replaceAll\(|\.at\(-?\d|structuredClone|randomUUID|\(\?<[=!]/, f + ' uses a feature older in-app browsers lack');
    if (acorn) acorn.parse(src, { ecmaVersion: 2019 });
  }
});

test('In-app browsers: no auto-dark, notch-safe gutters, and fresh CSS and JS after each change', () => {
  const html = fs.readFileSync(DIR + 'register.html', 'utf8'), css = fs.readFileSync(DIR + 'register.css', 'utf8');
  assert.match(html, /<meta name="color-scheme" content="only light">/);
  assert.match(css, /color-scheme: only light/);
  assert.match(html, /href="register\.css\?v=\d{8}"/);
  assert.match(html, /src="register\.js\?v=\d{8}"/);
  assert.match(css, /@supports \(padding: max\(0px\)\) \{\s*\.rg-top, \.rg, \.rg-foot \{ padding-left: max\(var\(--gutter\), env\(safe-area-inset-left/);
  assert.match(css, /\.rg-ref-v \{[^}]*user-select: all/);
});

test('With a larger phone text size, a kept-together run wider than its box is allowed to wrap', () => {
  // jsdom has no layout: say every run is 500px wide and every box has 300px of room.
  const before = w => {
    w.HTMLElement.prototype.getBoundingClientRect = function () { return { width: this.classList.contains('nw') ? (this.textContent === '@ International' ? 500 : 40) : 0 }; };
    Object.defineProperty(w.HTMLElement.prototype, 'clientWidth', { get() { return 300; }, configurable: true });
  };
  const dom = page('?lang=en', { before }), d = dom.window.document;
  const h1runs = [...d.querySelectorAll('h1 span')].map(n => [n.className, n.textContent]);
  assert(h1runs.some(([c, t]) => c === 'nw-free' && t === '@ International'), 'the too-wide run wraps');
  assert(d.querySelectorAll('.nw').length > 20, 'runs that fit stay together');
  dom.window.close();
});

test('Step 3: after paying, the parent opens the WeChat group step, with no server call and a way back', async () => {
  const dom = page('?lang=en', { fetch: async () => ({ ok: true, status: 200, json: async () => ({ ok: true, reference: 'ISB-7KQ3', emailed: false }) }) });
  const d = dom.window.document, w = dom.window;
  d.querySelector('#start').click();
  fill(d, { ...VALID, studentName: 'Leo Wang', isbStudent: 'yes' });
  d.querySelector('#reg').dispatchEvent(new w.Event('submit', { cancelable: true }));
  await tick();
  // Step 2 names three steps, and its "what happens next" no longer promises an invite.
  assert.deepEqual([...d.querySelectorAll('#step-pay .rg-progress b')].map(b => b.textContent), ['Details', 'Deposit', 'WeChat group']);
  assert.equal(d.querySelectorAll('.rg-next li')[1].textContent, 'Our team matches your payment and confirms the place.');
  assert.doesNotMatch(d.querySelector('#step-pay').textContent, /invite/i);
  assert(d.querySelector('#step-group').hidden, 'the group step never shows before the payment codes');
  const calls = w.calls.length;
  assert.equal(d.querySelector('#to-group').textContent, 'I’ve paid the deposit: next, join the parent group');
  d.querySelector('#to-group').click();
  assert.equal(w.calls.length, calls, 'no server call and no payment check');
  assert(!d.querySelector('#step-group').hidden); assert(d.querySelector('#step-pay').hidden);
  assert.match(w.location.href, /\?lang=en&ref=ISB-7KQ3#group$/);
  assert.equal(d.activeElement, d.querySelector('#group-title'));
  assert.deepEqual([...d.querySelectorAll('#step-group .rg-progress li')].map(li => [li.className, li.textContent.trim()]),
    [['is-done', 'Details'], ['is-done', 'Deposit'], ['', '3 WeChat group']]);
  // No group QR image (jsdom loads none, as when the file is missing): adding Jing Jing is the main instruction.
  assert(d.querySelector('#group-qr').hidden);
  assert(d.querySelector('#wx-alt').hidden);
  assert.equal(d.querySelector('#wx-main').textContent, 'Add Jing Jing on WeChat and we’ll add you to the group.');
  assert.equal(d.querySelector('#wxid').textContent, 'jj-xiaohan');
  assert.doesNotMatch(d.body.textContent, /\bJJ\b/, 'the page says Jing Jing, never JJ');
  assert.equal(d.querySelector('#step-group .rg-ref-k').textContent, 'Jing Jing’s WeChat ID');
  assert([...d.querySelectorAll('#wx-main .nw')].some(n => n.textContent.includes('Jing Jing')), 'the name never splits across lines');
  assert.match(d.querySelector('#group-img').getAttribute('src'), /^\/pay\/wechat-group-qr\.png\?h=\d+$/);
  // Copy the WeChat ID.
  let copied = '';
  Object.defineProperty(w, 'isSecureContext', { value: true, configurable: true });
  Object.defineProperty(w.navigator, 'clipboard', { value: { writeText: async t => { copied = t; } }, configurable: true });
  d.querySelector('#copy-wx').click(); await tick();
  assert.equal(copied, 'jj-xiaohan');
  assert.equal(d.querySelector('#copy-wx-label').textContent, 'Copied');
  // Chinese.
  d.querySelector('[data-lang=zh]').click();
  assert.equal(d.querySelector('#group-title').textContent, '加入家长微信群');
  assert.equal(d.querySelector('#wx-main').textContent, '请添加 Jing Jing 的微信，我们会拉您进群。');
  assert.match(w.location.href, /\?lang=zh&ref=ISB-7KQ3#group$/);
  assert.equal(d.querySelector('#copy-wx-label').textContent, '复制', 'the copied state resets with the language');
  // Back returns to step 2 with the child's note still there (the phone's back button does the same).
  d.querySelector('#back-pay').click();
  await new Promise(r => w.addEventListener('popstate', () => setTimeout(r, 0), { once: true }));
  assert(!d.querySelector('#step-pay').hidden); assert(d.querySelector('#step-group').hidden);
  assert.equal(d.querySelector('#note').textContent, 'ISB-Leo Wang-1');
  assert.match(w.location.href, /#pay$/);
  // A sibling from step 3: the form again, parent details kept.
  d.querySelector('#to-group').click();
  d.querySelector('#step-group .rg-again').click();
  assert(!d.querySelector('#step-form').hidden);
  assert.equal(d.querySelector('[name=studentName]').value, '');
  assert.equal(d.querySelector('[name=parentName]').value, 'Parent');
  assert.doesNotMatch(w.location.href, /ref=|#group/);
  assert.doesNotMatch(d.documentElement.outerHTML, /—/, 'no em dashes');
  w.close();
});

test('Step 3 reopens from its link; with the group QR image the code shows and adding Jing Jing is the fallback', () => {
  const dom = page('?lang=zh&ref=ISB-7KQ3#group', { userAgent: UA.wechatIOS }), d = dom.window.document;
  assert(!d.querySelector('#step-group').hidden); assert(d.querySelector('#step-pay').hidden);
  assert(d.body.classList.contains('is-pay'), 'phones show the panel first');
  assert(d.querySelector('#group-qr').hidden);
  // The image arrives.
  const img = d.querySelector('#group-img');
  Object.defineProperty(img, 'naturalWidth', { value: 430, configurable: true });
  Object.defineProperty(img, 'complete', { value: true, configurable: true });
  img.dispatchEvent(new dom.window.Event('load'));
  assert(!d.querySelector('#group-qr').hidden);
  assert(d.querySelector('#wx-main').hidden);
  assert.equal(d.querySelector('#wx-alt').textContent, '如果二维码已过期或无法识别，请添加 Jing Jing 的微信（jj-xiaohan），我们会拉您进群。');
  assert.equal(img.alt, '家长微信群二维码');
  assert([...d.querySelectorAll('#wx-alt .nw')].some(n => n.textContent.includes('jj-xiaohan')), 'the WeChat ID never breaks at its hyphen');
  d.querySelector('[data-lang=en]').click();
  assert.equal(d.querySelector('#wx-alt').textContent, 'If the code has expired or won’t scan, add Jing Jing on WeChat (jj-xiaohan) and we’ll add you to the group.');
  assert.equal([...d.querySelectorAll('#group-qr .rg-qr-how')].filter(p => !p.hidden).map(p => p.textContent).join(), 'Press and hold the code, then choose “Scan QR Code in Image”.');
  // The file is replaced by one that fails to load: back to adding Jing Jing.
  Object.defineProperty(img, 'naturalWidth', { value: 0, configurable: true });
  img.dispatchEvent(new dom.window.Event('error'));
  assert(d.querySelector('#group-qr').hidden); assert(!d.querySelector('#wx-main').hidden);
  dom.window.close();
  // #group without a valid reference is the start screen, as for #pay.
  const bad = page('?ref=nope#group'), b = bad.window.document;
  assert(b.querySelector('#step-group').hidden); assert(!b.querySelector('#step-start').hidden);
  bad.window.close();
});
