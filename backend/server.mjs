/**
 * 🏇 EQUORIA BACKEND - Server Entry Point
 *
 * Main server startup file with environment validation and error handling.
 * Validates all required environment variables before starting the Express app.
 *
 * 🔐 SECURITY:
 * - Environment validation at startup (fail-fast)
 * - Strong JWT secret requirements
 * - Database password validation
 *
 * 🚀 STARTUP SEQUENCE:
 * 1. Load environment variables (.env)
 * 2. Validate environment configuration
 * 3. Initialize Express app
 * 4. Start HTTP server
 * 5. Initialize cron jobs
 * 6. Handle graceful shutdown
 */

import dotenv from 'dotenv';
import { validateEnvironment } from './utils/validateEnvironment.mjs';
import app from './app.mjs';
import logger from './utils/logger.mjs';
import {
  catchUpStaffPayAtStart,
  initializeCronJobs,
  stopCronJobs,
} from './services/cronJobService.mjs';
import prisma from '../packages/database/prismaClient.mjs';
import { shutdownMemoryManagement } from './services/memoryResourceManagementService.mjs';
import { checkAndAlertMultiInstance } from './utils/sseMultiInstanceGuard.mjs';
import { preloadBreedProfiles, assertBreedProfilesLoaded } from './modules/horses/index.mjs';
import { fillRiderPool } from './modules/riders/index.mjs';

// Load environment variables FIRST
dotenv.config();

// Validate environment variables BEFORE starting server
logger.info('🔍 Validating environment configuration...');
validateEnvironment();

// Get port from environment
const PORT = parseInt(process.env.PORT || '3000', 10);
const nodeEnv = process.env.NODE_ENV || 'development';

// Equoria-wpfvl (2026-05-28): preload the per-breed profile cache from
// breeds.breedGeneticProfile BEFORE binding the listener. Hot paths in
// conformationService, gaitService, temperamentService, horseRoutes, and
// horseController call getBreedProfile() synchronously, and the cache is their
// only source (breedProfiles.json is gone, Equoria-fbnw8). Fatal on error AND on
// zero usable profiles (Equoria-cfg6q): a database that was migrated but never
// seeded with breeds would otherwise boot "healthy" while onboarding and the
// Trader answer 422, breeding answers 400 and foaling leaves pregnancies
// pending. Cron + show scheduler init move inside the listen callback
// (unchanged).
try {
  const breedCount = await preloadBreedProfiles(prisma);
  assertBreedProfilesLoaded(breedCount);
  logger.info(`🧬 Preloaded ${breedCount} breed profiles into in-memory cache`);
} catch (err) {
  logger.error(
    '❌ FATAL: breed profile preload failed during startup. ' +
      `Refusing to bind listener so requests never serve from an empty cache. ${err.message}`,
  );
  await prisma.$disconnect();
  process.exit(1);
}

// Start HTTP server
const server = app.listen(PORT, () => {
  logger.info(`🚀 Server running in ${nodeEnv} mode on port ${PORT}`);
  logger.info(`📝 API documentation available at http://localhost:${PORT}/api-docs`);
  logger.info(`🏥 Health check available at http://localhost:${PORT}/health`);

  // Initialize cron jobs in production
  if (nodeEnv === 'production') {
    logger.info('⏰ Initializing cron jobs...');
    initializeCronJobs();
    // A Sunday this server slept through is made up now (Equoria-82zoc). Not awaited, so players
    // are served meanwhile; it handles its own failure.
    catchUpStaffPayAtStart();
  }

  // Every environment, not only production: local play and Playwright run no cron jobs and
  // need riders to hire too (Equoria-cs5sh.5). Not awaited, so players are served meanwhile.
  // The catch keeps a failure from reaching the unhandledRejection handler below, which
  // stops the server; the nightly riderPoolFill job tries again.
  fillRiderPool().catch(error => {
    logger.error(`[server] Could not fill the rider pool at startup: ${error.message}`);
  });

  // Shows settle only in the nightly cron run (owner ruling 2026-10-07), so
  // no show poller is started here.

  // SSE multi-instance trigger monitor (Equoria-o3ync, ADR-011). Fires a loud
  // alert if this deploy runs >1 SSE-serving process (cluster workers or
  // horizontal replicas), at which point the process-local SSE bus is partial
  // and cross-process fan-out must be wired.
  // Runs in all environments so a staging replica bump is caught too.
  checkAndAlertMultiInstance();
});

// Graceful shutdown handler
const shutdown = async signal => {
  logger.info(`\n${signal} received. Starting graceful shutdown...`);

  server.close(async () => {
    logger.info('HTTP server closed');

    try {
      // Stop cron jobs (production only)
      if (nodeEnv === 'production') {
        logger.info('Stopping cron jobs...');
        stopCronJobs();
      }

      // Shutdown memory management
      logger.info('Shutting down memory management...');
      shutdownMemoryManagement();

      // Disconnect Prisma
      logger.info('Disconnecting database...');
      await prisma.$disconnect();

      logger.info('✅ Graceful shutdown complete');
      process.exit(0);
    } catch (error) {
      logger.error('Error during shutdown:', error);
      process.exit(1);
    }
  });

  // Force shutdown after 10 seconds
  setTimeout(() => {
    logger.error('❌ Forced shutdown after timeout');
    process.exit(1);
  }, 10000);
};

// Handle termination signals
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

// Handle uncaught exceptions
process.on('uncaughtException', error => {
  logger.error('Uncaught Exception:', error);
  shutdown('uncaughtException');
});

// Handle unhandled promise rejections
process.on('unhandledRejection', (reason, promise) => {
  logger.error('Unhandled Rejection at:', promise, 'reason:', reason);
  shutdown('unhandledRejection');
});

export default server;
