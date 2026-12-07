// ISB winter registrations: Arena team only. Separate password, secret, cookie and scope from the Lux results.
const { createAuth } = require('./session-auth');

module.exports = createAuth({
  scope: 'isb-registrations',
  cookie: '__Host-isb_registrations',
  passwordHashEnv: 'ISB_ADMIN_PASSWORD_HASH',
  secretEnv: 'ISB_SESSION_SECRET',
});
