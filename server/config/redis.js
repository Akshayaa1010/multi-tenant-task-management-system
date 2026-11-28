'use strict';

const Redis = require('ioredis');

// ─────────────────────────────────────────────
//  ioredis Client
//
//  A single shared client is exported and reused
//  across the application. Redis is optional: when
//  REDIS_URL is unset, `redis` is null and callers
//  fall back to in-memory behaviour (single instance).
// ─────────────────────────────────────────────
const redis = process.env.REDIS_URL
  ? new Redis(process.env.REDIS_URL, {
    // Automatically reconnect on disconnect
    retryStrategy(times) {
      return Math.min(times * 100, 3000); // cap at 3 s
    },

    // Surface errors without crashing the process
    lazyConnect        : true,  // connect() is called explicitly in connectRedis()
    maxRetriesPerRequest: 3,
    enableReadyCheck   : true,
    connectTimeout     : 5000,
  })
  : null;

// ── Event hooks ───────────────────────────────
if (redis) {
  redis.on('error', (err) => {
    console.error('❌  Redis error:', err.message);
  });

  redis.on('reconnecting', () => {
    console.warn('⚠️  Redis reconnecting…');
  });
}

// ─────────────────────────────────────────────
//  connectRedis
//  Called once at startup to verify connectivity.
// ─────────────────────────────────────────────
async function connectRedis() {
  if (!redis) {
    console.warn('⚠️  REDIS_URL not set — running without Redis (single-instance mode).');
    return;
  }

  try {
    await redis.connect();
    const pong = await redis.ping();
    console.log(`✅  Redis connected — PING: ${pong}`);
  } catch (err) {
    console.error('❌  Redis connection failed:', err.message);
    throw err; // bubble up so bootstrap() can exit(1)
  }
}

module.exports = { redis, connectRedis };
