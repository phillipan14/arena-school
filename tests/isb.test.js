// ISB winter 2027 registration service: storage-first submission, references, access control, notifications.
const { test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');

const hash = pw => 'salt:' + crypto.scryptSync(pw, 'salt', 32).toString('hex');
process.env.LUX_SESSION_SECRET = 'lux-test-secret';
process.env.LUX_RESULTS_PASSWORD_HASH = hash('lux-password');
process.env.ISB_SESSION_SECRET = 'isb-test-secret';
process.env.ISB_ADMIN_PASSWORD_HASH = hash('isb-password');
process.env.LUX_BLOB_READ_WRITE_TOKEN = 'vercel_blob_rw_test_token';

const store = require('../services/lux-api/lib/isb-store');
const isbAuth = require('../services/lux-api/lib/isb-auth');
const luxAuth = require('../services/lux-api/lib/lux-auth');
const register = require('../services/lux-api/api/isb-register');
const admin = require('../services/lux-api/api/isb-registrations');
const luxResults = require('../services/lux-api/api/lux-results');

// In-memory stand-in for the private Blob store, with the same overwrite and ETag rules.
function memoryBlob() {
  const files = new Map(); let n = 0; const calls = { put: 0, list: 0, get: 0 };
  const notFound = () => Object.assign(new Error('The requested blob does not exist'), { name: 'BlobNotFoundError' });
  return {
    files, calls,
    async put(pathname, body, o) {
      calls.put++;
      assert.equal(o.access, 'private'); assert.equal(o.addRandomSuffix, false);
      const f = files.get(pathname);
      if (f && !o.allowOverwrite) throw new Error('This blob already exists');
      if (f && o.ifMatch && o.ifMatch !== f.etag) throw Object.assign(new Error('precondition'), { name: 'BlobPreconditionFailedError' });
      const etag = '"e' + (++n) + '"'; files.set(pathname, { body, etag });
      return { pathname, etag };
    },
    async head(pathname) { const f = files.get(pathname); if (!f) throw notFound(); return { pathname, etag: f.etag }; },
    async get(pathname) { calls.get++; const f = files.get(pathname); if (!f) return null; return { statusCode: 200, stream: new Blob([f.body]).stream(), blob: { etag: f.etag } }; },
    async list({ prefix }) { calls.list++; return { blobs: [...files.keys()].filter(k => k.startsWith(prefix)).map(pathname => ({ pathname })), hasMore: false }; },
  };
}

const original = { ...store.deps };
let mem, fetches;
const realFetch = global.fetch;
beforeEach(() => {
  mem = memoryBlob(); Object.assign(store.deps, mem); fetches = [];
  global.fetch = async (url, init) => { fetches.push({ url: String(url), body: JSON.parse(init.body) }); return { ok: true, json: async () => ({ ok: true }) }; };
  register._test.hits.clear(); admin._test.throttle.attempts.clear();
  delete process.env.ARENA_SLACK_BOT_TOKEN; delete process.env.RESEND_API_KEY;
});
afterEach(() => { Object.assign(store.deps, original); global.fetch = realFetch; });

const response = () => ({ headers: {}, setHeader(k, v) { this.headers[k] = v; }, status(n) { this.code = n; return this; }, json(v) { this.data = v; return this; }, end() { return this; } });
const call = async (handler, req) => { const res = response(); await handler({ headers: {}, ...req }, res); return res; };
const ORIGIN = { origin: 'https://arenaschool.org' };
const valid = (over = {}) => ({
  parentName: 'Parent Test', email: 'parent@example.com', contact: 'wechat-id', studentName: 'Student Secret',
  grade: '8', school: 'Example School', isbStudent: 'no', pickupNames: 'Adult One, Adult Two', notes: 'Peanut allergy', lang: 'en', ...over,
});
const records = () => [...mem.files.keys()].filter(k => k.startsWith(store.PREFIX.registrations));

test('References are ISB- plus four characters that are easy to type (no 0, O, 1 or I)', () => {
  assert.equal(store.ALPHABET.length, 32);
  assert.doesNotMatch(store.ALPHABET, /[0O1I]/);
  for (let i = 0; i < 3000; i++) {
    const ref = store.newReference();
    assert.match(ref, /^ISB-[A-HJ-NP-Z2-9]{4}$/);
    assert.match(ref, store.REFERENCE);
  }
});

test('Every stored registration gets a reference no other record uses', async () => {
  const seen = new Set();
  for (let i = 0; i < 150; i++) seen.add((await store.createRegistration(valid())).reference);
  assert.equal(seen.size, 150);
  assert.equal(records().length, 150);
});

test('A taken reference is never overwritten: allocation draws again', async () => {
  // The first two candidates already exist, the third loses a race at write time.
  let heads = 0, raced = false;
  store.deps.head = async p => (++heads <= 2 ? { pathname: p } : mem.head(p));
  store.deps.put = async (p, body, o) => {
    if (!raced && p.startsWith(store.PREFIX.registrations)) { raced = true; await mem.put(p, '{"taken":true}', o); throw new Error('This blob already exists'); }
    return mem.put(p, body, o);
  };
  const saved = await store.createRegistration(valid());
  assert.match(saved.reference, store.REFERENCE);
  const stored = records().map(p => JSON.parse(mem.files.get(p).body));
  assert.equal(stored.length, 2);
  assert.equal(stored.filter(r => r.taken).length, 1, 'the record that won the race is untouched');
  assert.equal(stored.find(r => r.reference).reference, saved.reference);
});

test('Allocation gives up rather than overwrite when every candidate is taken', async () => {
  store.deps.head = async p => ({ pathname: p });
  await assert.rejects(store.createRegistration(valid()), /unique reference/);
  assert.equal(records().length, 0);
});

test('Submission succeeds only after durable storage', async () => {
  process.env.ARENA_SLACK_BOT_TOKEN = 'xoxb-test'; process.env.RESEND_API_KEY = 're_test';
  store.deps.put = async () => { throw new Error('storage unavailable'); };
  const res = await call(register, { method: 'POST', body: valid() });
  assert.equal(res.code, 503);
  assert.equal(res.data.ok, false);
  assert(!res.data.reference);
  assert.equal(fetches.length, 0, 'no notification for an unsaved registration');
  assert.match(res.data.errorZh, /仍保留在本页/);
});

test('A saved registration survives Slack and email failures', async () => {
  process.env.ARENA_SLACK_BOT_TOKEN = 'xoxb-test'; process.env.RESEND_API_KEY = 're_test';
  global.fetch = async () => { throw new Error('provider down'); };
  const res = await call(register, { method: 'POST', body: valid() });
  assert.equal(res.code, 200);
  assert(res.data.ok);
  assert.match(res.data.reference, store.REFERENCE);
  assert.equal(res.data.emailed, false);
  assert(mem.files.has(store.PREFIX.registrations + res.data.reference + '.json'));
});

test('A retried submission returns the same reference instead of a second registration', async () => {
  const body = valid({ submissionId: 'abcdef0123456789abcdef0123456789' });
  const a = await call(register, { method: 'POST', body });
  const b = await call(register, { method: 'POST', body });
  assert.equal(a.data.reference, b.data.reference);
  assert.equal(records().length, 1);
});

test('Non-ISB students need drop-off and pick-up names; ISB students never store them', async () => {
  let res = await call(register, { method: 'POST', body: valid({ pickupNames: '  ' }) });
  assert.equal(res.code, 400); assert.equal(res.data.field, 'pickupNames'); assert(res.data.errorZh);
  assert.equal(records().length, 0);
  res = await call(register, { method: 'POST', body: valid({ isbStudent: 'yes', pickupNames: 'Should be dropped' }) });
  assert.equal(res.code, 200);
  const saved = JSON.parse(mem.files.get(store.PREFIX.registrations + res.data.reference + '.json').body);
  assert.equal(saved.registration.pickupNames, '');
  assert.equal(saved.registration.isbStudent, 'yes');
  res = await call(register, { method: 'POST', body: valid({ isbStudent: 'maybe' }) });
  assert.equal(res.code, 400); assert.equal(res.data.field, 'isbStudent');
});

test('Required fields, grade range and email are checked on the server', async () => {
  for (const [over, field] of [[{ parentName: '' }, 'parentName'], [{ studentName: '' }, 'studentName'], [{ contact: '' }, 'contact'], [{ school: '' }, 'school'], [{ email: 'not-an-email' }, 'email'], [{ grade: '5' }, 'grade'], [{ grade: '13' }, 'grade']]) {
    const res = await call(register, { method: 'POST', body: valid(over) });
    assert.equal(res.code, 400, JSON.stringify(over)); assert.equal(res.data.field, field);
  }
  assert.equal(records().length, 0);
});

test('Honeypot submissions are accepted silently and never stored', async () => {
  const res = await call(register, { method: 'POST', body: valid({ website: 'http://spam.example' }) });
  assert.equal(res.code, 200); assert(!res.data.reference); assert.equal(mem.calls.put, 0);
});

test('Slack gets the reference, parent, grade and school, never the student name or contact details', async () => {
  process.env.ARENA_SLACK_BOT_TOKEN = 'xoxb-test'; process.env.RESEND_API_KEY = 're_test';
  const res = await call(register, { method: 'POST', body: valid({ parentName: '<!channel> Parent' }) });
  const slack = fetches.find(f => f.url.includes('slack.com'));
  assert.equal(slack.body.channel, 'C0C4U3NS4TB');
  assert.match(slack.body.text, new RegExp(res.data.reference));
  assert.match(slack.body.text, /Grade 8 · Example School/);
  assert.match(slack.body.text, /&lt;!channel&gt; Parent/);
  for (const secret of ['Student Secret', 'parent@example.com', 'wechat-id', 'Peanut', 'Adult One']) assert(!slack.body.text.includes(secret), secret);
  const mail = fetches.find(f => f.url.includes('resend.com'));
  assert.deepEqual(mail.body.to, ['parent@example.com']);
  assert.equal(mail.body.reply_to, 'contact@arenaschool.org');
  for (const needed of [res.data.reference, '¥6,000', '¥12,000', 'December 29, 2026', '2026年12月29日', 'register?lang=en&ref=' + res.data.reference + '#pay']) assert(mail.body.text.includes(needed), needed);
  assert(!mail.body.text.includes('Student Secret'));
  // The email gives the note pattern (the child's name stays out of email) and never asks for the reference in the note.
  for (const needed of ['Payment note: ISB-[child’s name]-1', 'Payment note: ISB-[child’s name]-2', '付款备注：ISB-孩子姓名-1', '付款备注：ISB-孩子姓名-2']) assert(mail.body.text.includes(needed), needed);
  assert.doesNotMatch(mail.body.text, new RegExp('(put|填写) ' + res.data.reference));
  assert(!mail.body.subject.includes(res.data.reference));
  assert.doesNotMatch(slack.body.text, /by reference/);
  assert(!mail.body.html.includes('<!channel>'), 'email HTML is escaped');
  assert.equal(res.data.emailed, true);
});

test('ISB and Lux sessions are separate even if their secrets match', () => {
  const now = Date.now();
  const isbCookie = isbAuth.sessionCookie(now), luxCookie = luxAuth.sessionCookie(now);
  assert.match(isbCookie, /^__Host-isb_registrations=/); assert.match(luxCookie, /^__Host-lux_results=/);
  assert(isbCookie.includes('HttpOnly; Secure; SameSite=Strict'));
  assert(isbAuth.authorized({ headers: { cookie: isbCookie } }, now));
  assert(!luxAuth.authorized({ headers: { cookie: isbCookie } }, now));
  assert(!isbAuth.authorized({ headers: { cookie: luxCookie } }, now));
  assert(!isbAuth.passwordMatches('lux-password')); assert(isbAuth.passwordMatches('isb-password'));
  assert(!luxAuth.passwordMatches('isb-password'));
  // A Lux cookie value renamed to the ISB cookie fails too, even with one shared secret.
  const saved = process.env.ISB_SESSION_SECRET; process.env.ISB_SESSION_SECRET = process.env.LUX_SESSION_SECRET;
  try {
    const value = luxAuth.sessionCookie(now).split(';')[0].split('=')[1];
    assert(!isbAuth.authorized({ headers: { cookie: '__Host-isb_registrations=' + value } }, now));
  } finally { process.env.ISB_SESSION_SECRET = saved; }
  assert(!isbAuth.authorized({ headers: { cookie: isbCookie } }, now + 9 * 3600000), 'sessions expire');
});

test('Registrations stay locked without the ISB session, including for Lux results users', async () => {
  await store.createRegistration(valid());
  mem.calls.list = 0; mem.calls.get = 0;
  for (const cookie of [undefined, luxAuth.sessionCookie().split(';')[0]]) {
    const res = await call(admin, { method: 'GET', headers: cookie ? { cookie } : {} });
    assert.equal(res.code, 401); assert(!res.data.registrations);
    assert.match(res.headers['Cache-Control'], /no-store/); assert.match(res.headers['X-Robots-Tag'], /noindex/);
  }
  assert.equal(mem.calls.list + mem.calls.get, 0, 'storage is never read before authorization');
  const res = await call(admin, { method: 'POST', headers: { ...ORIGIN, cookie: luxAuth.sessionCookie().split(';')[0] }, body: { action: 'status', reference: 'ISB-AAAA', status: 'paid', from: 'registered' } });
  assert.equal(res.code, 401);
  // And the Lux results never open with an ISB session.
  const lux = await call(luxResults, { method: 'GET', headers: { cookie: isbAuth.sessionCookie().split(';')[0] } });
  assert.equal(lux.code, 401);
});

test('Sign-in uses the ISB password, needs the site origin and is throttled', async () => {
  let res = await call(admin, { method: 'POST', headers: { origin: 'https://evil.example' }, body: { password: 'isb-password' } });
  assert.equal(res.code, 403);
  res = await call(admin, { method: 'POST', headers: ORIGIN, body: { password: 'lux-password' } });
  assert.equal(res.code, 401); assert(!res.headers['Set-Cookie']);
  res = await call(admin, { method: 'POST', headers: ORIGIN, body: { password: 'isb-password' } });
  assert.equal(res.code, 200); assert.match(res.headers['Set-Cookie'], /^__Host-isb_registrations=.+HttpOnly; Secure; SameSite=Strict/);
  for (let i = 0; i < 10; i++) await call(admin, { method: 'POST', headers: ORIGIN, body: { password: 'wrong' } });
  res = await call(admin, { method: 'POST', headers: ORIGIN, body: { password: 'isb-password' } });
  assert.equal(res.code, 429);
});

test('Status updates are signed-in, same-origin, validated and conflict-safe', async () => {
  const { reference } = await store.createRegistration(valid());
  const cookie = isbAuth.sessionCookie().split(';')[0];
  const update = (body, headers = { ...ORIGIN, cookie }) => call(admin, { method: 'POST', headers, body: { action: 'status', reference, ...body } });
  assert.equal((await update({ status: 'deposit', from: 'registered' }, { cookie })).code, 403);
  assert.equal((await update({ status: 'refunded', from: 'registered' })).code, 400);
  assert.equal((await call(admin, { method: 'POST', headers: { ...ORIGIN, cookie }, body: { action: 'status', reference: 'ISB-ZZZZ', status: 'paid', from: 'registered' } })).code, 404);
  let res = await update({ status: 'deposit', from: 'registered' });
  assert.equal(res.code, 200); assert.equal(res.data.status, 'deposit');
  res = await update({ status: 'paid', from: 'registered' });   // someone saw a stale status
  assert.equal(res.code, 409);
  res = await update({ status: 'paid', from: 'deposit' });
  assert.equal(res.code, 200);
  const list = await call(admin, { method: 'GET', headers: { cookie } });
  assert.equal(list.code, 200);
  const row = list.data.registrations.find(r => r.reference === reference);
  assert.equal(row.status, 'paid'); assert(row.statusUpdatedAt);
  assert.equal(row.registration.studentName, 'Student Secret');
  const statusRecord = JSON.parse(mem.files.get(store.PREFIX.status + reference + '.json').body);
  assert.deepEqual(statusRecord.history.map(h => h.to), ['deposit', 'paid']);
  const registration = JSON.parse(mem.files.get(store.PREFIX.registrations + reference + '.json').body);
  assert.equal(registration.status, undefined, 'status changes never rewrite the registration itself');
});

test('A concurrent status write is rejected rather than silently overwritten', async () => {
  const { reference } = await store.createRegistration(valid());
  await store.setStatus(reference, 'deposit', 'registered');
  const realPut = store.deps.put;
  store.deps.put = async (p, b, o) => { if (p.startsWith(store.PREFIX.status)) await realPut(p, '{"status":"paid"}', { ...o, ifMatch: undefined }); return realPut(p, b, o); };
  await assert.rejects(store.setStatus(reference, 'paid', 'deposit'), store.StatusConflict);
});
