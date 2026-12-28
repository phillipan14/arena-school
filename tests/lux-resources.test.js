const { test } = require('node:test'), assert = require('node:assert/strict');
const store = require('../services/lux-api/lib/lux-resources-store');
const page = f => ({ file: f, links: [{ href: 'https://secret.example' }], copies: [], text: 'page words' });
const manifest = { days: [
  { day: 1, date: '2026-12-27', docs: [{ id: 'one', title: { en: 'One' }, about: { en: 'A' }, pages: { en: [page('pages/one/1.webp')], zh: [page('pages/one/zh-1.webp')] } }, { id: 'one-slides', kind: 'slides', title: { en: 'Deck' }, pages: { en: [page('pages/deck/1.webp')] } }] },
  { day: 2, date: '2026-12-28', docs: [{ id: 'two', title: { en: 'Two' }, about: { en: 'B' }, pages: { en: [page('pages/two/1.webp')] } }] },
] };
let reads;
async function call(query = {}, { state = { open: [1] }, method = 'GET', viewer = true } = {}) {
  reads = [];
  store.readManifest = async () => manifest;
  store.readState = async () => { if (state instanceof Error) throw state; return state; };
  store.readPage = async f => { reads.push(f); return Buffer.from('img'); };
  const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, status(n) { this.code = n; return this; }, json(d) { this.data = d; return this; }, send(d) { this.data = d; return this; } };
  await require('../services/lux-api/api/lux-resources')({ method, query, headers: viewer ? { 'x-arena-viewer': '1' } : {} }, res);
  assert.match(res.headers['Cache-Control'], /no-store/);
  return res;
}
test('The list shows every day but no page text, links or file names', async () => {
  const r = await call(); assert.equal(r.code, 200); assert.deepEqual(r.data.days.map(d => d.open), [true, false]);
  assert.doesNotMatch(JSON.stringify(r.data), /webp|secret|page words/);
});
test('A locked guide gives away nothing and never reads storage', async () => {
  for (const q of [{ doc: 'two' }, { doc: 'two', page: '1' }]) { const r = await call(q); assert.equal(r.code, 403); assert.deepEqual(r.data, { ok: false, locked: true }); assert.equal(reads.length, 0); }
});
test('An open guide shows pages, without storage paths', async () => {
  const r = await call({ doc: 'one' }); assert.equal(r.code, 200); assert.doesNotMatch(JSON.stringify(r.data), /webp/);
  const p = await call({ doc: 'one', page: '1' }); assert.equal(p.code, 200); assert.equal(p.headers['Content-Type'], 'image/webp');
});
test('Opening a page image directly is refused', async () => { const r = await call({ doc: 'one', page: '1' }, { viewer: false }); assert.equal(r.code, 403); assert.equal(reads.length, 0); });
test('Unknown guides and pages are not found', async () => { for (const q of [{ doc: 'x' }, { doc: ['one', 'two'] }, { doc: 'one', page: '0' }, { doc: 'one', page: '2' }, { doc: 'one', page: '../1' }, { doc: 'one', page: ['1', '1'] }]) assert.equal((await call(q)).code, 404); });
test('If the open/locked state is missing or broken, nothing opens', async () => {
  assert.equal((await call({ doc: 'one' }, { state: new Error('gone') })).code, 503);
  assert.equal((await call({ doc: 'one' }, { state: {} })).code, 403); assert.equal((await call({ doc: 'one' }, { state: { open: ['1'] } })).code, 403);
});
test('Only GET is allowed', async () => assert.equal((await call({}, { method: 'POST' })).code, 405));
test('Chinese is served when it exists, English otherwise', async () => {
  assert.equal((await call({ doc: 'one', lang: 'zh' })).data.lang, 'zh'); await call({ doc: 'one', lang: 'zh', page: '1' }); assert.deepEqual(reads, ['pages/one/zh-1.webp']);
  for (const lang of ['en', 'fr', '__proto__', ['zh'], undefined]) assert.equal((await call({ doc: 'one', lang })).data.lang, 'en');
  assert.equal((await call({ doc: 'one-slides', lang: 'zh' }, { state: { open: [1], slides: [1] } })).data.lang, 'en');
});
test('Slides stay hidden and shut until they are opened, even on an open day', async () => {
  assert.deepEqual((await call()).data.days[0].slides, []); assert.doesNotMatch(JSON.stringify((await call()).data), /Deck/);
  assert.equal((await call({ doc: 'one-slides' })).code, 403);
  const open = { state: { open: [], slides: [1] } }; assert.equal((await call({ doc: 'one-slides' }, open)).code, 200); assert.equal((await call({ doc: 'one' }, open)).code, 403);
  assert.equal((await call({}, open)).data.days[0].slides[0].id, 'one-slides');
});
test('One guide can open before the rest of its day', async () => {
  const early = { state: { open: [], docs: ['two', 'one-slides'] } }, r = await call({}, early);
  assert.deepEqual(r.data.days.map(d => d.open), [false, false]); assert.deepEqual(r.data.days.map(d => d.docs[0].open), [false, true]);
  assert.equal((await call({ doc: 'two' }, early)).code, 200); assert.equal((await call({ doc: 'two', page: '1' }, early)).code, 200);
  assert.equal((await call({ doc: 'one' }, early)).code, 403); assert.equal((await call({ doc: 'one-slides' }, early)).code, 403);
});
