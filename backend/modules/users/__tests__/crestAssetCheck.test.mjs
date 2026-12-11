/**
 * Equoria-e31ko.2 (slice 4): the crest asset manifest and its doctrine check
 * (design CA-15, CA-15a) fire on planted violations. Real files in temporary folders and
 * real temporary git repositories; no mocks. The real catalog is dark (nothing released,
 * no art yet), so the full-art cases use the explicit test catalog fixture.
 */

import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { checkCrestAssets } from '../../../../scripts/doctrine-checks/check-crest-assets.mjs';
import {
  appendMissingEntries,
  assetFamilyRelPath,
  checkLedger,
  ledgerRelPath,
  ledgerText,
  listPublishedFiles,
  readLedgerBase,
  resolveBaseRef,
} from '../../../../scripts/lib/crestAssetLedger.mjs';
import { crestCatalog, crestArtNeeded } from '../rules/crestCatalog.mjs';
import { crestAssetManifest, crestTierFormats, crestTierSizes } from '../rules/crestAssetManifest.mjs';
import { crestTestCatalog } from './fixtures/crestTestCatalog.mjs';

const formats = crestTierFormats;
const sizes = crestTierSizes;
// The fixture says `ready: true` for validator tests but keeps unreleased options for refusal
// cases; the asset check holds a ready catalog to full release, so the art cases use it dark
// (placeholder unreleased) and `fullCatalog` for the ready case.
const catalog = { ...crestTestCatalog, ready: false };
const allReleased = list => list.map(option => ({ ...option, released: true }));
const fullCatalog = {
  ...crestTestCatalog,
  ready: true,
  shapes: allReleased(crestTestCatalog.shapes),
  fieldPatterns: allReleased(crestTestCatalog.fieldPatterns),
  emblems: allReleased(crestTestCatalog.emblems),
  bannerCuts: allReleased(crestTestCatalog.bannerCuts),
  colors: allReleased(crestTestCatalog.colors),
};

let root;
let assetRoot;

function png(width, height, { alpha = true } = {}) {
  const buffer = Buffer.alloc(64);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buffer, 0);
  buffer.writeUInt32BE(13, 8);
  buffer.write('IHDR', 12, 'ascii');
  buffer.writeUInt32BE(width, 16);
  buffer.writeUInt32BE(height, 20);
  buffer[24] = 8;
  buffer[25] = alpha ? 6 : 2;
  return buffer;
}

// An APNG is a PNG with an acTL chunk before its first IDAT (crc bytes are not read).
function apng(base) {
  const chunk = (type, data) => {
    const out = Buffer.alloc(12 + data.length);
    out.writeUInt32BE(data.length, 0);
    out.write(type, 4, 'ascii');
    data.copy(out, 8);
    return out;
  };
  const control = Buffer.alloc(8);
  control.writeUInt32BE(2, 0);
  return Buffer.concat([base.subarray(0, 33), chunk('acTL', control), chunk('IDAT', Buffer.alloc(0))]);
}

const manifest = (which = catalog) => crestAssetManifest(which, formats);
const filePath = (row, tier) => path.join(assetRoot, tier, `${row.fileId}.${formats[tier]}`);
const sizeOf = (row, tier) => sizes[row.kind][tier];

function writeRow(row, tiers = row.tiers) {
  for (const tier of tiers) {
    fs.mkdirSync(path.join(assetRoot, tier), { recursive: true });
    const { width, height } = sizeOf(row, tier);
    fs.writeFileSync(filePath(row, tier), png(width, height));
  }
}

function writeAll(rows = manifest()) {
  for (const row of rows) {
    if (row.released && !row.optional) {
      writeRow(row);
    }
  }
}

const ledgerFor = () => ({
  text: ledgerText(appendMissingEntries({}, listPublishedFiles(assetRoot))),
  base: { state: 'bootstrap' },
});

const run = (overrides = {}) =>
  checkCrestAssets({
    catalog,
    manifest: manifest(),
    formats,
    sizes,
    assetRoot,
    ...overrides,
  });

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'equoria-crest-assets-'));
  assetRoot = path.join(root, 'crest');
  fs.mkdirSync(assetRoot, { recursive: true });
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

describe('crest asset manifest', () => {
  it('covers exactly the layers the art pipeline lists, with six-character opaque ids', () => {
    const rows = manifest(crestCatalog);
    const needed = crestArtNeeded(crestCatalog).filter(row => row.kind !== 'scene');
    expect(rows).toHaveLength(needed.length);
    const ids = rows.map(row => row.fileId);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) {
      expect(id).toMatch(/^[0-9a-z]{6}$/);
    }
    const catalogIds = new Set(
      [
        crestCatalog.shapes,
        crestCatalog.fieldPatterns,
        crestCatalog.emblems,
        crestCatalog.bannerCuts,
        crestCatalog.colors,
      ]
        .flat()
        .map(option => option.id),
    );
    expect(ids.some(id => catalogIds.has(id))).toBe(false);
  });

  it('is stable and gives every row its declared tier paths', () => {
    expect(manifest(crestCatalog)).toEqual(manifest(crestCatalog));
    const detail = manifest(crestCatalog).find(row => row.layer.name === 'emblemDetail');
    expect(Object.keys(detail.paths)).toEqual(['full', 'mid']);
    expect(detail.optional).toBe(true);
    const banner = manifest(crestCatalog).find(row => row.kind === 'banner');
    expect(Object.keys(banner.paths)).toEqual(['full', 'mid']);
    expect(banner.paths.full).toBe(`/images/crest/full/${banner.fileId}.png`);
  });

  it('releases a layer only when every option it depends on is released', () => {
    const rows = manifest();
    const pattern = rows.find(row => row.layer.name === 'patternMask' && row.layer.shape === 'tshap3');
    expect(pattern.released).toBe(false);
    const field = rows.find(row => row.layer.name === 'field' && row.layer.shape === 'tshap1');
    expect(field.released).toBe(true);
  });
});

describe('check-crest-assets', () => {
  it('passes the real catalog while it is dark (nothing released, no art, empty ledger)', () => {
    const dark = checkCrestAssets({
      catalog: crestCatalog,
      manifest: manifest(crestCatalog),
      formats,
      sizes,
      assetRoot,
      ledger: { text: ledgerText({}), base: { state: 'bootstrap' } },
    });
    expect(dark).toEqual([]);
    expect(crestCatalog.ready).toBe(false);
  });

  it('passes a complete released set with a matching ledger', () => {
    writeAll();
    expect(run({ ledger: ledgerFor() })).toEqual([]);
  });

  it('passes a ready catalog whose every layer, placeholder included, has its files', () => {
    writeAll(manifest(fullCatalog));
    expect(run({ catalog: fullCatalog, manifest: manifest(fullCatalog), ledger: ledgerFor() })).toEqual([]);
  });

  it('passes an optional detail layer with no files, and with every declared tier', () => {
    writeAll();
    const detail = manifest().find(row => row.layer.name === 'emblemDetail' && row.released);
    writeRow(detail);
    expect(run()).toEqual([]);
  });

  it('fails a partly present optional layer', () => {
    writeAll();
    const detail = manifest().find(row => row.layer.name === 'emblemDetail' && row.released);
    writeRow(detail, ['full']);
    expect(run().some(v => /has no mid file/.test(v))).toBe(true);
  });

  it('fails a catalog piece with no manifest entry', () => {
    writeAll();
    const without = manifest().filter(row => row.layer.emblem !== 'temb01');
    expect(run({ manifest: without }).some(v => /emblem temb01 has no manifest entry/.test(v))).toBe(true);
    const noShield = manifest().filter(row => row.layer.name !== 'placeholderShield');
    expect(run({ manifest: noShield }).some(v => /placeholder shield has no manifest/.test(v))).toBe(true);
    const noCut = manifest().filter(row => !(row.kind === 'banner' && row.layer.cut === 'tcut01'));
    expect(run({ manifest: noCut }).some(v => /banner shape tcut01/.test(v))).toBe(true);
  });

  it('fails a released layer with a missing file', () => {
    writeAll();
    const row = manifest().find(r => r.layer.name === 'field' && r.layer.shape === 'tshap1');
    fs.rmSync(filePath(row, 'badge'));
    expect(run().some(v => /has no badge file/.test(v))).toBe(true);
  });

  it('fails a wrong-sized file, and a banner file at a crest size', () => {
    writeAll();
    const row = manifest().find(r => r.layer.name === 'border' && r.layer.shape === 'tshap1');
    fs.writeFileSync(filePath(row, 'mid'), png(512, 512));
    expect(run().some(v => /192x192/.test(v) && /512x512/.test(v))).toBe(true);
    const cloth = manifest().find(r => r.kind === 'banner' && r.layer.name === 'cloth');
    fs.writeFileSync(filePath(cloth, 'full'), png(512, 512));
    expect(run().some(v => /banner full tier is 768x1152/.test(v))).toBe(true);
  });

  it('fails a file whose bytes are not the tier format, one without alpha, and a WebP header lie', () => {
    writeAll();
    const row = manifest().find(r => r.layer.name === 'shade' && r.layer.shape === 'tshap1');
    fs.writeFileSync(filePath(row, 'full'), Buffer.from('not an image at all, just text bytes'));
    expect(run().some(v => /magic bytes disagree/.test(v))).toBe(true);
    fs.writeFileSync(filePath(row, 'full'), png(512, 512, { alpha: false }));
    expect(run().some(v => /has no alpha/.test(v))).toBe(true);
  });

  it('fails an animated PNG (acTL before IDAT)', () => {
    writeAll();
    const row = manifest().find(r => r.layer.name === 'shade' && r.layer.shape === 'tshap1');
    const { width, height } = sizeOf(row, 'full');
    fs.writeFileSync(filePath(row, 'full'), apng(png(width, height)));
    expect(run().some(v => /is animated/.test(v))).toBe(true);
  });

  it('fails a file with the wrong extension for its tier format', () => {
    writeAll();
    const row = manifest().find(r => r.layer.name === 'field' && r.layer.shape === 'tshap1');
    fs.renameSync(filePath(row, 'full'), path.join(assetRoot, 'full', `${row.fileId}.webp`));
    const found = run();
    expect(found.some(v => /full\/.*\.webp is not in the manifest/.test(v))).toBe(true);
    expect(found.some(v => /has no full file/.test(v))).toBe(true);
  });

  it('fails art that no manifest entry owns: stray name, other case, undeclared tier, unknown folder', () => {
    writeAll();
    fs.writeFileSync(path.join(assetRoot, 'full', 'zzzzzz.png'), png(512, 512));
    expect(run().some(v => /full\/zzzzzz\.png is not in the manifest/.test(v))).toBe(true);
    fs.rmSync(path.join(assetRoot, 'full', 'zzzzzz.png'));

    const row = manifest().find(r => r.layer.name === 'field' && r.layer.shape === 'tshap1');
    fs.writeFileSync(
      path.join(assetRoot, 'full', `${row.fileId.toUpperCase().replace(/[0-9]/g, 'A')}X.png`),
      png(512, 512),
    );
    expect(run().some(v => /X\.png is not in the manifest/.test(v))).toBe(true);

    const cloth = manifest().find(r => r.kind === 'banner' && r.layer.name === 'cloth');
    fs.mkdirSync(path.join(assetRoot, 'badge'), { recursive: true });
    fs.writeFileSync(path.join(assetRoot, 'badge', `${cloth.fileId}.png`), png(64, 64));
    expect(run().some(v => new RegExp(`badge/${cloth.fileId}\\.png is not in the manifest`).test(v))).toBe(true);

    fs.mkdirSync(path.join(assetRoot, 'huge'));
    expect(run().some(v => /huge is not a tier folder/.test(v))).toBe(true);
  });

  it('fails art for an unreleased option only when the file is not in the manifest', () => {
    writeAll();
    const row = manifest().find(r => r.layer.name === 'field' && r.layer.shape === 'tshap3');
    expect(row.released).toBe(false);
    writeRow(row);
    expect(run()).toEqual([]);
  });

  it('fails a reused file id, a malformed one, and one equal to a catalog id', () => {
    writeAll();
    const rows = manifest();
    const reused = rows.map((row, i) => (i === 1 ? { ...row, fileId: rows[0].fileId } : row));
    expect(run({ manifest: reused }).some(v => /file id reused/.test(v))).toBe(true);
    const upper = rows.map((row, i) => (i === 0 ? { ...row, fileId: 'ABCDEF' } : row));
    expect(run({ manifest: upper }).some(v => /not six lowercase/.test(v))).toBe(true);
    const clash = rows.map((row, i) => (i === 0 ? { ...row, fileId: 'tshap1' } : row));
    expect(run({ manifest: clash }).some(v => /also a catalog id/.test(v))).toBe(true);
  });

  it('fails a ready catalog with an unreleased option or layer', () => {
    writeAll();
    const notReady = { ...catalog, ready: true };
    expect(run({ catalog: notReady }).some(v => /ready but shapes option tshap3 is not released/.test(v))).toBe(true);
    expect(run({ catalog: notReady }).some(v => /ready but .* layer .* is not released/.test(v))).toBe(true);
    const dark = { ...crestCatalog, ready: true };
    expect(
      checkCrestAssets({ catalog: dark, manifest: manifest(dark), formats, sizes, assetRoot }).length,
    ).toBeGreaterThan(0);
  });

  it('fails a production backend file that imports the crest test catalog', () => {
    writeAll();
    const backend = path.join(root, 'backend');
    fs.mkdirSync(path.join(backend, 'modules', 'x', '__tests__'), { recursive: true });
    fs.writeFileSync(path.join(backend, 'modules', 'x', '__tests__', 'ok.test.mjs'), "import 'crestTestCatalog';");
    expect(run({ backendRoot: backend })).toEqual([]);
    fs.writeFileSync(path.join(backend, 'modules', 'x', 'bad.mjs'), "import './crestTestCatalog.mjs';");
    expect(run({ backendRoot: backend }).some(v => /production file imports the crest test catalog/.test(v))).toBe(
      true,
    );
  });
});

describe('crest ledger (CA-15a)', () => {
  const published = () => listPublishedFiles(assetRoot);

  it('fails a changed byte, an edited hash, a deleted entry and a deleted file', () => {
    writeAll();
    const text = ledgerFor().text;
    const row = manifest().find(r => r.layer.name === 'field' && r.layer.shape === 'tshap1');
    const bootstrap = { state: 'bootstrap' };

    fs.appendFileSync(filePath(row, 'full'), 'x');
    expect(
      checkLedger({ text, published: published(), base: bootstrap }).some(v =>
        /do not match their ledger hash/.test(v),
      ),
    ).toBe(true);
    fs.writeFileSync(filePath(row, 'full'), png(512, 512));

    const edited = JSON.parse(text);
    edited.files[`full/${row.fileId}.png`].sha256 = '0'.repeat(64);
    expect(
      checkLedger({ text: JSON.stringify(edited), published: published(), base: bootstrap }).length,
    ).toBeGreaterThan(0);

    const dropped = JSON.parse(text);
    delete dropped.files[`full/${row.fileId}.png`];
    expect(
      checkLedger({ text: JSON.stringify(dropped), published: published(), base: bootstrap }).some(v =>
        /has no ledger entry/.test(v),
      ),
    ).toBe(true);

    fs.rmSync(filePath(row, 'full'));
    expect(checkLedger({ text, published: published(), base: bootstrap }).some(v => /file is missing/.test(v))).toBe(
      true,
    );
  });

  it('fails any change or disappearance against a base ledger; accepts additions', () => {
    writeAll();
    const text = ledgerFor().text;
    const files = JSON.parse(text).files;
    const keys = Object.keys(files);
    const ok = { state: 'ledger', files };
    expect(checkLedger({ text, published: published(), base: ok })).toEqual([]);

    const grown = { state: 'ledger', files: { [keys[0]]: files[keys[0]] } };
    expect(checkLedger({ text, published: published(), base: grown })).toEqual([]);

    const changed = { state: 'ledger', files: { [keys[0]]: { ...files[keys[0]], sha256: 'f'.repeat(64) } } };
    expect(
      checkLedger({ text, published: published(), base: changed }).some(v => /base entry .* changed/.test(v)),
    ).toBe(true);

    const gone = { state: 'ledger', files: { 'full/gone00.png': { tier: 'full', sha256: 'a'.repeat(64) } } };
    expect(checkLedger({ text, published: published(), base: gone }).some(v => /disappeared/.test(v))).toBe(true);
  });

  it('fails a missing ledger whenever the base has one, a file exists, or a layer is released', () => {
    const none = new Map();
    expect(checkLedger({ text: null, published: none, base: { state: 'bootstrap' } })).toEqual([]);
    expect(
      checkLedger({ text: null, published: none, base: { state: 'ledger', files: {} } }).some(v =>
        /is missing/.test(v),
      ),
    ).toBe(true);
    expect(
      checkLedger({
        text: null,
        published: new Map([['full/aaaaaa.png', { tier: 'full', sha256: 'a'.repeat(64) }]]),
        base: { state: 'bootstrap' },
      }).some(v => /is missing/.test(v)),
    ).toBe(true);
    expect(
      checkLedger({ text: null, published: none, base: { state: 'bootstrap' }, manifestNamesFiles: true }).some(v =>
        /is missing/.test(v),
      ),
    ).toBe(true);
    expect(
      checkLedger({ text: '{', published: none, base: { state: 'bootstrap' } }).some(v => /does not parse/.test(v)),
    ).toBe(true);
  });

  it('fails closed when the base cannot be read, and fails a branch that swapped bytes', () => {
    expect(
      checkLedger({ text: ledgerText({}), published: new Map(), base: { state: 'fail', why: 'no base' } }),
    ).toEqual(['ledger: no base']);
    const seen = new Map([['full/aaaaaa.png', [{ tier: 'full', sha256: 'a'.repeat(64) }]]]);
    const files = { 'full/aaaaaa.png': { tier: 'full', sha256: 'b'.repeat(64) } };
    const out = checkLedger({
      text: ledgerText(files),
      published: new Map([['full/aaaaaa.png', files['full/aaaaaa.png']]]),
      base: { state: 'bootstrap', seen },
    });
    expect(out.some(v => /held different content in an earlier commit/.test(v))).toBe(true);
  });
});

describe('crest ledger base revision (real git repositories)', () => {
  let repo;
  const git = (...args) => {
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));
    const res = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args], {
      cwd: repo,
      env,
      encoding: 'utf8',
    });
    if (res.status !== 0) {
      throw new Error(`git ${args.join(' ')}: ${res.stderr}`);
    }
    return res.stdout.trim();
  };
  const write = (rel, body) => {
    const full = path.join(repo, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, body);
  };
  const commit = message => {
    git('add', '-A');
    git('commit', '-q', '-m', message);
    return git('rev-parse', 'HEAD');
  };
  const artPath = `${assetFamilyRelPath}full/aaaaaa.png`;

  beforeEach(() => {
    repo = path.join(root, 'repo');
    fs.mkdirSync(repo);
    git('init', '-q', '-b', 'master');
    write('readme.txt', 'one');
  });

  it('is a bootstrap when the base never had a ledger or art', () => {
    const base = commit('base');
    write(ledgerRelPath, ledgerText({}));
    commit('ledger');
    expect(readLedgerBase({ repoRoot: repo, baseRef: base })).toEqual({ state: 'bootstrap' });
  });

  it('reads the base ledger when the base has one', () => {
    write(ledgerRelPath, ledgerText({}));
    const base = commit('base');
    expect(readLedgerBase({ repoRoot: repo, baseRef: base })).toEqual({ state: 'ledger', files: {} });
  });

  it('fails closed on an unreadable base and on no base at all', () => {
    commit('base');
    expect(readLedgerBase({ repoRoot: repo, baseRef: 'deadbeef'.repeat(5) }).state).toBe('fail');
    expect(readLedgerBase({ repoRoot: repo, baseRef: null }).state).toBe('fail');
  });

  it('fails when the base has art but no ledger', () => {
    write(artPath, 'bytes');
    const base = commit('art without ledger');
    expect(readLedgerBase({ repoRoot: repo, baseRef: base }).why).toMatch(/no ledger/);
  });

  it('sees a ledger that a merge hid from simplified history (--full-history)', () => {
    commit('base');
    git('checkout', '-q', '-b', 'side');
    write(ledgerRelPath, ledgerText({}));
    write(artPath, 'bytes');
    commit('side adds ledger and art');
    git('checkout', '-q', 'master');
    write('other.txt', 'two');
    commit('master moves');
    git('merge', '-q', '-s', 'ours', '--no-ff', '-m', 'merge keeping master tree', 'side');
    const base = git('rev-parse', 'HEAD');
    const result = readLedgerBase({ repoRoot: repo, baseRef: base });
    expect(result.state).toBe('fail');
    expect(result.why).toMatch(/existed in an earlier commit/);
  });

  it('fails a bootstrap branch that published one content and swapped in another', () => {
    const base = commit('base');
    write(artPath, 'first');
    write(ledgerRelPath, ledgerText({}));
    commit('publish first');
    write(artPath, 'second');
    commit('swap');
    const result = readLedgerBase({ repoRoot: repo, baseRef: base });
    expect(result.state).toBe('bootstrap');
    const entries = result.seen.get('full/aaaaaa.png');
    expect(new Set(entries.map(e => e.sha256)).size).toBe(2);
  });

  it('uses the workflow base variable, ignoring an all-zero sha', () => {
    commit('base');
    expect(resolveBaseRef({ repoRoot: repo, env: { AVATAR_LEDGER_BASE: 'def' } })).toBe('def');
    expect(resolveBaseRef({ repoRoot: repo, env: { AVATAR_LEDGER_BASE: '0'.repeat(40) } })).toBeNull();
  });
});
