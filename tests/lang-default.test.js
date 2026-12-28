// The site opens in the visitor's language (tools/lang_markup.py), tested in a real browser against a local copy.
//   npm run test:lang
// Needs playwright-core and a Chromium: PLAYWRIGHT_CORE=/path/to/playwright-core CHROME=/path/to/chrome (skipped if missing).
// arenaschool.org and every other host resolve to the local server, so nothing reaches the network.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const SITE = 'http://arenaschool.org', OUT = 'http://outside.example/';
const T3 = require('node:os').homedir() + '/.t3/runtime/versions/0.1.13/node_modules/playwright-core';
const CHROME = process.env.CHROME || require('node:os').homedir() + '/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux-arm64/chrome-headless-shell';
let chromium;
for (const p of [process.env.PLAYWRIGHT_CORE, 'playwright-core', T3]) {
  if (p && !chromium) try { chromium = require(p).chromium; } catch { /* try the next one */ }
}
const skip = !chromium || !fs.existsSync(CHROME) ? 'no playwright-core or Chromium here' : false;

// Page pairs come from the files, not from the tool under test.
const html = (dir, rx = /./) => fs.readdirSync(path.join(ROOT, dir)).filter(f => f.endsWith('-cn.html') && rx.test(f)).map(f => path.posix.join(dir, f.slice(0, -8)));
const ALL = [...html('.'), ...html('programs'), ...html('schools'), ...html('events'), ...html('card'), ...html('talks/2026-10-isb-parent-coffee', /^recording/)];
const LEFT_OUT = ['contact', 'enroll', 'talks/2026-10-isb-parent-coffee/recording'];
const PAIRS = ALL.filter(p => !LEFT_OUT.includes(p));
const en = p => p === 'index' ? '/' : '/' + p;
const zh = p => '/' + p + '-cn';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';
const WECHAT = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MicroMessenger/8.0.50(0x18003237) NetType/WIFI Language/zh_CN';
const WECHAT_ANDROID = 'Mozilla/5.0 (Linux; Android 14; CUBOT X70) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/126.0.0.0 Mobile Safari/537.36 XWEB/1260 MMWEBSDK/2024 MicroMessenger/8.0.50 Language/zh_CN';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };

let server, browser, slow = '';
before(async () => {
  if (skip) return;
  server = http.createServer((q, r) => {
    const u = new URL(q.url, 'http://' + q.headers.host);
    if (u.hostname !== 'arenaschool.org' && u.hostname !== 'localhost') {   // some other website
      r.writeHead(200, { 'Content-Type': 'text/html', 'Referrer-Policy': 'strict-origin-when-cross-origin' });
      return r.end(u.searchParams.has('frame') ? `<iframe src="${u.searchParams.get('frame')}"></iframe>` : `<a id="go" href="${u.searchParams.get('to') || ''}">go</a>`);
    }
    const f = [u.pathname, u.pathname + '.html', u.pathname + '/index.html'].map(x => path.join(ROOT, decodeURIComponent(x))).find(x => x.startsWith(ROOT) && fs.existsSync(x) && fs.statSync(x).isFile());
    const send = () => {
      if (!f) { r.writeHead(404); return r.end(); }
      r.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream', 'Referrer-Policy': 'strict-origin-when-cross-origin' });
      fs.createReadStream(f).pipe(r);
    };
    if (u.pathname === slow) setTimeout(send, 1500); else send();
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  browser = await chromium.launch({ executablePath: CHROME, args: [`--host-resolver-rules=MAP * 127.0.0.1:${server.address().port}`] });
});
after(async () => { if (browser) await browser.close(); if (server) { server.closeAllConnections(); server.close(); } });

// A fresh visitor. languages: what their device is set to, in order.
async function visitor(languages, { ua = UA, blocked = false, bare = false } = {}) {
  const ctx = await browser.newContext({ locale: languages[0], userAgent: ua, viewport: { width: 1280, height: 800 } });
  await ctx.route(/\.(avif|webp|png|jpe?g|mp4|woff2?|ttf)(\?|$)|\/api\//, r => r.abort());
  if (bare) await ctx.route(/\.(js|css)(\?|$)/, r => r.abort());   // only the inline script matters: much faster
  if (blocked) await ctx.addInitScript(() => { for (const k of ['localStorage', 'sessionStorage']) Object.defineProperty(window, k, { get() { throw new DOMException('blocked', 'SecurityError'); } }); });
  const page = await ctx.newPage();
  page.setDefaultTimeout(15000);
  if (languages.length > 1) await (await ctx.newCDPSession(page)).send('Emulation.setUserAgentOverride', { userAgent: ua, acceptLanguage: languages.join(',') });
  page.docs = [];
  page.on('request', q => { if (q.isNavigationRequest() && q.frame() === page.mainFrame()) page.docs.push(q.url()); });
  page.at = () => page.url().replace(SITE, '');
  page.lang = () => page.evaluate(() => document.documentElement.lang);
  return page;
}
// Wait until the page has loaded and no redirect is on its way.
async function settle(page) {
  let u;
  do { u = page.url(); await page.waitForLoadState('domcontentloaded'); await page.waitForTimeout(60); } while (page.url() !== u);
  const shown = () => page.evaluate(() => getComputedStyle(document.documentElement).display);
  // on a busy machine a navigation can still start here: wait for it, then look again
  const display = await shown().catch(async e => { if (!/context was destroyed/.test(e.message)) throw e; await page.waitForLoadState('domcontentloaded'); return shown(); });
  assert.notEqual(display, 'none', 'the page is visible: ' + u);
}
async function open(page, url) { await page.goto(url.startsWith('http') ? url : SITE + url, { waitUntil: 'commit' }).catch(e => { if (!/interrupted|ERR_ABORTED/.test(e.message)) throw e; }); await settle(page); }
async function toggle(page, to) { await page.locator('.lang-switch a, a.lg').filter({ hasText: to }).first().evaluate(a => a.click()); await page.waitForTimeout(100); await settle(page); }
const T = (name, fn) => test(name, { skip, timeout: 600000 }, fn);

for (const [languages, want] of [[['zh-CN'], 'zh'], [['zh-TW'], 'zh'], [['en-US'], 'en'], [['fr-FR'], 'en'], [['fr-FR', 'zh-CN'], 'zh'], [['en-US', 'zh-CN'], 'en']]) {
  T(`English addresses open in ${want}, Chinese ones stay Chinese, for [${languages}]`, async () => {
    const page = await visitor(languages, { bare: true });
    await open(page, OUT);
    assert.deepEqual(await page.evaluate(() => navigator.languages.slice()), languages);
    for (const p of PAIRS) for (const from of [en(p), zh(p)]) {
      const right = want === 'zh' || from === zh(p) ? zh(p) : en(p);
      await open(page, OUT);   // the same address and #hash twice in a row would not load anything
      page.docs.length = 0;
      await open(page, from + '?utm_source=x&a=%E4%B8%AD#faq');
      assert.equal(page.at(), right + '?utm_source=x&a=%E4%B8%AD#faq');
      assert.equal(await page.lang(), right === zh(p) ? 'zh-CN' : 'en');
      assert.equal(page.docs.length, from === right ? 1 : 2, 'one redirect at most: ' + from);
    }
    for (const p of LEFT_OUT) for (const from of [en(p), zh(p)]) { await open(page, from); assert.equal(page.at(), from); }
    await open(page, '/pay-mentorship'); assert.equal(page.at(), '/pay-mentorship');
    await page.context().close();
  });
}

T('the toggle wins from then on, both ways, on every pair', async () => {
  for (const p of PAIRS) {
    const page = await visitor(['zh-CN']);
    await open(page, en(p)); assert.equal(page.at(), zh(p));
    await toggle(page, 'EN'); assert.equal(page.at(), en(p));
    await open(page, OUT); await open(page, en('about')); assert.equal(page.at(), '/about', 'EN is remembered');
    await open(page, zh(p)); assert.equal(page.at(), zh(p), 'a Chinese link stays Chinese');
    await open(page, en('about')); assert.equal(page.at(), '/about', 'and does not change what is remembered');
    await open(page, en(p));
    await toggle(page, '中文'); assert.equal(page.at(), zh(p));
    await open(page, en('about')); assert.equal(page.at(), '/about-cn', '中文 is remembered');
    await page.context().close();
  }
});

T('a toggle on a page that is left out is remembered too', async () => {
  for (const p of LEFT_OUT) {
    const page = await visitor(['en-US']);
    await open(page, en(p)); await toggle(page, '中文'); assert.equal(page.at(), zh(p));
    await open(page, '/about'); assert.equal(page.at(), '/about-cn');
    await page.context().close();
  }
});

T('Back leaves the site, and Back or reload never redirects', async () => {
  const page = await visitor(['zh-CN']);
  await open(page, OUT + '?to=' + encodeURIComponent(SITE + '/about'));
  await page.click('#go'); await page.waitForURL('**/about-cn'); await settle(page);
  await page.goBack({ waitUntil: 'commit' }); await settle(page);
  assert(page.url().startsWith(OUT), page.url());
  await page.goForward({ waitUntil: 'commit' }); await settle(page); assert.equal(page.at(), '/about-cn');
  await toggle(page, 'EN'); assert.equal(page.at(), '/about');
  await page.goBack({ waitUntil: 'commit' }); await settle(page); assert.equal(page.at(), '/about-cn');
  await page.reload(); await settle(page); assert.equal(page.at(), '/about-cn');
  await page.context().close();
});

T('a click inside the site is never redirected', async () => {
  const page = await visitor(['zh-CN']);
  await open(page, '/pay-mentorship');   // English page, no language chosen
  await page.evaluate(() => { const a = document.createElement('a'); a.href = '/results#beijing'; document.body.append(a); a.click(); });
  await page.waitForURL('**/results#beijing'); await settle(page); assert.equal(page.at(), '/results#beijing');
  await page.context().close();
});

T('blocked storage: arrival, the toggle and later clicks still work', async () => {
  for (const ua of [UA, WECHAT]) for (const p of ['index', 'about', 'card/jingjing', 'contact']) {
    const page = await visitor(['zh-CN'], { ua, blocked: true });
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    await open(page, p === 'contact' ? zh(p) : en(p)); assert.equal(page.at(), zh(p));
    await toggle(page, 'EN'); assert.equal(page.at(), en(p) + '?lang=en');
    await toggle(page, '中文'); assert.equal(page.at(), zh(p) + '?lang=zh');
    await toggle(page, 'EN'); assert.equal(page.at(), en(p) + '?lang=en');
    assert.deepEqual(errors.filter(e => /blocked/.test(e)), []);
    await page.context().close();
  }
  // Even a browser that also hides the referrer does not bounce the visitor back.
  const page = await visitor(['zh-CN'], { blocked: true });
  await page.addInitScript(() => Object.defineProperty(document, 'referrer', { get: () => '' }));
  await open(page, '/about'); assert.equal(page.at(), '/about-cn');
  await toggle(page, 'EN'); assert.equal(page.at(), '/about?lang=en');
  await page.context().close();
});

T('WeChat follows the phone, and remembers the toggle', async () => {
  for (const ua of [WECHAT, WECHAT_ANDROID]) {
    const page = await visitor(['zh-CN', 'en-US'], { ua, bare: true });
    for (const p of PAIRS) { await open(page, en(p) + '?from=singlemessage#faq'); assert.equal(page.at(), zh(p) + '?from=singlemessage#faq'); }
    await toggle(page, 'EN'); await open(page, '/index-cn'); assert.equal(page.at(), '/index-cn'); await open(page, '/'); assert.equal(page.at(), '/');
    await page.context().close();
  }
});

T('?lang= keeps a shared link in one language', async () => {
  const page = await visitor(['zh-CN']);
  await open(page, '/mentorship?lang=en'); assert.equal(page.at(), '/mentorship?lang=en');
  await open(page, '/mentorship'); assert.equal(page.at(), '/mentorship-cn', 'and is not remembered');
  await page.context().close();
});

T('no flash: nothing is painted while the right page loads', async () => {
  const page = await visitor(['zh-CN']);
  const seen = [];
  page.on('console', m => { if (m.text().startsWith('SEEN ')) seen.push(m.text().slice(5)); });
  await page.addInitScript(() => setInterval(() => console.log('SEEN ' + [location.pathname, getComputedStyle(document.documentElement).display, performance.getEntriesByName('first-contentful-paint').length]), 50));
  slow = '/about-cn';
  try {
    const nav = page.goto(SITE + '/about', { waitUntil: 'commit' }).catch(() => {});
    await nav; await page.waitForURL('**/about-cn'); await settle(page);
    const first = seen.filter(x => x.startsWith('/about,'));
    assert(first.length > 5, 'the wait was observed');
    assert.deepEqual([...new Set(first)], ['/about,none,0']);
  } finally { slow = ''; }
  await page.context().close();
});

T('crawlers, previews, iframes and localhost see the page they asked for', async () => {
  for (const ua of ['Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)', 'Mozilla/5.0 (compatible; Baiduspider/2.0)', 'Mozilla/5.0 (compatible; Google-InspectionTool/1.0;)',
    'Mozilla/5.0 (compatible; bingbot/2.0)', 'facebookexternalhit/1.1', 'Slackbot-LinkExpanding 1.0', 'WhatsApp/2.23', 'Mozilla/5.0 (compatible; ChatGPT-User/1.0)', 'Mozilla/5.0 Chrome-Lighthouse', 'Mozilla/5.0 SkypeUriPreview']) {
    for (const [l, at] of [['en-US', '/about-cn'], ['zh-CN', '/about']]) {
      const page = await visitor([l], { ua, bare: true }); await open(page, at); assert.equal(page.at(), at, ua); await page.context().close();
    }
  }
  const page = await visitor(['zh-CN']);
  await page.goto(OUT + '?frame=' + encodeURIComponent(SITE + '/about')); await page.waitForTimeout(500);
  assert.equal(page.frames()[1].url(), SITE + '/about');
  await open(page, 'http://localhost/about'); assert.equal(page.url(), 'http://localhost/about');
  await page.context().close();
});

T('pages that switch in place share the choice', async () => {
  const at = { register: '/events/isb-winter-2027/register', isb: '/talks/2026-10-isb-parent-coffee' };   // the ACAMIS talk page is English only
  for (const url of Object.values(at)) for (const [l, want] of [[['fr-FR', 'zh-CN'], 'zh-CN'], [['zh-TW'], 'zh-CN'], [['fr-FR'], 'en'], [['en-US', 'zh-CN'], 'en']]) {
    const page = await visitor(l); await open(page, url); assert.equal(await page.lang(), want, url + ' ' + l); await page.context().close();
  }
  const page = await visitor(['zh-CN']);
  await open(page, '/about'); await toggle(page, 'EN');
  for (const url of Object.values(at)) { await open(page, url); assert.equal(await page.lang(), 'en', url); }
  await page.locator('.lang button[data-set=zh]').evaluate(b => b.click());
  await open(page, '/about'); assert.equal(page.at(), '/about-cn');
  await open(page, at.register); assert.equal(await page.lang(), 'zh-CN');
  await page.locator('[data-lang=en]').first().evaluate(b => b.click());
  await open(page, '/about'); assert.equal(page.at(), '/about');
  await page.context().close();
  const shut = await visitor(['fr-FR', 'zh-CN'], { blocked: true });
  for (const url of Object.values(at)) { await open(shut, url); assert.equal(await shut.lang(), 'zh-CN', url); }
  await shut.context().close();
});

test('hreflang and canonical agree on both pages of every indexable pair', () => {
  const read = u => fs.readFileSync(path.join(ROOT, (u === '/' ? '/index' : u) + '.html'), 'utf8');
  for (const p of ALL) {
    const pages = [read(en(p)), read(zh(p))], noindex = pages.some(s => /name="robots" content="[^"]*noindex/.test(s));
    pages.forEach((s, i) => {
      const alts = [...s.matchAll(/<link rel="alternate" hreflang="([^"]*)" href="([^"]*)"/g)].map(m => [m[1], m[2]]);
      if (noindex) return assert.deepEqual(alts, [], p);
      const [E, Z] = ['https://arenaschool.org' + en(p), 'https://arenaschool.org' + zh(p)];
      assert.deepEqual([...s.matchAll(/rel="canonical" href="([^"]*)"/g)].map(m => m[1]), [i ? Z : E]);
      assert.deepEqual(alts, [['en', E], ['zh-CN', Z], ['x-default', E]]);
    });
  }
});
