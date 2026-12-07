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
  assert.equal(d.querySelectorAll('.rg-days li').length, 4);
  assert(d.querySelectorAll('.rg-faq details').length <= 5);
  dom.window.close();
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

test('A stored registration shows the pay step with the reference, and joins Arena Notes quietly', async () => {
  const dom = page('?lang=en', { fetch: async () => ({ ok: true, status: 200, json: async () => ({ ok: true, reference: 'ISB-7KQ3', emailed: true }) }) });
  const d = dom.window.document;
  d.querySelector('#start').click();
  fill(d, { ...VALID, email: '<b>x</b>@example.com', isbStudent: 'no', pickupNames: 'Adult One' });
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
  assert.equal(d.querySelector('#ref').textContent, 'ISB-7KQ3');
  assert.equal(d.querySelector('#ref-memo').textContent, 'ISB-7KQ3');
  assert.match(d.querySelector('#step-pay').textContent, /¥6,000/);
  assert.match(d.querySelector('#step-pay').textContent, /December 29, 2026/);
  assert.equal(d.querySelector('#emailed-to').textContent, '<b>x</b>@example.com');
  assert.equal(d.querySelectorAll('#step-pay b b, #emailed-to b').length, 0, 'the email address is text, not markup');
  assert.match(dom.window.location.href, /\?lang=en&ref=ISB-7KQ3#pay$/);
  dom.window.close();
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

test('The email link opens the pay step directly; anything else in ?ref is ignored', () => {
  let dom = page('?lang=zh&ref=ISB-7KQ3');
  let d = dom.window.document;
  assert(!d.querySelector('#step-pay').hidden);
  assert.equal(d.querySelector('#ref').textContent, 'ISB-7KQ3');
  assert.equal(d.querySelector('#pay-title').textContent, '支付定金');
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
