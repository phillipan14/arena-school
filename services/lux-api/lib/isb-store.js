// Private storage for ISB winter 2027 registrations (records hold children's names: never in Git, logs or static files).
//   registrations/<REF>.json   the registration, written once and never overwritten
//   status/<REF>.json          the team's payment status for that reference, with its history; conditional
//                              writes (ETag) so two people updating at once cannot silently overwrite each other
//   submissions/<ID>.json      the reference issued for one form submission, so a retried request returns the
//                              same reference instead of creating a second registration
const blob = require('@vercel/blob');
const { randomInt } = require('node:crypto');

const ROOT = 'isb-winter-2027/';
const PREFIX = { registrations: ROOT + 'registrations/', status: ROOT + 'status/', submissions: ROOT + 'submissions/' };
// No 0/O or 1/I, so a parent can type the reference into a payment note without guessing.
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const REFERENCE = /^ISB-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}$/;
const SUBMISSION_ID = /^[A-Za-z0-9_-]{16,64}$/;
const STATUSES = ['registered', 'deposit', 'paid'];

// Indirection so tests can stand in for the storage service.
const deps = { put: blob.put, get: blob.get, head: blob.head, list: blob.list };

function options() {
  const token = process.env.ISB_BLOB_READ_WRITE_TOKEN || process.env.LUX_BLOB_READ_WRITE_TOKEN;
  if (!token) throw new Error('ISB registration storage is not configured');
  return { token };
}
function configured() { return Boolean(process.env.ISB_BLOB_READ_WRITE_TOKEN || process.env.LUX_BLOB_READ_WRITE_TOKEN); }

function newReference() {
  let s = 'ISB-';
  for (let i = 0; i < 4; i++) s += ALPHABET[randomInt(ALPHABET.length)];
  return s;
}

async function exists(pathname) {
  try { await deps.head(pathname, options()); return true; }
  catch (e) { if (e instanceof blob.BlobNotFoundError || e?.name === 'BlobNotFoundError') return false; throw e; }
}

async function readJson(pathname) {
  const result = await deps.get(pathname, { ...options(), access: 'private', useCache: false });
  if (!result) return null;
  if (result.statusCode !== 200) throw new Error('A record could not be loaded');
  return { data: await new Response(result.stream).json(), etag: result.blob?.etag };
}

function write(pathname, data, extra = {}) {
  return deps.put(pathname, JSON.stringify(data), {
    ...options(), access: 'private', addRandomSuffix: false, contentType: 'application/json', allowOverwrite: false, ...extra,
  });
}

async function listAll(prefix) {
  const blobs = []; let cursor;
  do {
    const page = await deps.list({ ...options(), prefix, limit: 1000, cursor });
    blobs.push(...page.blobs); cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  return blobs;
}

// Bounded concurrency: never one request per family all at once.
async function readAll(blobs) {
  const out = [];
  for (let i = 0; i < blobs.length; i += 10) {
    out.push(...await Promise.all(blobs.slice(i, i + 10).map(async b => {
      const r = await readJson(b.pathname);
      if (!r) throw new Error('A record disappeared while loading');
      return r.data;
    })));
  }
  return out;
}

async function findSubmission(submissionId) {
  if (!SUBMISSION_ID.test(submissionId || '')) return null;
  const marker = await readJson(PREFIX.submissions + submissionId + '.json').catch(e => {
    if (e instanceof blob.BlobNotFoundError || e?.name === 'BlobNotFoundError') return null;
    throw e;
  });
  return marker && REFERENCE.test(marker.data?.reference) ? marker.data.reference : null;
}

// Resolves only once the registration is durably stored under a reference no other record uses.
async function createRegistration(registration, { submissionId, now = new Date() } = {}) {
  const previous = await findSubmission(submissionId);
  if (previous) return { reference: previous, repeated: true };
  for (let attempt = 0; attempt < 8; attempt++) {
    const reference = newReference();
    const pathname = PREFIX.registrations + reference + '.json';
    if (await exists(pathname)) continue;
    const record = { version: 1, reference, submittedAt: now.toISOString(), registration };
    try {
      await write(pathname, record);   // allowOverwrite: false, so a reference taken in the meantime fails here
    } catch (e) {
      if (await exists(pathname)) continue;   // lost a race for this reference: draw another
      throw e;
    }
    if (SUBMISSION_ID.test(submissionId || '')) {
      await write(PREFIX.submissions + submissionId + '.json', { reference }).catch(() => {});   // retry aid only
    }
    return { reference, submittedAt: record.submittedAt, repeated: false };
  }
  throw new Error('Could not allocate a unique reference');
}

async function readRegistrations() {
  const [records, statuses] = await Promise.all([
    listAll(PREFIX.registrations).then(readAll),
    listAll(PREFIX.status).then(readAll),
  ]);
  const byRef = new Map(statuses.filter(s => REFERENCE.test(s.reference)).map(s => [s.reference, s]));
  return records
    .filter(r => r.version === 1 && REFERENCE.test(r.reference) && r.registration && r.submittedAt)
    .map(r => {
      const s = byRef.get(r.reference);
      return { ...r, status: STATUSES.includes(s?.status) ? s.status : 'registered', statusUpdatedAt: s?.updatedAt || null };
    })
    .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
}

class StatusConflict extends Error {}

// `from` is the status the team member saw; if someone changed it since, nothing is written.
async function setStatus(reference, status, from, { now = new Date() } = {}) {
  if (!REFERENCE.test(reference) || !STATUSES.includes(status) || !STATUSES.includes(from)) throw new TypeError('Invalid status update');
  if (!await exists(PREFIX.registrations + reference + '.json')) return null;
  const pathname = PREFIX.status + reference + '.json';
  const current = await readJson(pathname).catch(e => {
    if (e instanceof blob.BlobNotFoundError || e?.name === 'BlobNotFoundError') return null;
    throw e;
  });
  const currentStatus = current?.data?.status || 'registered';
  if (currentStatus !== from) throw new StatusConflict(currentStatus);
  const history = [...(current?.data?.history || []), { from, to: status, at: now.toISOString() }].slice(-50);
  const data = { version: 1, reference, status, updatedAt: now.toISOString(), history };
  try {
    await write(pathname, data, current ? { allowOverwrite: true, ifMatch: current.etag } : {});
  } catch (e) {
    if (e instanceof blob.BlobPreconditionFailedError || e?.name === 'BlobPreconditionFailedError' || (!current && await exists(pathname))) {
      throw new StatusConflict('changed');
    }
    throw e;
  }
  return data;
}

module.exports = {
  createRegistration, readRegistrations, setStatus, newReference, configured, StatusConflict,
  ALPHABET, REFERENCE, STATUSES, PREFIX, deps,
};
