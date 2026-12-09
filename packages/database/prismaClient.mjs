import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { registerPrismaForCleanup } from './prismaTestLifecycle.mjs';

// Resolve __dirname in ESM
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load environment variables from the backend directory
const backendDir = path.resolve(__dirname, '../../backend');
dotenv.config({
  path:
    process.env.NODE_ENV === 'test'
      ? path.join(backendDir, '.env.test')
      : path.join(backendDir, '.env'),
});

// Dynamically import Prisma client. Prisma (the namespace: Prisma.sql/join/raw)
// is re-exported below so backend modules can build parameterized raw queries
// through this wrapper — @prisma/client itself is not resolvable from
// backend/node_modules (it lives in packages/database). (Equoria-lnblu)
//
// Equoria-27xvj: take `PrismaClient` and `Prisma` from the SAME runtime copy as the
// client cached on `globalThis.__prisma`. Under a single-process Jest run the
// host process's globalSetup caches a client on the host global, and
// jest-environment-node forwards that handle into each test sandbox, where this module
// is evaluated a second time. Reusing the forwarded client while importing a second,
// sandbox-side copy of @prisma/client left `Prisma.DbNull` / `Prisma.JsonNull` minted by
// one runtime and checked by another; Prisma tells them from plain objects by class
// identity, so they were written as `{}`. The pair is cached next to the client so every
// evaluation exports the namespace that belongs to the client it exports. Never cached in
// production, where there is one evaluation.
const cachedRuntime =
  process.env.NODE_ENV === 'production' ? undefined : globalThis.__prismaRuntime;
const { PrismaClient, Prisma } = cachedRuntime ?? (await import('@prisma/client'));

// Re-exported so tests that need a SECOND client (multi-replica simulations
// like cronDistributedLock) construct it from THIS module's copy of
// @prisma/client. Loading the generated client a second time by absolute
// path creates two JS client copies sharing one native query engine, whose
// transaction bookkeeping can mismatch — interactive transactions then
// silently degrade to autocommit-per-statement (proven via txid_current()
// divergence, Equoria-fefh2.44). One copy per process, always.
export { PrismaClient };

let prisma;

const { buildDatabaseUrl } = await import('./dbPoolConfig.mjs');
const { canonicalizeHorseSex } = await import('./horseSexCanonical.mjs');

// Canonicalize `horse.sex` on every write path. Without this, controllers,
// seeds, scripts, and tests have drifted between Title Case and lowercase
// (Equoria-duz2). The interceptor is the single chokepoint — every Prisma
// write reaches the DB through here.
function canonicalizeHorseSexInData(data) {
  if (
    data &&
    typeof data === 'object' &&
    'sex' in data &&
    data.sex !== null &&
    data.sex !== undefined
  ) {
    data.sex = canonicalizeHorseSex(data.sex);
  }
}

function applyHorseSexExtension(client) {
  return client.$extends({
    name: 'horseSexCanonical',
    query: {
      horse: {
        async create({ args, query }) {
          canonicalizeHorseSexInData(args.data);
          return query(args);
        },
        async update({ args, query }) {
          canonicalizeHorseSexInData(args.data);
          return query(args);
        },
        async updateMany({ args, query }) {
          canonicalizeHorseSexInData(args.data);
          return query(args);
        },
        async upsert({ args, query }) {
          canonicalizeHorseSexInData(args.create);
          canonicalizeHorseSexInData(args.update);
          return query(args);
        },
        async createMany({ args, query }) {
          if (Array.isArray(args.data)) {
            for (const row of args.data) {
              canonicalizeHorseSexInData(row);
            }
          } else {
            canonicalizeHorseSexInData(args.data);
          }
          return query(args);
        },
      },
    },
  });
}

// Columns the shared client never reads out. Prisma omits them from every SELECT and RETURNING
// list, nested includes and transactions included, which no per-query `select` can do for a
// create, update or relation include that returns the whole row. Exported so a test client can
// be built with the very same list.
//
// Equoria-bi5p9: the retired single `Horse.trait` column. Nothing writes it and no screen shows
// it; older rows hold raw stored ids ('brave') that a player must never see (owner rulings
// 2026-10-19, 2026-10-23). Many routes send whole horse rows (GET /horses/:id spreads the
// ownership middleware's row), so the omit sits here, once, instead of in each of them.
//
// Equoria-2yb2b.3 (owner ruling 2026-12-03 #3): the retired Rider.weeklyRate, Rider.experience,
// Trainer.sessionRate and Trainer.experience. The price of a rider's week and a trainer's
// session is staffLevelFee(starLevel); NPC staff earn no XP. Prisma lists EVERY scalar column
// in the RETURNING of a create or update and in a find without `select`, so a phase-1 server
// still running when the columns are dropped (Equoria-f96c0) would fail with "column does not
// exist" on a hire it never meant to read them in. (The groom keeps its own experience and
// sessionRate columns.) There is no raw SQL on riders or trainers in production code, so
// reads, returns, updates and relation includes are all covered here. Not covered: the column
// list of an INSERT, where the query engine writes each field's schema `@default` itself; only
// removing the field from schema.prisma stops that (see Equoria-2yb2b.3 report-2).
//
// Each column stays until a schema bead drops it; that migration must delete its entries here
// in the same change. The names go through omittedColumns so the source scan in
// staffRetiredColumnsUnread.test.mjs, which hunts for a select asking for these columns, does
// not mistake the opposite instruction for one.
const omittedColumns = (...names) => Object.fromEntries(names.map((name) => [name, true]));
export const sharedClientOmit = {
  horse: { trait: true },
  rider: omittedColumns('weeklyRate', 'experience'),
  trainer: omittedColumns('sessionRate', 'experience'),
};

// Connection pool configuration for Prisma
const connectionConfig = {
  datasources: {
    db: {
      url: buildDatabaseUrl(process.env.DATABASE_URL, process.env),
    },
  },
  omit: sharedClientOmit,
  // Additional test-specific configuration
  ...(process.env.NODE_ENV === 'test' && {
    log: [], // No logging in tests
    errorFormat: 'minimal',
  }),
};

if (process.env.NODE_ENV === 'production') {
  prisma = applyHorseSexExtension(new PrismaClient(connectionConfig));
} else {
  if (!globalThis.__prisma) {
    globalThis.__prisma = applyHorseSexExtension(new PrismaClient(connectionConfig));
    globalThis.__prismaRuntime = { PrismaClient, Prisma };
  }
  prisma = globalThis.__prisma;
}

// Register for per-test-file cleanup when running under Jest.
//
// Equoria-fefh2.15 (measured root cause of the parallel fetchCsrf timeout
// wave): clients are registered on the current Jest VM global (globalThis is
// sandboxed per test FILE) and drained by the custom PrismaCleanupEnvironment
// in its teardown() — which runs AFTER every suite-owned afterAll hook. The
// earlier fix drained in tests/setup.mjs's afterAll, but suite-owned afterAll
// hooks could reconnect Prisma after that drain, leaving one idle session per
// file until worker exit. Measured pre-fix: 99-100/100 Postgres connections
// (97+ idle) at just --maxWorkers=2, after which every new suite's first DB
// touch hangs and the beforeAll(fetchCsrf) wave times out. JEST_WORKER_ID is
// set even under --runInBand; outside Jest the registration is skipped and
// process exit cleans up.
if (process.env.JEST_WORKER_ID !== undefined) {
  registerPrismaForCleanup(prisma);
}

export default prisma;
// Re-export the Prisma namespace (Prisma.sql / Prisma.join / Prisma.raw) for
// backend modules building parameterized raw queries — Equoria-lnblu.
export { Prisma };
