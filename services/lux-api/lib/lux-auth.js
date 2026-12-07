// Lux results session (may be shared with the partner). Never reuse this password or secret for another view.
const { createAuth } = require('./session-auth');

module.exports = createAuth({
  scope: 'lux-results',
  cookie: '__Host-lux_results',
  passwordHashEnv: 'LUX_RESULTS_PASSWORD_HASH',
  secretEnv: 'LUX_SESSION_SECRET',
});
