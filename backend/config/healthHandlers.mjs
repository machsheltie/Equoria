/**
 * ❤️  HEALTH / READINESS HANDLERS (Equoria-515lv)
 *
 * Liveness (`/health`) and readiness (`/ready`) request handlers,
 * extracted verbatim from app.mjs.
 *
 * Design constraints preserved exactly:
 * - /health stays lightweight (no DB ping) for Railway liveness probes so it
 *   does not consume one of the few pooled database connections.
 * - /ready performs a real `SELECT 1` DB ping for operators / deploy smoke
 *   tests and returns 503 when the DB is unreachable.
 * - Both responses set `Cache-Control: no-store` (ZAP rule 10049) because
 *   they reflect real-time state.
 */

import logger from '../utils/logger.mjs';
import prisma from '../../packages/database/prismaClient.mjs';

/**
 * GET /health — liveness probe. Lightweight by design: never pings the DB.
 */
export const healthHandler = async (req, res) => {
  // Liveness output reflects real-time state — never cache (ZAP rule 10049).
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    success: true,
    status: 'healthy',
    message: 'Server is healthy',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    services: {
      api: 'healthy',
    },
  });
};

/**
 * GET /ready — readiness probe. Performs a real DB ping on `db`; 503 when
 * unreachable. The client is a parameter so the unreachable branch can be
 * exercised with a real client pointed at a dead port.
 */
export const createReadyHandler =
  ({ db }) =>
  async (req, res) => {
    let dbInfo = { status: 'healthy' };
    let statusCode = 200;

    try {
      const dbStart = Date.now();
      await db.$queryRaw`SELECT 1`;
      dbInfo.responseTime = `${Date.now() - dbStart}ms`;
    } catch (error) {
      // The driver message can name host:port — log it, never send it (Equoria-ht7qz).
      dbInfo = { status: 'unhealthy' };
      statusCode = 503;
      logger.error(`[ReadinessCheck] Database unreachable: ${error.message}`);
    }

    // Readiness flips on DB state — must reflect real-time health, never cache.
    res.setHeader('Cache-Control', 'no-store');
    res.status(statusCode).json({
      success: statusCode === 200,
      status: statusCode === 200 ? 'ready' : 'notReady',
      message: statusCode === 200 ? 'Server is ready' : 'Database unreachable',
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
      services: {
        api: 'healthy',
        database: dbInfo,
      },
    });
  };

export const readyHandler = createReadyHandler({ db: prisma });

/**
 * GET /api-info — static endpoint map. Mutable across deploys → never cache.
 */
export const apiInfoHandler = (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    success: true,
    message: 'Equoria API v1.0',
    documentation: '/api-docs',
    versioned: '/api/v1',
    // Equoria-ccjj7: only the real /api/v1 mounts (Equoria-4bs3s removed the
    // unversioned /api/* ones; trait-discovery and milestones are gone).
    // backend/__tests__/apiInfoAdvertisedRoutes.test.mjs walks the app's mount
    // tree and fails on any address here that only reaches the 404 handler.
    endpoints: {
      auth: '/api/v1/auth',
      horses: '/api/v1/horses',
      users: '/api/v1/users',
      training: '/api/v1/training',
      competition: '/api/v1/competition',
      breeds: '/api/v1/breeds',
      foals: '/api/v1/foals',
      traits: '/api/v1/traits',
      grooms: '/api/v1/grooms',
      leaderboards: '/api/v1/leaderboards',
      admin: '/api/v1/admin',
    },
    health: '/health',
  });
};
