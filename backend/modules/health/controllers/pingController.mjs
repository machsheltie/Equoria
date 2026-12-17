/**
 * Ping Controller
 * Handles ping requests for health checks
 */
import logger from '../../../utils/logger.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';

export const handlePing = (req, res) => {
  const { name } = req.query;
  const message = name ? `pong, ${name}!` : 'pong';

  res.json({
    success: true,
    message,
    timestamp: new Date().toISOString(),
  });
};

/**
 * Health Check Controller
 * Health check including database connectivity, on the public router.
 *
 * Anonymous callers get statuses only: no environment, version, error text or
 * cache internals (Equoria-xxu52, owner ruling 2026-10-22; same contract as
 * /health and /ready in Equoria-ht7qz). Detail stays in the server log. The DB
 * client is a parameter so the unreachable branch is tested with a real client.
 */
export const createHealthCheckHandler =
  ({ db }) =>
  async (req, res) => {
    const startTime = Date.now();
    const health = {
      status: 'healthy',
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
      services: {},
    };

    try {
      // Test database connectivity
      const dbStart = Date.now();
      await db.$queryRaw`SELECT 1`;
      const dbDuration = Math.max(1, Date.now() - dbStart);

      health.services.database = {
        status: 'healthy',
        responseTime: `${dbDuration}ms`,
      };

      logger.info('[health] Health check passed', {
        duration: `${Date.now() - startTime}ms`,
        dbResponseTime: `${dbDuration}ms`,
      });

      res.json({
        success: true,
        data: health,
      });
    } catch (error) {
      health.status = 'unhealthy';
      // The driver message can name host:port — log it, never send it.
      health.services.database = { status: 'unhealthy' };

      logger.error('[health] Health check failed', {
        error: error.message,
        duration: `${Date.now() - startTime}ms`,
      });

      res.status(503).json({
        success: false,
        data: health,
        message: 'Service unhealthy',
      });
    }
  };

export const handleHealthCheck = createHealthCheckHandler({ db: prisma });
