// Password-gated, signed session cookies for the private team views.
// Each view gets its own cookie name, password hash, signing secret and scope, so a session for one view
// (for example the Lux results, which may be shared with a partner) never opens another (ISB registrations).
const crypto = require('node:crypto');

const ORIGINS = ['https://arenaschool.org', 'https://www.arenaschool.org'];

function equal(a, b) {
  const x = Buffer.from(a || ''), y = Buffer.from(b || '');
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

function createAuth({ scope, cookie, passwordHashEnv, secretEnv, maxAgeSeconds = 8 * 3600 }) {
  if (!scope || !cookie || !passwordHashEnv || !secretEnv) throw new Error('Incomplete session configuration');
  const secret = () => process.env[secretEnv];

  function configured() {
    return Boolean(process.env[passwordHashEnv] && secret());
  }
  function passwordMatches(password) {
    if (typeof password !== 'string' || password.length > 200) return false;
    const [salt, expected] = (process.env[passwordHashEnv] || '').split(':');
    if (!salt || !expected) return false;
    return equal(crypto.scryptSync(password, salt, 32).toString('hex'), expected);
  }
  // The scope is part of the signed payload, so even a shared secret cannot turn one view's cookie into another's.
  function sign(payload) {
    if (!secret()) throw new Error('Session secret missing');
    return crypto.createHmac('sha256', secret()).update(scope + '.' + payload).digest('base64url');
  }
  function sessionCookie(now = Date.now()) {
    const payload = Buffer.from(JSON.stringify({ scope, expires: now + maxAgeSeconds * 1000, nonce: crypto.randomBytes(12).toString('hex') })).toString('base64url');
    return `${cookie}=${payload}.${sign(payload)}; Path=/; Max-Age=${maxAgeSeconds}; HttpOnly; Secure; SameSite=Strict`;
  }
  function authorized(req, now = Date.now()) {
    if (!secret()) return false;
    const raw = String(req.headers?.cookie || '').split(';').map(x => x.trim()).find(x => x.startsWith(cookie + '='));
    if (!raw) return false;
    const [payload, signature, extra] = raw.slice(cookie.length + 1).split('.');
    if (!payload || extra !== undefined || !equal(signature, sign(payload))) return false;
    try {
      const data = JSON.parse(Buffer.from(payload, 'base64url'));
      return data.scope === scope && Number.isFinite(data.expires) && data.expires > now && data.expires <= now + maxAgeSeconds * 1000;
    } catch { return false; }
  }
  function logoutCookie() { return `${cookie}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Strict`; }
  function sameOrigin(req) { return ORIGINS.includes(req.headers?.origin); }

  return { scope, cookie, configured, authorized, passwordMatches, sessionCookie, logoutCookie, sameOrigin };
}

// Failed-login throttle per client address: `limit` attempts per `windowMs`.
function createThrottle({ limit = 10, windowMs = 15 * 60 * 1000 } = {}) {
  const attempts = new Map();
  const key = req => String(req.headers?.['x-forwarded-for'] || 'unknown').split(',')[0].trim();
  return {
    attempts,
    blocked(req, now = Date.now()) {
      for (const [k, v] of attempts) if (now - v.start > windowMs) attempts.delete(k);
      const a = attempts.get(key(req)) || { start: now, n: 0 };
      if (a.n >= limit) return true;
      a.n++; attempts.set(key(req), a);
      return false;
    },
    reset(req) { attempts.delete(key(req)); },
  };
}

module.exports = { createAuth, createThrottle };
