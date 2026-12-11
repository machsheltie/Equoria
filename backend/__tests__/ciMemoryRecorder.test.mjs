/**
 * The CI per-file memory record (Equoria-8yra7): a well-formed JSON line per
 * measurement when CI is set, nothing when it is not, and never a throw into
 * the test run. Real file system, in a temp directory this file removes.
 */
import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseProcStatus, recordFileMemory } from './helpers/ciMemoryRecorder.mjs';

let directory;

beforeAll(() => {
  directory = mkdtempSync(join(tmpdir(), 'equoria-8yra7-'));
});

afterAll(() => {
  rmSync(directory, { recursive: true, force: true });
});

const memoryFile = () => join(directory, `memory-${process.pid}.jsonl`);

describe('ciMemoryRecorder', () => {
  it('writes nothing when CI is not set', () => {
    const wrote = recordFileMemory('backend/x.test.mjs', 'setup', { env: {}, directory });
    expect(wrote).toBe(false);
    expect(readdirSync(directory)).toEqual([]);
  });

  it('appends one well-formed line per call when CI is set', () => {
    expect(recordFileMemory('backend/a.test.mjs', 'setup', { env: { CI: 'true' }, directory })).toBe(true);
    expect(recordFileMemory('backend/a.test.mjs', 'teardown', { env: { CI: 'true' }, directory })).toBe(true);

    const lines = readFileSync(memoryFile(), 'utf8').split('\n');
    expect(lines.at(-1)).toBe('');
    const records = lines.slice(0, -1).map(line => JSON.parse(line));
    expect(records).toHaveLength(2);
    expect(records.map(record => record.phase)).toEqual(['setup', 'teardown']);

    const [first] = records;
    expect(first.testPath).toBe('backend/a.test.mjs');
    expect(first.pid).toBe(process.pid);
    expect(Number.isNaN(Date.parse(first.time))).toBe(false);
    for (const key of ['rss', 'heapUsed', 'heapTotal', 'external', 'arrayBuffers']) {
      expect(Number.isInteger(first[key])).toBe(true);
      expect(first[key]).toBeGreaterThanOrEqual(0);
    }
  });

  it('adds the Linux resident-set split on Linux and omits it elsewhere', () => {
    recordFileMemory('backend/b.test.mjs', 'setup', { env: { CI: '1' }, directory });
    const last = JSON.parse(readFileSync(memoryFile(), 'utf8').trim().split('\n').at(-1));
    if (process.platform === 'linux') {
      for (const key of ['VmRSS', 'VmHWM', 'RssAnon', 'RssFile']) {
        expect(last[key]).toBeGreaterThan(0);
      }
    } else {
      for (const key of ['VmRSS', 'VmHWM', 'RssAnon', 'RssFile']) {
        expect(last).not.toHaveProperty(key);
      }
    }
  });

  it('parses /proc/self/status figures from kB to bytes', () => {
    const text = [
      'Name:\tnode',
      'VmHWM:\t  2048 kB',
      'VmRSS:\t  1024 kB',
      'RssAnon:\t   512 kB',
      'RssFile:\t   256 kB',
      'RssShmem:\t     0 kB',
    ].join('\n');
    expect(parseProcStatus(text)).toEqual({
      VmHWM: 2048 * 1024,
      VmRSS: 1024 * 1024,
      RssAnon: 512 * 1024,
      RssFile: 256 * 1024,
    });
    expect(parseProcStatus('Name:\tnode\n')).toEqual({});
  });

  it('never throws when the directory cannot be written, and warns once', () => {
    const blocker = join(directory, 'not-a-directory');
    writeFileSync(blocker, 'a file where the directory should be');
    const warnings = [];
    const options = { env: { CI: 'true' }, directory: join(blocker, 'test-results'), warn: m => warnings.push(m) };

    expect(recordFileMemory('backend/c.test.mjs', 'setup', options)).toBe(false);
    expect(recordFileMemory('backend/c.test.mjs', 'teardown', options)).toBe(false);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain('memory records are off');
    expect(existsSync(join(blocker, 'test-results'))).toBe(false);
  });
});
