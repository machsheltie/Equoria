/**
 * CI-only per-test-file memory record (Equoria-8yra7).
 *
 * Backend Tests shard 2 on GitHub (Linux, Node 22) once tripped a 1.5 GB RSS
 * guard that never reproduces on the Windows laptop (Node 24): the same 385-file
 * worker lane peaked at 0.55 GB RSS there and the V8 heap stayed flat, so the
 * extra memory is outside the JS heap or specific to Linux accounting. Local
 * runs cannot name the owner, so a CI run records it: one JSON line per
 * measurement, per Jest process, in test-results/memory-<pid>.jsonl, which
 * test.yml uploads as the artifact backend-memory-shard-N on every run.
 *
 * Each line carries the test file, the phase, process.memoryUsage() (rss,
 * heapUsed, heapTotal, external, arrayBuffers) and, on Linux, VmRSS, VmHWM,
 * RssAnon and RssFile from /proc/self/status, all in bytes. RssAnon growing
 * while heapUsed stays flat is native or malloc memory; RssFile is mapped
 * files and libraries.
 *
 * Only runs when CI is set. A synchronous append, never throws into the test
 * run: if the file cannot be written it logs one warning and stops trying.
 * Read-only observation; it changes no test behaviour and no limit.
 */
import { appendFileSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const defaultDirectory = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
  'test-results',
);

const procStatusKeys = ['VmRSS', 'VmHWM', 'RssAnon', 'RssFile'];

/**
 * Pull VmRSS, VmHWM, RssAnon and RssFile out of /proc/self/status text.
 * The kernel reports kB; the result is in bytes, like process.memoryUsage().
 */
export function parseProcStatus(text) {
  const parsed = {};
  for (const key of procStatusKeys) {
    const match = new RegExp(`^${key}:\\s+(\\d+)\\s*kB\\s*$`, 'm').exec(text);
    if (match) {
      parsed[key] = Number(match[1]) * 1024;
    }
  }
  return parsed;
}

/** The Linux process status figures, or null where /proc is not available. */
export function readProcStatus() {
  if (process.platform !== 'linux') {
    return null;
  }
  try {
    return parseProcStatus(readFileSync('/proc/self/status', 'utf8'));
  } catch {
    return null;
  }
}

/** One record, as an object ready for JSON.stringify. */
export function buildMemoryRecord(testPath, phase, now = new Date()) {
  const { rss, heapUsed, heapTotal, external, arrayBuffers } = process.memoryUsage();
  const record = {
    time: now.toISOString(),
    pid: process.pid,
    phase,
    testPath,
    rss,
    heapUsed,
    heapTotal,
    external,
    arrayBuffers,
  };
  const status = readProcStatus();
  if (status) {
    Object.assign(record, status);
  }
  return record;
}

let warned = false;

/**
 * Append one record for `testPath` when CI is set. Returns true when a line was
 * written; false when not in CI or the write failed. Never throws.
 *
 * @param {string} testPath
 * @param {string} phase - 'setup' (after the per-file collection) or 'teardown'
 * @param {{ env?: object, directory?: string, warn?: (message: string) => void }} [options]
 */
export function recordFileMemory(testPath, phase, options = {}) {
  const { env = process.env, directory = defaultDirectory, warn = console.warn } = options;
  if (!env.CI) {
    return false;
  }
  try {
    mkdirSync(directory, { recursive: true });
    const line = `${JSON.stringify(buildMemoryRecord(testPath, phase))}\n`;
    appendFileSync(join(directory, `memory-${process.pid}.jsonl`), line);
    return true;
  } catch (error) {
    if (!warned) {
      warned = true;
      try {
        warn(
          `ciMemoryRecorder: cannot write ${directory} (${error?.message ?? error}); memory records are off.`,
        );
      } catch {
        // A failing warning must not reach the test run either.
      }
    }
    return false;
  }
}
