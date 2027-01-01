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
 * 6. Handle graceful shutdown: exit 0 after a stop signal, 1 after a crash
 */

import net from 'node:net';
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
import { endAllWatched } from './utils/sessionFamilies.mjs';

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

// Each open connection with the answers still owed on it, in the order they are given. A browser
// or a proxy keeps its connection for the next request, so a stopping server has to close each
// one itself, as soon as nothing is owed there; else it goes on taking requests until the forced
// exit (Equoria-71iqo). Node's closeIdleConnections is not enough: it passes over a connection
// that was never used, and cuts an answer that is written but not yet sent.
const owedAnswers = new Map();
server.on('connection', connection => {
  owedAnswers.set(connection, new Set());
  // With all that is owed there: an answer that waits behind another gets no close event of its
  // own from Node 22.
  connection.once('close', () => owedAnswers.delete(connection));
});
// Before the app's own listener, so that an answer is counted before it can be given.
server.prependListener('request', (request, response) => {
  const connection = request.socket;
  const owed = owedAnswers.get(connection);
  owed.add(response);
  response.once('close', () => {
    owed.delete(response);
    if (isStopping && owed.size === 0) {
      connection.destroySoon();
    }
  });
});

function closeConnectionsOnceAnswered() {
  // A request that still arrives behind an owed answer is not begun, for its own answer could
  // not be given. So what is owed now is all there will be, and the last of it is the last.
  server.removeAllListeners('request');
  for (const [connection, owed] of owedAnswers) {
    const last = [...owed].at(-1);
    if (!last) {
      connection.destroy();
    } else if (!last.headersSent) {
      last.setHeader('Connection', 'close');
    }
  }
}

// A log line of the stop or of a crash. It never throws, for the stop has to finish even when the
// logger cannot write.
function log(level, text) {
  try {
    if (level === 'error') {
      logger.error(text);
    } else {
      logger.info(text);
    }
  } catch {
    try {
      process.stderr.write(`${text}\n`);
    } catch {
      // Nowhere is left to write it.
    }
  }
}

// The app's own exit listener writes a log line too, and one that throws there keeps the process
// running. The second call runs no listeners.
function exit(code) {
  try {
    process.exit(code);
  } catch {
    process.exit(code);
  }
}

// Graceful shutdown handler. It runs once; a crash at any point of it makes the exit an
// error, because the host restarts a server only after one (Equoria-71iqo).
let isStopping = false;
let exitCode = 0;
const shutdown = async (signal, { isCrash = false } = {}) => {
  if (isCrash) {
    exitCode = 1;
  }
  if (isStopping) {
    return;
  }
  isStopping = true;
  // Force shutdown after 10 seconds. Set first, so that a failure below cannot leave the server
  // running.
  setTimeout(() => {
    log('error', '❌ Forced shutdown after timeout');
    exit(1);
  }, 10000);

  log('info', `\n${signal} received. Starting graceful shutdown...`);

  // Stop cron jobs (production only) first, so none starts while open requests finish.
  if (nodeEnv === 'production') {
    log('info', 'Stopping cron jobs...');
    try {
      stopCronJobs();
    } catch (error) {
      logCrash('Error stopping cron jobs:', error);
    }
  }

  // The plain close: the HTTP server's own also cuts an answer that is written but not yet sent.
  net.Server.prototype.close.call(server, async () => {
    log('info', 'HTTP server closed');

    try {
      try {
        // Shutdown memory management
        log('info', 'Shutting down memory management...');
        shutdownMemoryManagement();
      } finally {
        // Disconnect Prisma
        log('info', 'Disconnecting database...');
        await prisma.$disconnect();
      }

      log('info', '✅ Graceful shutdown complete');
      exit(exitCode);
    } catch (error) {
      logCrash('Error during shutdown:', error);
      exit(1);
    }
  });

  // Live-updates connections never finish by themselves, so the close would wait for them
  // until the forced exit. Their browsers reconnect.
  endAllWatched();
  closeConnectionsOnceAnswered();
};

// Handle termination signals
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

const unreadable = '(it could not be put into words)';

const read = (value, key) => {
  try {
    return value[key];
  } catch {
    return undefined;
  }
};

// What was thrown or rejected, as bounded text: an Error's message, code, stack and causes (three
// at most), a primitive's value, and of anything else only its type and message. No other property
// is named, and none goes to the logger as its own, which takes some as settings and drops the
// line (`exception: true`).
function describeCrash(reason, outer = []) {
  if (Object(reason) !== reason) {
    return `${typeof reason}: ${String(reason).slice(0, 500)}`;
  }
  const message = read(reason, 'message');
  const words = typeof message === 'string' ? message : '(no message)';
  if (!(reason instanceof Error)) {
    return `${typeof reason}: ${words.slice(0, 500)}`;
  }

  const stack = read(reason, 'stack');
  const text = stack && typeof stack === 'string' ? stack : `${unreadable} ${words}`;
  // Cut apart, so that a long message leaves room for the frames.
  const [head] = text.split('\n    at ', 1);
  const frames = text.slice(head.length, head.length + 3000);
  const code = read(reason, 'code');
  const isShortCode = ['string', 'number'].includes(typeof code) && String(code).length <= 50;

  const chain = [...outer, reason];
  let causedBy = '';
  try {
    const { cause } = reason;
    if (cause !== undefined && !chain.includes(cause) && chain.length <= 3) {
      causedBy = `\nCaused by: ${describeCrash(cause, chain)}`;
    }
  } catch {
    causedBy = `\nCaused by: ${unreadable}`;
  }
  return `${head.slice(0, 1000)}${isShortCode ? ` (code ${code})` : ''}${frames}${causedBy}`;
}

// Never throws, for the orderly stop has to start whatever was thrown.
function logCrash(label, reason) {
  let text;
  try {
    text = describeCrash(reason);
  } catch {
    text = unreadable;
  }
  log('error', `${label} ${text}`);
}

// The only crash handlers (Equoria-tl359). A crash before this point is Node's to report, and
// ends the process.
process.on('uncaughtException', error => {
  logCrash('Uncaught Exception:', error);
  shutdown('uncaughtException', { isCrash: true });
});

process.on('unhandledRejection', reason => {
  logCrash('Unhandled Rejection at:', reason);
  shutdown('unhandledRejection', { isCrash: true });
});

export default server;
