'use strict';

require('dotenv').config();

// Verify required environment variables. Redis and Google OAuth are optional.
const requiredEnv = ['DATABASE_URL', 'JWT_SECRET'];
requiredEnv.forEach((key) => {
  if (!process.env[key]) {
    console.error(`❌ CRITICAL ERROR: Missing environment variable: ${key}. Please check your .env file.`);
    process.exit(1);
  }
});

if (process.env.JWT_SECRET.length < 32) {
  const msg = 'JWT_SECRET should be at least 32 random characters (e.g. `openssl rand -hex 32`).';
  if (process.env.NODE_ENV === 'production') {
    console.error(`❌ CRITICAL ERROR: ${msg}`);
    process.exit(1);
  }
  console.warn(`⚠️  ${msg}`);
}

const http = require('http');

const { connectDB }     = require('./config/db');
const { connectRedis }  = require('./config/redis');
const { googleEnabled } = require('./config/passport');
const { createApp }     = require('./app');
const socketUtil        = require('./utils/socket');

// ─────────────────────────────────────────────
//  Bootstrap
// ─────────────────────────────────────────────
const PORT = process.env.PORT || 5005;
const ENV  = process.env.NODE_ENV || 'development';

async function bootstrap() {
  // 1. Verify external connections before accepting traffic
  await connectDB();
  await connectRedis();

  if (!googleEnabled) {
    console.warn('⚠️  GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET not set — Google sign-in disabled.');
  }

  // 2. Start listening
  const server = http.createServer(createApp());
  socketUtil.init(server);

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`✅  API server listening on port ${PORT} [${ENV}]`);
  });
}

bootstrap().catch((err) => {
  console.error('❌  Failed to start server:', err.message);
  process.exit(1);
});
