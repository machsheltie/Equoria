/**
 * Equoria-e31ko.1 (slice 3): the avatar asset ledger (design A-15a) and the whole-catalog
 * weight gate (A-17c) fire on planted violations. Real files in temporary folders and real
 * temporary git repositories; no mocks.
 */

import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { checkAvatarAssets } from '../../../../scripts/doctrine-checks/check-avatar-assets.mjs';
import {
  appendMissingEntries,
  assetFamilyRelPath,
  checkLedger,
  ledgerRelPath,
  ledgerText,
  listPublishedFiles,
  readLedgerBase,
  resolveBaseRef,
} from '../../../../scripts/lib/avatarAssetLedger.mjs';
import { avatarWeightLimits, checkAvatarWeights } from '../../../../scripts/lib/avatarWeightGate.mjs';
import {
  avatarAssetManifest,
  avatarMeasurements,
  avatarTierFormats,
  avatarTierSizes,
} from '../rules/avatarAssetManifest.mjs';
import { avatarTestCatalog } from './fixtures/avatarTestCatalog.mjs';

const KB = 1024;
const MiB = 1024 * 1024;
const formats = avatarTierFormats;
const sizes = avatarTierSizes;
const catalog = avatarTestCatalog;
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const roomy = {
  measuredListLayers: 99,
  measuredSwitchFigure: { tbasef: { mid: 1e12, full: 1e12 }, tbasem: { mid: 1e12, full: 1e12 } },
};

let root;
let assetRoot;

function png(bytes, width, height) {
  const buffer = Buffer.alloc(Math.max(bytes, 40));
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buffer, 0);
  buffer.writeUInt32BE(13, 8);
  buffer.write('IHDR', 12, 'ascii');
  buffer.writeUInt32BE(width, 16);
  buffer.writeUInt32BE(height, 20);
  buffer[24] = 8;
  buffer[25] = 6;
  return buffer;
}

const manifest = () => avatarAssetManifest(catalog, formats);
const filePath = (row, tier) => path.join(assetRoot, tier, `${row.fileId}.${formats[tier]}`);

/** Writes every released row's files; `bytesFor(row, tier)` sets each size. */
function writeAll(bytesFor = () => KB) {
  for (const row of manifest()) {
    for (const tier of row.tiers) {
      fs.mkdirSync(path.join(assetRoot, tier), { recursive: true });
      fs.writeFileSync(filePath(row, tier), png(bytesFor(row, tier), sizes[tier].width, sizes[tier].height));
    }
  }
}

// The decoded-memory limits are exercised on their own below; everything else runs without them.
const looseDecoded = Object.freeze({
  ...avatarWeightLimits,
  midFigureDecodedBytes: Infinity,
  fullFigureDecodedBytes: Infinity,
  midPairDecodedBytes: Infinity,
  fullPairDecodedBytes: Infinity,
});

const weights = (overrides = {}) =>
  checkAvatarWeights({
    catalog,
    manifest: overrides.manifest ?? manifest(),
    formats,
    sizes,
    assetRoot,
    measurements: overrides.measurements ?? roomy,
    limits: overrides.limits ?? looseDecoded,
  });

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'equoria-ledger-'));
  assetRoot = path.join(root, 'assets');
  fs.mkdirSync(assetRoot, { recursive: true });
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

describe('weight gate (A-17c)', () => {
  it('passes small files with the measurements recorded, and passes when nothing is released', () => {
    writeAll();
    expect(weights()).toEqual([]);
    const none = manifest().map(row => ({ ...row, released: false }));
    expect(weights({ manifest: none, measurements: avatarMeasurements })).toEqual([]);
  });

  it('(a) fails a list tier padded past 2.5 MB, also when split across two bases', () => {
    writeAll((row, tier) => (tier === 'portrait' ? 400 * KB : KB));
    expect(weights().some(v => v.startsWith('weight (a)'))).toBe(true);

    const perBase = manifest().filter(row => row.layer.base === 'tbasef' && row.tiers.includes('portrait')).length;
    const pad = Math.floor((2.5 * MiB) / perBase) - 1;
    writeAll((row, tier) => (tier === 'portrait' ? pad : KB));
    const split = weights();
    expect(split.some(v => v.startsWith('weight (a)'))).toBe(true);
    // Neither base alone exceeds the bound.
    for (const only of ['tbasef', 'tbasem']) {
      const rows = manifest().filter(row => row.layer.base === only);
      expect(weights({ manifest: rows, measurements: roomy }).some(v => v.startsWith('weight (a)'))).toBe(false);
    }
  });

  it('(b) fails more layers than measured, and an unrecorded measurement', () => {
    writeAll();
    expect(weights({ measurements: { ...roomy, measuredListLayers: 1 } }).some(v => v.startsWith('weight (b)'))).toBe(
      true,
    );
    expect(weights({ measurements: { ...roomy, measuredListLayers: null } }).some(v => /not recorded/.test(v))).toBe(
      true,
    );
  });

  it('(c) fails one option over its per-tier weight', () => {
    writeAll((row, tier) =>
      tier === 'portrait' && row.layer.kind === 'eyes' && row.layer.base === 'tbasef' ? 60 * KB : KB,
    );
    expect(weights().filter(v => v.startsWith('weight (c)')).length).toBe(1);
    writeAll((row, tier) => (tier === 'mid' && row.layer.kind === 'brows' ? 301 * KB : KB));
    expect(weights().some(v => v.startsWith('weight (c)') && /mid/.test(v))).toBe(true);
    writeAll((row, tier) => (tier === 'full' && row.layer.kind === 'brows' ? 2 * MiB : KB));
    expect(weights().some(v => v.startsWith('weight (c)') && /full/.test(v))).toBe(true);
  });

  it('(d) fails the heaviest figure over its transfer and decoded budgets', () => {
    writeAll((row, tier) => (tier === 'mid' && row.layer.kind === 'body' ? 950 * KB : KB));
    expect(weights().some(v => v.startsWith('weight (d)') && /transfers/.test(v))).toBe(true);
    writeAll();
    const small = { ...looseDecoded, midFigureDecodedBytes: 1 * MiB };
    expect(weights({ limits: small }).some(v => v.startsWith('weight (d)') && /decodes/.test(v))).toBe(true);
  });

  it('(e) fails both bases held at once over the pair budget', () => {
    writeAll();
    const small = { ...looseDecoded, midPairDecodedBytes: 2 * MiB };
    expect(weights({ limits: small }).some(v => v.startsWith('weight (e)'))).toBe(true);
  });

  it('(f) fails a figure above the recorded switch measurement and a missing record', () => {
    writeAll();
    const low = {
      measuredListLayers: 99,
      measuredSwitchFigure: { tbasef: { mid: 1, full: 1 }, tbasem: { mid: 1, full: 1 } },
    };
    expect(weights({ measurements: low }).some(v => v.startsWith('weight (f)') && /re-record/.test(v))).toBe(true);
    expect(
      weights({ measurements: { ...roomy, measuredSwitchFigure: null } }).some(v =>
        /measuredSwitchFigure is not recorded/.test(v),
      ),
    ).toBe(true);
  });

  it('R0 fails a released layer that belongs to no group', () => {
    writeAll();
    const rows = manifest();
    rows[0] = { ...rows[0], layer: { ...rows[0].layer, kind: 'mystery' } };
    expect(weights({ manifest: rows }).some(v => v.startsWith('weight R0'))).toBe(true);
  });

  it('a tinted layer counts twice unless the manifest records a shared decode', () => {
    writeAll();
    const tiny = { ...looseDecoded, midFigureDecodedBytes: 1 };
    const decoded = rows =>
      Number(/decodes to (\d+) bytes at mid/.exec(weights({ manifest: rows, limits: tiny }).join('\n'))[1]);
    const shared = manifest().map(row => ({ ...row, sharedMaskDecode: true }));
    expect(decoded(shared)).toBeLessThan(decoded(manifest()));
  });

  it('checkAvatarAssets fails a ready catalog whose measurements are not recorded', () => {
    writeAll();
    const run = (measurements, which = catalog) =>
      checkAvatarAssets({
        catalog: which,
        manifest: manifest(),
        formats,
        sizes,
        assetRoot,
        weights: { measurements, limits: looseDecoded },
      });
    expect(run(avatarMeasurements).some(v => /measurements .* are not recorded/.test(v))).toBe(true);
    expect(run(avatarMeasurements, { ...catalog, ready: false })).toEqual(
      weights({ measurements: avatarMeasurements }),
    );
    expect(run(roomy, { ...catalog, ready: false })).toEqual([]);
  });
});

describe('ledger content rules (A-15a)', () => {
  const bytesA = Buffer.from('aaaa');
  const put = (name, bytes) => {
    fs.mkdirSync(path.join(assetRoot, 'portrait'), { recursive: true });
    fs.writeFileSync(path.join(assetRoot, 'portrait', name), bytes);
  };
  const entry = bytes => ({ tier: 'portrait', sha256: sha(bytes) });
  const check = (files, base = { state: 'bootstrap' }, text) =>
    checkLedger({ text: text ?? ledgerText(files), published: listPublishedFiles(assetRoot), base });

  it('passes a ledger that matches, and accepts a new id with a correct entry', () => {
    put('l1.png', bytesA);
    const files = { 'portrait/l1.png': entry(bytesA) };
    expect(check(files)).toEqual([]);
    put('l2.png', Buffer.from('bbbb'));
    expect(check(files).some(v => /l2\.png has no ledger entry/.test(v))).toBe(true);
    expect(check(appendMissingEntries(files, listPublishedFiles(assetRoot)), { state: 'ledger', files })).toEqual([]);
  });

  it('fails a changed byte, an edited hash, a deleted entry and a deleted file', () => {
    put('l1.png', bytesA);
    const files = { 'portrait/l1.png': entry(bytesA) };
    put('l1.png', Buffer.from('aaab'));
    expect(check(files).some(v => /bytes do not match/.test(v))).toBe(true);
    put('l1.png', bytesA);
    expect(
      check({ 'portrait/l1.png': { tier: 'portrait', sha256: sha('x') } }).some(v => /bytes do not match/.test(v)),
    ).toBe(true);
    expect(check({}).some(v => /has no ledger entry/.test(v))).toBe(true);
    fs.rmSync(path.join(assetRoot, 'portrait', 'l1.png'));
    expect(check(files).some(v => /file is missing/.test(v))).toBe(true);
  });

  it('fails a byte change made together with its ledger edit, against the base ledger', () => {
    put('l1.png', Buffer.from('aaab'));
    const base = { state: 'ledger', files: { 'portrait/l1.png': entry(bytesA) } };
    const now = { 'portrait/l1.png': entry(Buffer.from('aaab')) };
    expect(check(now, base).some(v => /base entry portrait\/l1\.png changed/.test(v))).toBe(true);
    expect(check({}, base).some(v => /base entry portrait\/l1\.png disappeared/.test(v))).toBe(true);
  });

  it('fails a missing, unparseable or malformed ledger, and a failed base', () => {
    expect(checkLedger({ text: null, published: new Map(), base: { state: 'bootstrap' } }).length).toBe(1);
    expect(check({}, { state: 'bootstrap' }, '{not json').some(v => /does not parse/.test(v))).toBe(true);
    expect(check({}, { state: 'bootstrap' }, '{"version":2,"files":{}}').some(v => /version 1/.test(v))).toBe(true);
    expect(check({}, { state: 'fail', why: 'cannot read base' }).some(v => /cannot read base/.test(v))).toBe(true);
  });

  it('resolves the base from the environment, ignoring an all-zero previous head', () => {
    expect(resolveBaseRef({ repoRoot: root, env: { AVATAR_LEDGER_BASE: 'abc123' } })).toBe('abc123');
    expect(
      resolveBaseRef({ repoRoot: root, env: { AVATAR_LEDGER_BASE: '0000000000000000000000000000000000000000' } }),
    ).toBeNull();
  });
});

describe('ledger bootstrap against real temporary git repositories', () => {
  const run = (cwd, ...args) => {
    const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')));
    const res = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args], {
      cwd,
      env,
      encoding: 'utf8',
    });
    expect(res.status).toBe(0);
    return res.stdout.trim();
  };
  const commit = (repo, files, message, remove = []) => {
    for (const [rel, content] of Object.entries(files)) {
      fs.mkdirSync(path.dirname(path.join(repo, rel)), { recursive: true });
      fs.writeFileSync(path.join(repo, rel), content);
    }
    for (const rel of remove) {
      fs.rmSync(path.join(repo, rel));
    }
    run(repo, 'add', '-A');
    run(repo, 'commit', '-q', '-m', message);
    return run(repo, 'rev-parse', 'HEAD');
  };
  const asset = `${assetFamilyRelPath}portrait/l1.png`;
  let repo;

  beforeEach(() => {
    repo = path.join(root, 'repo');
    fs.mkdirSync(repo);
    run(repo, 'init', '-q');
  });

  it('allows the first landing: no ledger and no asset, ever', () => {
    const base = commit(repo, { 'README.md': 'x' }, 'base');
    expect(readLedgerBase({ repoRoot: repo, baseRef: base })).toEqual({ state: 'bootstrap' });
  });

  it('refuses a base with asset files but no ledger', () => {
    const base = commit(repo, { [asset]: 'png' }, 'assets without a ledger');
    expect(readLedgerBase({ repoRoot: repo, baseRef: base })).toMatchObject({
      state: 'fail',
      why: expect.stringMatching(/no ledger/),
    });
  });

  it('follows the normal rules for a base that has a ledger, with or without assets', () => {
    const base = commit(
      repo,
      { [ledgerRelPath]: ledgerText({ 'portrait/l1.png': { tier: 'portrait', sha256: sha('png') } }) },
      'ledger only',
    );
    const result = readLedgerBase({ repoRoot: repo, baseRef: base });
    expect(result.state).toBe('ledger');
    expect(Object.keys(result.files)).toEqual(['portrait/l1.png']);
  });

  it('refuses a base where the ledger and assets were deleted after an earlier commit held them', () => {
    commit(repo, { [ledgerRelPath]: ledgerText({}), [asset]: 'png' }, 'both');
    const base = commit(repo, {}, 'delete both', [ledgerRelPath, asset]);
    expect(readLedgerBase({ repoRoot: repo, baseRef: base })).toMatchObject({
      state: 'fail',
      why: expect.stringMatching(/does not reopen/),
    });
  });

  it('bootstrap: a branch commit that published other bytes than the final ones fails (Codex round-1211b M3)', () => {
    const base = commit(repo, { 'README.md': 'x' }, 'base');
    const key = 'portrait/l1.png';
    commit(
      repo,
      { [ledgerRelPath]: ledgerText({ [key]: { tier: 'portrait', sha256: sha('A') } }), [asset]: 'A' },
      'publish A',
    );
    commit(
      repo,
      { [ledgerRelPath]: ledgerText({ [key]: { tier: 'portrait', sha256: sha('B') } }), [asset]: 'B' },
      'swap to B',
    );
    const result = readLedgerBase({ repoRoot: repo, baseRef: base });
    expect(result.state).toBe('bootstrap');
    const published = new Map([[key, { tier: 'portrait', sha256: sha('B') }]]);
    const violations = checkLedger({
      text: ledgerText({ [key]: { tier: 'portrait', sha256: sha('B') } }),
      published,
      base: result,
    });
    expect(violations.some(v => /held different content in an earlier commit/.test(v))).toBe(true);
  });

  it('bootstrap: a branch whose commits all agree with the final content passes', () => {
    const base = commit(repo, { 'README.md': 'x' }, 'base');
    const key = 'portrait/l1.png';
    const files = { [key]: { tier: 'portrait', sha256: sha('A') } };
    commit(repo, { [asset]: 'A' }, 'assets first');
    commit(repo, { [ledgerRelPath]: ledgerText(files) }, 'then the ledger');
    const result = readLedgerBase({ repoRoot: repo, baseRef: base });
    const violations = checkLedger({
      text: ledgerText(files),
      published: new Map([[key, files[key]]]),
      base: result,
    });
    expect(violations).toEqual([]);
  });

  it('bootstrap: a side-branch commit hidden by a merge that keeps the other side still counts', () => {
    const base = commit(repo, { 'README.md': 'x' }, 'base');
    const key = 'portrait/l1.png';
    const mainBranch = run(repo, 'rev-parse', '--abbrev-ref', 'HEAD');
    run(repo, 'checkout', '-q', '-b', 'side');
    commit(
      repo,
      { [ledgerRelPath]: ledgerText({ [key]: { tier: 'portrait', sha256: sha('B') } }), [asset]: 'B' },
      'side publishes B',
    );
    run(repo, 'checkout', '-q', mainBranch);
    commit(
      repo,
      { [ledgerRelPath]: ledgerText({ [key]: { tier: 'portrait', sha256: sha('A') } }), [asset]: 'A' },
      'main publishes A',
    );
    // The merge keeps main's tree, so plain path-limited history drops the side commit.
    run(repo, 'merge', '-q', '-s', 'ours', 'side', '-m', 'merge keeping A');
    const result = readLedgerBase({ repoRoot: repo, baseRef: base });
    expect(result.state).toBe('bootstrap');
    const violations = checkLedger({
      text: ledgerText({ [key]: { tier: 'portrait', sha256: sha('A') } }),
      published: new Map([[key, { tier: 'portrait', sha256: sha('A') }]]),
      base: result,
    });
    expect(violations.some(v => /held different content in an earlier commit/.test(v))).toBe(true);
  });

  it('bootstrap: fails closed when the branch history cannot be listed', () => {
    const base = commit(repo, { 'README.md': 'x' }, 'base');
    expect(readLedgerBase({ repoRoot: repo, baseRef: base, headRef: 'noSuchBranch' })).toMatchObject({
      state: 'fail',
      why: expect.stringMatching(/cannot be listed/),
    });
  });

  it('fails closed in a shallow clone, and for a base it cannot read', () => {
    commit(repo, { 'README.md': 'x' }, 'one');
    const base = commit(repo, { 'README.md': 'y' }, 'two');
    const shallow = path.join(root, 'shallow');
    run(root, 'clone', '-q', '--depth', '1', pathToFileURL(repo).href, shallow);
    expect(readLedgerBase({ repoRoot: shallow, baseRef: 'HEAD' })).toMatchObject({
      state: 'fail',
      why: expect.stringMatching(/shallow/),
    });
    expect(readLedgerBase({ repoRoot: repo, baseRef: 'deadbeef' })).toMatchObject({ state: 'fail' });
    expect(readLedgerBase({ repoRoot: repo, baseRef: null })).toMatchObject({ state: 'fail' });
    expect(base).toMatch(/^[0-9a-f]{40}$/);
  });
});
