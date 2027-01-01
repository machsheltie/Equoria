/**
 * Jest environment that drains Prisma and releases sandbox-created host
 * timers after all suite-owned hooks complete.
 *
 * Timers (Equoria-k09r9, measured 2026-09-14): the sandbox's setTimeout /
 * setInterval / setImmediate are the HOST functions — jest-environment-node
 * exposes Node globals to the sandbox by getter. A timer created from inside a
 * test file holds its callback, the callback holds sandbox-compiled closures,
 * and those hold the file's entire VM context (module registry + app graph)
 * after teardown. `unref()` only detaches a timer from event-loop exit; it does
 * not release that reference. Measured on one app.mjs import: 11 unref'd
 * 15-minute intervals (express-rate-limit MemoryStore, one per limiter) and
 * one 5-second boot-race timeout, which kept every app-importing suite
 * resident (~134MB per file post-teardown on the 5-file probe). That
 * retention is what the serial gate shards around.
 *
 * Once every suite hook and the Prisma drain have finished, a timer that is
 * still pending is orphaned work by definition, so it is cleared here and the
 * context becomes collectable. Fired timeouts are not retained by the
 * tracker: handles are held through WeakRefs, so only timers Node itself still
 * holds (pending) survive to teardown.
 *
 * Known limitation: timers created through `import { setTimeout } from
 * 'node:timers'` or restored raw by fake-timer uninstall bypass the sandbox
 * global and are not tracked. The measured retainers use the globals.
 */
import v8 from 'node:v8';
import { runInNewContext } from 'node:vm';
import { TestEnvironment as NodeEnvironment } from 'jest-environment-node';
import { cleanupPrismaInstances } from '../../../packages/database/prismaTestLifecycle.mjs';
import { guardTestDatabase } from './testDatabaseGuard.mjs';
import { gameWideSuiteLockForFile } from '../../__tests__/helpers/gameWideSuiteLock.mjs';
import { recordFileMemory } from '../../__tests__/helpers/ciMemoryRecorder.mjs';

// Second, independent retainer (Equoria-k09r9, heap-snapshot retainer path
// 2026-09-14): V8's compilation cache keeps each compiled script together with
// its host-defined options, and under --experimental-vm-modules that options
// symbol is the key of Node's vm `moduleRegistries` WeakMap entry, whose value
// holds the file's SourceTextModule and therefore its context. With the cache
// on, every finished file's context stayed alive in sequence even after all
// timers were released (4/4 previous globals alive, heap 783MB after five
// suites); with it off they collect (0/4 alive, 50MB). The cache only helps
// when identical source is compiled again in the same isolate, which Jest
// never benefits from across sandboxes; the measured wall time was unchanged.
// Set here, in the host realm, so every backend Jest process — in-band or
// worker — gets it through the one module they all load.
v8.setFlagsFromString('--no-compilation-cache');

// Collect the finished files before the next one starts (Equoria-yz5t1, measured
// 2026-12-09). Once released, a finished file's context is garbage, but under
// the CI heap flag (--max-old-space-size=4096) V8 defers the major collection
// until the heap is about 1 GB, so a worker's RSS climbs to 1.3-1.5 GB of dead
// file contexts plus its ~400 MB base and swings with the GC phase. Whether a
// file's 1.5 GB RSS guard trips then depends on where the sweep happens to be,
// not on what is alive. Measured on 70 shard-2 files in CI order (worker mode,
// --coverage): live heap after a full collection stayed at 90 MB from the
// third file to the seventieth (no retention) while RSS without one reached
// 1.49 GB; with one at each setup RSS stayed at 0.41-0.46 GB, memcap peak
// 1.75 -> 0.75 GB, wall time +3%. Collecting here keeps RSS a measure of what
// is alive, so a real leak still grows past the guard and fails loudly.
// gc is exposed only long enough to take the host function, so sandboxes
// created later do not gain a `gc` global.
const collectFinishedFiles = (() => {
  if (typeof globalThis.gc === 'function') {
    return globalThis.gc;
  }
  v8.setFlagsFromString('--expose-gc');
  try {
    return runInNewContext('gc');
  } finally {
    v8.setFlagsFromString('--no-expose-gc');
  }
})();

// Breed profiles for every test file (Equoria-ctop1). The game serves breed
// profiles from the DB cache server.mjs preloads at boot; tests get the same
// rows. They are read ONCE per Jest process, here in the host realm, and handed
// to each file's sandbox as a JSON string that backend/tests/setup.mjs parses
// into that file's cache. Two measured reasons it is not a per-file query in
// setup.mjs (Equoria-ctop1, 2026-11-17): (1) a setup file that imports
// packages/database/prismaClient.mjs evaluates it before the test file runs, so
// the four suites that install their own query-logging client on
// globalThis.__prisma before importing it got the default client instead, and
// each one ran out of memory (reproduced with the import alone, no breed
// query); (2) one read per process instead of one per
// file. A string carries no host-realm object into the sandbox, so profiles are
// ordinary sandbox objects and nothing here can keep a finished file alive.
//
// In an in-band run the host already holds the shared client (globalSetup made
// it) and it is reused. In a worker process nothing in the host has one, so the
// client made here is disconnected after the read, leaving the connection
// budget as it was. A failed read rejects every file's setup: a suite without
// its breed data must not run.
//
// backend/tests/setup.mjs reads this key by its literal name (it must not
// import this host-side module into the sandbox).
const breedProfileRowsGlobal = '__equoriaBreedProfileRowsJson';
let breedProfileRowsJson = null;

function readBreedProfileRowsJson() {
  breedProfileRowsJson ??= (async () => {
    const madeHere = globalThis.__prisma === undefined;
    const { default: prisma } = await import('../../../packages/database/prismaClient.mjs');
    try {
      const rows = await prisma.breed.findMany({
        select: { name: true, breedGeneticProfile: true },
      });
      return JSON.stringify(rows);
    } finally {
      if (madeHere) {
        await prisma.$disconnect();
      }
    }
  })();
  return breedProfileRowsJson;
}

/**
 * Give a worker's test files the host's one Prisma client, as an in-band run
 * already does (Equoria-yz5t1, heap-snapshot retainer path 2026-12-09).
 *
 * jest-environment-node forwards only the host globals that existed when it was
 * loaded. In an in-band run globalSetup has made `globalThis.__prisma` by then,
 * so every file shares that host-realm client and runtime. In a worker the host
 * client is first made by readBreedProfileRowsJson, after that point, so each
 * file evaluated its own copy of @prisma/client inside its sandbox. Prisma's
 * library engine hands the native QueryEngine a log callback that the native
 * side holds as a strong global handle; made in the sandbox, that closure kept
 * the file's whole VM context (module graph, app) reachable from a GC root
 * after teardown. Measured on shard 2 files: the previous file's global alive
 * at every next setup, heap +25 MB per file (+35-50 MB under --coverage) until
 * the CI worker passed 1.5 GB RSS. Sharing the host client puts that callback
 * in the host realm, where it holds nothing of a finished file.
 *
 * A file that installs its own client on globalThis.__prisma before importing
 * prismaClient.mjs still can: this is a plain writable property. The sandbox
 * registry still disconnects the client after the file, as in-band.
 */
export function shareHostPrismaClient(sandboxGlobal) {
  if (sandboxGlobal.__prisma !== undefined || !globalThis.__prisma || !globalThis.__prismaRuntime) {
    return false;
  }
  for (const key of ['__prisma', '__prismaRuntime']) {
    Object.defineProperty(sandboxGlobal, key, {
      configurable: true,
      enumerable: false,
      value: globalThis[key],
      writable: true,
    });
  }
  return true;
}

const timerGlobals = [
  ['setTimeout', 'clearTimeout'],
  ['setInterval', 'clearInterval'],
  ['setImmediate', 'clearImmediate'],
];
const pruneThreshold = 4096;

// Equoria-qe0b0, widened by Equoria-yz5t1 (Codex round 1209h): every file shares
// one Prisma client (in-band through the forwarded global, in a worker through
// shareHostPrismaClient), so anything a file leaves replaced on it is inherited
// by every later file. The guard therefore covers every property of the client
// itself ($connect, $disconnect, $transaction, $queryRaw, $executeRaw, the
// *Unsafe variants, $extends, $on/$use where present, internals) and every
// property of every model delegate (prisma.horse.findMany and the rest).

/** Read one property, or report that it cannot be read (it is then not guarded). */
function readProperty(owner, key) {
  try {
    return { ok: true, value: owner[key] };
  } catch {
    return { ok: false };
  }
}

/**
 * Snapshot one object's string-keyed properties. Prisma 6's delegate proxy
 * builds a NEW function on every read of an untouched method
 * (prisma.horse.findMany !== prisma.horse.findMany), so identity cannot be
 * compared until the method is pinned: such a property is assigned the value
 * just read, which is the very function Prisma would hand out for this client.
 * After that, reads are stable, a test's `const real = prisma.horse.findMany`
 * captures the pinned function, and restoring it by assignment is detectably
 * exact. Pins live on the shared client only; transaction and $extends clients
 * build their own delegates and do not inherit them.
 */
function snapshotProperties(owner, label, entries) {
  for (const key of Reflect.ownKeys(owner)) {
    if (typeof key !== 'string') {
      continue;
    }
    const first = readProperty(owner, key);
    if (!first.ok) {
      continue;
    }
    const original = first.value;
    if (typeof original === 'function' && readProperty(owner, key).value !== original) {
      owner[key] = original;
      if (readProperty(owner, key).value !== original) {
        continue; // not pinnable, so not replaceable by a test either
      }
    }
    entries.push({ owner, key, label: `${label}.${key}`, original });
  }
}

function isModelDelegate(value) {
  return value !== null && typeof value === 'object' && typeof value.$name === 'string';
}

/**
 * Record every property of the shared Prisma client and of each model
 * delegate, if a client is already on the sandbox global when the file starts
 * (a client first created by this file dies with its sandbox and cannot leak).
 * A `.bind()` copy, wrapper or spy left behind is a different function.
 */
export function snapshotSharedPrismaClient(sandboxGlobal) {
  const client = sandboxGlobal.__prisma;
  if (!client) {
    return null;
  }
  const entries = [];
  snapshotProperties(client, 'prisma', entries);
  for (const { key, original } of [...entries]) {
    if (isModelDelegate(original)) {
      snapshotProperties(original, `prisma.${key}`, entries);
    }
  }
  return { client, entries };
}

/**
 * Compare against the snapshot, put every original back by assignment (so one
 * leaking file cannot poison the files after it, and a replaced $disconnect
 * cannot stop the cleanup below from closing the engine) and return the
 * labels of the properties that had changed.
 */
export function restoreSharedPrismaClient(snapshot) {
  if (!snapshot) {
    return [];
  }
  const replaced = [];
  // Client properties first: a replaced delegate must be back before its
  // methods are compared (they are compared on the real delegate object).
  for (const { owner, key, label, original } of snapshot.entries) {
    const current = readProperty(owner, key);
    if (!current.ok || current.value !== original) {
      // One entry that cannot be put back must not stop the rest.
      try {
        owner[key] = original;
        replaced.push(label);
      } catch (error) {
        replaced.push(`${label} (could not be restored: ${error?.message ?? error})`);
      }
    }
  }
  return replaced;
}

/**
 * Wrap the sandbox's timer globals so every handle created from inside the
 * sandbox can be released at teardown. Returns the tracker; exported so the
 * sentinel can exercise it against a bare environment.
 */
export function trackSandboxTimers(sandboxGlobal) {
  const pending = new Map(); // WeakRef<handle> -> clear function

  const prune = () => {
    if (pending.size < pruneThreshold) {
      return;
    }
    for (const ref of pending.keys()) {
      if (ref.deref() === undefined) {
        pending.delete(ref);
      }
    }
  };

  for (const [setName, clearName] of timerGlobals) {
    const realSet = sandboxGlobal[setName];
    const realClear = sandboxGlobal[clearName];
    if (typeof realSet !== 'function' || typeof realClear !== 'function') {
      continue;
    }

    const trackedSet = function trackedSet(...args) {
      const handle = realSet.apply(this, args);
      if (handle !== null && typeof handle === 'object') {
        prune();
        pending.set(new WeakRef(handle), realClear);
      }
      return handle;
    };
    // Preserve util.promisify.custom and any other own properties so
    // `util.promisify(setTimeout)` keeps working inside the sandbox.
    for (const [key, descriptor] of Object.entries(Object.getOwnPropertyDescriptors(realSet))) {
      if (!['length', 'name', 'prototype'].includes(key)) {
        Object.defineProperty(trackedSet, key, descriptor);
      }
    }
    for (const symbol of Object.getOwnPropertySymbols(realSet)) {
      Object.defineProperty(trackedSet, symbol, Object.getOwnPropertyDescriptor(realSet, symbol));
    }

    sandboxGlobal[setName] = trackedSet;
  }

  return {
    get trackedCount() {
      return pending.size;
    },
    clearPending() {
      let cleared = 0;
      for (const [ref, clear] of pending) {
        const handle = ref.deref();
        if (handle !== undefined) {
          clear(handle);
          cleared += 1;
        }
      }
      pending.clear();
      return cleared;
    },
  };
}

export default class PrismaCleanupEnvironment extends NodeEnvironment {
  constructor(config, context) {
    super(config, context);
    this._sandboxTimers = trackSandboxTimers(this.global);
    this._testPath = context?.testPath ?? '(unknown test file)';
    this._prismaMethodSnapshot = snapshotSharedPrismaClient(this.global);
    // Equoria-g750f.7: every file holds the game-wide suite lock while it runs,
    // shared unless its docblock says `@gameWideLock exclusive` (or `none`). A
    // bad pragma value throws here, before any connection is opened.
    this._gameWideLock = gameWideSuiteLockForFile(context);
  }

  async setup() {
    // Jest has released the previous file by now (it still holds it during
    // that file's teardown), so this sweep can reclaim it. See the header note.
    collectFinishedFiles();
    // Equoria-8yra7: in CI only, one line per file of what is resident after the
    // sweep above (see ciMemoryRecorder.mjs). Never throws.
    recordFileMemory(this._testPath, 'setup');
    await super.setup();
    // Equoria-8w3ax: every backend config, worker and lane passes here before a
    // test file runs; refuse any database that is not a local test database.
    guardTestDatabase();
    this.global[breedProfileRowsGlobal] = await readBreedProfileRowsJson();
    shareHostPrismaClient(this.global);
    this._prismaMethodSnapshot ??= snapshotSharedPrismaClient(this.global);
    // Last, so nothing above can fail while the lock is held; a failed or
    // timed-out take ends its own session, and teardown runs either way.
    await this._gameWideLock?.take();
    await globalThis.__prisma.$executeRawUnsafe('DELETE FROM "zz_title_probe"');
  }

  async teardown() {
    const failures = [];

    // Equoria-8yra7: the file has finished; what it grew by is this line minus
    // its setup line (CI only, never throws).
    recordFileMemory(this._testPath, 'teardown');

    // Equoria-qe0b0 / Equoria-yz5t1: fail the file that leaves any property of
    // the shared Prisma client or one of its model delegates replaced. Runs
    // before the Prisma drain so a faked $disconnect is real again by then.
    try {
      const replaced = restoreSharedPrismaClient(this._prismaMethodSnapshot);
      this._prismaMethodSnapshot = null;
      if (replaced.length > 0) {
        failures.push(
          new Error(
            `Test file ${this._testPath} left the shared Prisma client changed: ${replaced.join(', ')}. ` +
              'Restore the ORIGINAL function by assignment (const real = prisma.horse.findMany ... ' +
              'prisma.horse.findMany = real), never a .bind() copy or a wrapper. The originals were put back.',
          ),
        );
      }
    } catch (error) {
      failures.push(error);
    }

    const [probe] = await globalThis.__prisma.$queryRawUnsafe(
      'SELECT COUNT(*)::int AS "n" FROM "zz_title_probe"',
    );
    process.stdout.write(`TITLEPROBE ${probe.n} ${this._testPath.split(/[\\/]/).pop()}\n`);
    try {
      await cleanupPrismaInstances(this.global);
    } catch (error) {
      failures.push(error);
      try {
        await cleanupPrismaInstances(this.global);
      } catch (retryError) {
        failures.push(retryError);
      }
    }

    // Release host timers still pending after every suite hook and the Prisma
    // drain have completed (see header). Runs before the base teardown so the
    // context is unreferenced by the time Jest's leak detector inspects it.
    try {
      this._sandboxTimers?.clearPending();
      this._sandboxTimers = null;
    } catch (error) {
      failures.push(error);
    }

    try {
      await super.teardown();
    } catch (error) {
      failures.push(error);
    }

    // Equoria-g750f.7: release the game-wide suite lock after every hook, the
    // Prisma drain and the base teardown, so nothing of this file still runs
    // when the next one is let in. Ending the session releases it, held or
    // still waited for; a failed or timed-out file reaches here all the same.
    try {
      await this._gameWideLock?.release();
    } catch (error) {
      failures.push(error);
    } finally {
      this._gameWideLock = null;
    }

    if (failures.length === 1) {
      throw failures[0];
    }
    if (failures.length > 1) {
      throw new AggregateError(failures, 'Prisma and Jest environment teardown both failed');
    }
  }
}
