'use strict';

/**
 * Public URL of the web client: used for CORS, Socket.io and OAuth redirects.
 * On Render, RENDER_EXTERNAL_URL is set automatically, and the client is
 * served by this same service, so no configuration is needed there.
 */
function clientOrigin() {
  return process.env.CLIENT_ORIGIN || process.env.RENDER_EXTERNAL_URL || 'http://localhost:3000';
}

module.exports = { clientOrigin };
