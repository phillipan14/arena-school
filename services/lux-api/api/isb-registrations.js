// /api/isb-registrations: the Arena team's private view of ISB winter 2027 registrations.
// GET lists registrations (signed-in only). POST signs in, signs out, or updates one payment status.
// Uses the ISB session only: a Lux results session never opens this view.
const auth = require('../lib/isb-auth');
const { createThrottle } = require('../lib/session-auth');
const store = require('../lib/isb-store');

const throttle = createThrottle({ limit: 10, windowMs: 15 * 60 * 1000 });

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.setHeader('Vary', 'Cookie');
  if (req.method === 'POST') {
    if (!auth.sameOrigin(req)) return res.status(403).json({ ok: false, error: 'Please sign in from the registrations page.' });
    let body;
    try { body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body; } catch { return res.status(400).json({ ok: false }); }
    if (body?.action === 'logout') { res.setHeader('Set-Cookie', auth.logoutCookie()); return res.status(200).json({ ok: true }); }
    if (body?.action === 'status') {
      if (!auth.authorized(req)) return res.status(401).json({ ok: false, error: 'Please sign in again.' });
      const { reference, status, from } = body;
      if (![reference, status, from].every(v => typeof v === 'string') || !store.REFERENCE.test(reference)
        || !store.STATUSES.includes(status) || !store.STATUSES.includes(from)) {
        return res.status(400).json({ ok: false, error: 'Invalid status update.' });
      }
      try {
        const saved = await store.setStatus(reference, status, from);
        if (!saved) return res.status(404).json({ ok: false, error: 'No registration with that reference.' });
        return res.status(200).json({ ok: true, reference, status: saved.status, statusUpdatedAt: saved.updatedAt });
      } catch (e) {
        if (e instanceof store.StatusConflict) return res.status(409).json({ ok: false, error: 'Someone else changed this status. The list has been refreshed; check it and try again.' });
        return res.status(503).json({ ok: false, error: 'Could not save the status. Please try again.' });
      }
    }
    if (!auth.configured()) return res.status(503).json({ ok: false, error: 'Access is not configured yet.' });
    if (throttle.blocked(req)) return res.status(429).json({ ok: false, error: 'Too many attempts. Try again in 15 minutes.' });
    if (!auth.passwordMatches(body?.password)) return res.status(401).json({ ok: false, error: 'Incorrect password.' });
    throttle.reset(req);
    res.setHeader('Set-Cookie', auth.sessionCookie());
    return res.status(200).json({ ok: true });
  }
  if (req.method !== 'GET') { res.setHeader('Allow', 'GET, POST'); return res.status(405).json({ ok: false }); }
  if (!auth.authorized(req)) return res.status(401).json({ ok: false, error: 'Please sign in.' });
  try {
    const registrations = await store.readRegistrations();
    return res.status(200).json({ ok: true, registrations, statuses: store.STATUSES, updatedAt: new Date().toISOString() });
  } catch { return res.status(503).json({ ok: false, error: 'Could not load registrations. Please refresh in a moment.' }); }
};

module.exports._test = { throttle };
