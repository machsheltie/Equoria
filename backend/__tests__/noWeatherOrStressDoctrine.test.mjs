/**
 * Behaviour of scripts/doctrine-checks/check-no-weather-or-stress.mjs
 * (Equoria-po2ia): Equoria has no weather and no stress anywhere in the game.
 *
 * Plants mentions in a temporary tree (never in tracked source), proves the check
 * flags them in production paths, ignores test paths and the word seamstress, exits 1 through the real CLI when
 * a mention is present, and passes on the real repository tree. The temp tree is removed in afterEach.
 */
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateRawSync } from 'node:zlib';
import { afterEach, describe, expect, it } from '@jest/globals';
import {
  scanFiles,
  scanRoots,
  scanWeatherAndStress,
  scanWeatherAndStressDetailed,
} from '../../scripts/doctrine-checks/check-no-weather-or-stress.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const tempRoots = [];

function makeTree(files) {
  const root = mkdtempSync(path.join(tmpdir(), 'equoria-weather-stress-'));
  tempRoots.push(root);
  for (const [rel, content] of Object.entries(files)) {
    const full = path.join(root, rel);
    mkdirSync(path.dirname(full), { recursive: true });
    writeFileSync(full, content);
  }
  return root;
}

// Every required scan root and file present, plus a copy of the check and its helper.
const cliTreeFiles = [
  'backend/modules/x/a.mjs',
  'frontend/src/a.ts',
  'frontend/public/a.json',
  'frontend/index.html',
  'docs/features/a.md',
  'docs/design-system/a.md',
  'docs/api-contracts-backend/a.md',
  'packages/database/prisma/schema.prisma',
];

function makeCliTree(extra) {
  const root = makeTree({
    ...Object.fromEntries(cliTreeFiles.map(rel => [rel, 'ok\n'])),
    ...extra,
  });
  mkdirSync(path.join(root, 'scripts', 'doctrine-checks'), { recursive: true });
  mkdirSync(path.join(root, 'scripts', 'lib'), { recursive: true });
  cpSync(
    path.join(repoRoot, 'scripts', 'doctrine-checks', 'check-no-weather-or-stress.mjs'),
    path.join(root, 'scripts', 'doctrine-checks', 'check-no-weather-or-stress.mjs'),
  );
  cpSync(
    path.join(repoRoot, 'scripts', 'lib', 'doctrine-scan-patterns.mjs'),
    path.join(root, 'scripts', 'lib', 'doctrine-scan-patterns.mjs'),
  );
  return root;
}

// git for a temp repo, with every GIT_* variable stripped so a pre-push hook's
// GIT_DIR can never point it at the real repository.
function tempGit(cwd, args) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^GIT_/i.test(key)));
  const result = spawnSync('git', args, { cwd, env, encoding: 'utf8' });
  if (result.status !== 0) {
    throw new Error(`git ${args.join(' ')} failed: ${result.stderr}`);
  }
  return result.stdout;
}

const dirLinkType = process.platform === 'win32' ? 'junction' : 'dir';
const savedGitDir = process.env.GIT_DIR;

// A minimal zip (the container of .docx/.xlsx files): local headers, central
// directory and end record. Entries are deflated unless `stored` is set. CRCs
// are left at 0; the check reads the structure, not the checksums.
function makeZip(entries) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const { name, data, stored = false } of entries) {
    const nameBuf = Buffer.from(name, 'utf8');
    const raw = Buffer.from(data);
    const body = stored ? raw : deflateRawSync(raw);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(stored ? 0 : 8, 8);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(stored ? 0 : 8, 10);
    central.writeUInt32LE(body.length, 20);
    central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, nameBuf, body);
    centrals.push(central, nameBuf);
    offset += local.length + nameBuf.length + body.length;
  }
  const directory = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directory, end]);
}

const pngHeader = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d]);

function writeBytes(root, rel, bytes) {
  const full = path.join(root, rel);
  mkdirSync(path.dirname(full), { recursive: true });
  writeFileSync(full, bytes);
}

afterEach(() => {
  if (savedGitDir === undefined) {
    delete process.env.GIT_DIR;
  } else {
    process.env.GIT_DIR = savedGitDir;
  }
  while (tempRoots.length > 0) {
    rmSync(tempRoots.pop(), { recursive: true, force: true });
  }
});

describe('check-no-weather-or-stress', () => {
  it('passes on the real repository tree', () => {
    expect(scanWeatherAndStress(repoRoot)).toEqual([]);
  });

  it('flags every spelling form in production code, content and schema', () => {
    const root = makeTree({
      'backend/modules/horses/services/a.mjs': 'const stressLevel = 1;\n',
      'backend/modules/horses/services/b.mjs': 'const x = { weather_immunity: true };\n',
      'backend/seed/c.txt': 'WEATHER\n',
      'frontend/src/pages/D.tsx': '// a horse feels Stressed\n',
      'frontend/public/e.json': '{"note":"weatherType"}\n',
      'docs/features/f.md': 'Seasonal weather\n',
      'packages/database/prisma/schema.prisma': 'model Horse { stress Int }\n',
    });
    const files = scanWeatherAndStress(root)
      .map(v => v.file)
      .sort();
    expect(files).toEqual([
      'backend/modules/horses/services/a.mjs',
      'backend/modules/horses/services/b.mjs',
      'backend/seed/c.txt',
      'docs/features/f.md',
      'frontend/public/e.json',
      'frontend/src/pages/D.tsx',
      'packages/database/prisma/schema.prisma',
    ]);
  });

  it('reports the line number of the mention', () => {
    const root = makeTree({ 'backend/modules/x/a.mjs': 'ok\nok\n// weather\n' });
    expect(scanWeatherAndStress(root)).toMatchObject([{ file: 'backend/modules/x/a.mjs', line: 3 }]);
  });

  it('exempts tests by path pattern only', () => {
    const root = makeTree({
      'backend/modules/x/__tests__/a.mjs': 'expect(stress).toBeUndefined();\n',
      'backend/modules/x/services/a.test.mjs': 'expect(weather).toBeUndefined();\n',
      'frontend/src/pages/__tests__/B.tsx': 'weather\n',
      'frontend/src/pages/B.test.tsx': 'stress\n',
      'frontend/src/test/setup.ts': 'stress\n',
    });
    expect(scanWeatherAndStress(root)).toEqual([]);
  });

  it('flags distress and mistress but allows seamstress', () => {
    const root = makeTree({
      'backend/modules/x/a.mjs': 'const distressLevel = 3; // horse distress\n',
      'backend/modules/x/b.mjs': '// the mistress of the stable\n',
      'backend/modules/x/c.mjs': '// the seamstress sews rugs\n',
    });
    expect(
      scanWeatherAndStress(root)
        .map(v => v.file)
        .sort(),
    ).toEqual(['backend/modules/x/a.mjs', 'backend/modules/x/b.mjs']);
  });

  it('catches production files in folders named build, logs, tests, test, dist or coverage', () => {
    const rels = [
      'backend/modules/horses/tests/weatherHelper.mjs',
      'backend/modules/horses/test/a.mjs',
      'frontend/src/components/build/WeatherBadge.tsx',
      'backend/modules/training/logs/stressLog.mjs',
      'backend/modules/horses/dist/a.mjs',
      'backend/modules/horses/coverage/a.mjs',
      'frontend/src/tests/B.tsx',
    ];
    const root = makeTree(Object.fromEntries(rels.map(r => [r, '// weather\n'])));
    expect(
      scanWeatherAndStress(root)
        .map(v => v.file)
        .sort(),
    ).toEqual([...rels].sort());
  });

  it('catches *.spec.* files, marker-named files, and the extra extensions', () => {
    const rels = [
      'backend/modules/horses/services/seasonalWeather.spec.mjs',
      'backend/modules/horses/services/weatherPLANTED.mjs',
      'backend/modules/horses/services/DO_NOT_COMMIT.mjs',
      'backend/modules/horses/services/a.mts',
      'frontend/src/styles/a.scss',
      'frontend/public/a.htm',
      'frontend/public/site.webmanifest',
      'frontend/index.html',
    ];
    const root = makeTree(Object.fromEntries(rels.map(r => [r, 'stress\n'])));
    expect(
      scanWeatherAndStress(root)
        .map(v => v.file)
        .sort(),
    ).toEqual([...rels].sort());
  });

  it('ignores out-of-scope history (migrations, archive, audits)', () => {
    const root = makeTree({
      'packages/database/prisma/migrations/1_x/migration.sql': '-- weather\n',
      'docs/.archive/old.md': 'stress\n',
      'docs/audits/a.md': 'stress\n',
    });
    expect(scanWeatherAndStress(root)).toEqual([]);
  });

  it('matches seamstress case-sensitively as a whole word', () => {
    const bad = [
      'backend/modules/x/a.mjs',
      'backend/modules/x/b.mjs',
      'backend/modules/x/c.mjs',
      'backend/modules/x/d.mjs',
    ];
    const root = makeTree({
      [bad[0]]: 'const seamStress = 1;\n',
      [bad[1]]: 'const SeamStress = 1;\n',
      [bad[2]]: 'const seamstresstress = 1;\n',
      [bad[3]]: 'const SEAMSTRESS = 1;\n',
      'backend/modules/x/ok1.mjs': '// the seamstress sews\n',
      'backend/modules/x/ok2.mjs': '// Seamstress opens the shop; two seamstresses\n',
    });
    expect(
      scanWeatherAndStress(root)
        .map(v => v.file)
        .sort(),
    ).toEqual(bad);
  });

  it('scans names that only end in lock.json, and skips real lock files', () => {
    const rels = ['backend/modules/x/clock.json', 'backend/modules/x/unlock.json'];
    const root = makeTree({
      ...Object.fromEntries(rels.map(r => [r, '{"a":"weather"}\n'])),
      'backend/package-lock.json': '{"a":"weather"}\n',
    });
    expect(
      scanWeatherAndStress(root)
        .map(v => v.file)
        .sort(),
    ).toEqual(rels);
  });

  it('scans .cts, .less, .env.example and extensionless files, never real .env files, and reports extensionless binary data', () => {
    const rels = [
      'backend/modules/x/a.cts',
      'frontend/src/styles/a.less',
      'backend/.env.example',
      'backend/Dockerfile',
      'backend/.gitignore',
    ];
    const root = makeTree({
      ...Object.fromEntries(rels.map(r => [r, 'stress\n'])),
      'backend/.env': 'stress\n',
      'backend/.env.test': 'stress\n',
    });
    writeFileSync(path.join(root, 'backend', 'blob'), Buffer.concat([Buffer.from([0, 1, 2]), Buffer.from('weather')]));
    // Equoria-3vx0w (m2): an extensionless file with a NUL byte is reported
    // (line 0) and its text is still searched (line 1), never skipped.
    expect(
      scanWeatherAndStress(root)
        .map(v => v.file)
        .sort(),
    ).toEqual([...rels, 'backend/blob', 'backend/blob'].sort());
  });

  it('scans a text file larger than 2 MB', () => {
    const root = makeTree({
      'backend/modules/x/big.json': `${'{"a":1}\n'.repeat(300000)}{"a":"weather"}\n`,
    });
    expect(scanWeatherAndStress(root)).toMatchObject([{ file: 'backend/modules/x/big.json', line: 300001 }]);
  });

  it('reports a symlink or junction inside a scan root instead of skipping it silently', () => {
    const root = makeTree({
      'backend/modules/x/a.mjs': 'ok\n',
      'elsewhere/real.mjs': '// weather\n',
    });
    symlinkSync(
      path.join(root, 'elsewhere'),
      path.join(root, 'backend', 'modules', 'x', 'linked'),
      process.platform === 'win32' ? 'junction' : 'dir',
    );
    expect(scanWeatherAndStress(root)).toMatchObject([{ file: 'backend/modules/x/linked', line: 0 }]);
  });

  it('applies the backend/tests exemption only at the repo-root path, not to a nested look-alike', () => {
    const root = makeTree({
      'backend/tests/a.mjs': 'weather\n',
      'frontend/src/test/a.ts': 'weather\n',
      'backend/modules/x/backend/tests/b.mjs': 'weather\n',
      'frontend/src/pages/frontend/src/test/c.ts': 'weather\n',
      'backend/modules/x/tests/d.mjs': 'weather\n',
    });
    expect(
      scanWeatherAndStress(root)
        .map(v => v.file)
        .sort(),
    ).toEqual([
      'backend/modules/x/backend/tests/b.mjs',
      'backend/modules/x/tests/d.mjs',
      'frontend/src/pages/frontend/src/test/c.ts',
    ]);
  });

  it('reports missing required roots and files, and a zero-file scan', () => {
    const empty = makeTree({ 'README.md': 'x\n' });
    const detail = scanWeatherAndStressDetailed(empty);
    expect(detail.filesScanned).toBe(0);
    expect([...detail.missing].sort()).toEqual([...scanRoots, ...scanFiles].sort());

    const partial = makeTree({ 'backend/modules/x/a.mjs': 'ok\n' });
    const partialDetail = scanWeatherAndStressDetailed(partial);
    expect(partialDetail.filesScanned).toBe(1);
    expect(partialDetail.missing).toContain('frontend/src');
    expect(partialDetail.missing).toContain('packages/database/prisma/schema.prisma');
  });

  it('exits 2 through the CLI when a scan root moved, and when a required file is missing', () => {
    const root = makeCliTree({});
    const script = path.join(root, 'scripts', 'doctrine-checks', 'check-no-weather-or-stress.mjs');
    expect(spawnSync(process.execPath, [script], { encoding: 'utf8' }).status).toBe(0);

    rmSync(path.join(root, 'docs', 'design-system'), { recursive: true, force: true });
    const rootMoved = spawnSync(process.execPath, [script], { encoding: 'utf8' });
    expect(rootMoved.status).toBe(2);
    expect(rootMoved.stderr).toContain('docs/design-system');

    const fileMissing = makeCliTree({});
    const script2 = path.join(fileMissing, 'scripts', 'doctrine-checks', 'check-no-weather-or-stress.mjs');
    rmSync(path.join(fileMissing, 'packages', 'database', 'prisma', 'schema.prisma'));
    const result = spawnSync(process.execPath, [script2], { encoding: 'utf8' });
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('schema.prisma');
  });

  it('exits 2 through the CLI when every scan root exists but holds no scannable file', () => {
    const root = makeCliTree({});
    const script = path.join(root, 'scripts', 'doctrine-checks', 'check-no-weather-or-stress.mjs');
    // Binary-only content leaves nothing scannable, though every root and file exists.
    for (const rel of cliTreeFiles) {
      writeFileSync(path.join(root, rel), Buffer.from([0, 0, 0]));
    }
    const result = spawnSync(process.execPath, [script], { encoding: 'utf8' });
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('0 file(s) scanned');
  });

  it('never skips a text-type file as binary: a NUL byte is reported and the text is still searched', () => {
    const root = makeTree({ 'backend/modules/x/ok.mjs': 'ok\n' });
    mkdirSync(path.join(root, 'frontend', 'public'), { recursive: true });
    writeFileSync(
      path.join(root, 'backend', 'modules', 'x', 'nul.mjs'),
      '// \u0000 header\nexport const stressLevel = 1;\n',
    );
    writeFileSync(path.join(root, 'backend', 'modules', 'x', 'quiet.mjs'), 'export const ok = 1;\u0000\n');
    writeFileSync(path.join(root, 'frontend', 'public', 'weather.txt'), 'Rain\u0000\nweather forecast: rain\n');
    writeFileSync(
      path.join(root, 'frontend', 'public', 'u16.svg'),
      Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('<svg><text>weather</text></svg>\n', 'utf16le')]),
    );
    // Equoria-3vx0w (m2): extensionless binary data is reported too, not skipped.
    writeFileSync(path.join(root, 'backend', 'blob'), Buffer.concat([Buffer.from([0, 1, 2]), Buffer.from('weather')]));
    const detail = scanWeatherAndStressDetailed(root);
    const found = detail.violations.map(v => `${v.file}:${v.line}`).sort();
    expect(found).toEqual([
      'backend/blob:0',
      'backend/blob:1',
      'backend/modules/x/nul.mjs:0',
      'backend/modules/x/nul.mjs:2',
      'backend/modules/x/quiet.mjs:0',
      'frontend/public/u16.svg:0',
      'frontend/public/u16.svg:1',
      'frontend/public/weather.txt:0',
      'frontend/public/weather.txt:2',
    ]);
    expect(detail.violations.find(v => v.file === 'frontend/public/weather.txt').snippet).toContain('NUL byte');
    expect(detail.filesScanned).toBe(1);
  });

  it('skips the Jest caches only at backend/.jest-cache and backend/.jest-cache-performance', () => {
    const flagged = [
      'backend/modules/x/.jest-cache/hidden.mjs',
      'backend/modules/x/.jest-cache-performance/hidden.mjs',
      'frontend/src/.jest-cache/a.ts',
    ];
    const root = makeTree({
      ...Object.fromEntries(flagged.map(r => [r, 'export const weather = 1;\n'])),
      'backend/.jest-cache/perf-cache-abc': 'backend/__tests__/stressTest.mjs\n',
      'backend/.jest-cache-performance/perf-cache-abc': 'backend/__tests__/stressTest.mjs\n',
    });
    expect(
      scanWeatherAndStress(root)
        .map(v => v.file)
        .sort(),
    ).toEqual(flagged.sort());
  });

  it('reports symlinks named node_modules, __tests__ or .jest-cache anywhere, allowing only the backend/node_modules worktree junction', () => {
    const root = makeTree({
      'backend/modules/x/a.mjs': 'ok\n',
      'outside/stuff/real.mjs': '// weather\n',
      'other-checkout/backend/node_modules/pkg/index.js': 'ok\n',
    });
    const outside = path.join(root, 'outside', 'stuff');
    const links = [
      'backend/modules/x/__tests__',
      'backend/modules/y/node_modules',
      'backend/modules/y/.jest-cache',
      'backend/.jest-cache',
      'frontend/src/node_modules',
    ];
    for (const rel of links) {
      mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
      symlinkSync(outside, path.join(root, rel), dirLinkType);
    }
    // The agent worktree junction: backend/node_modules -> another checkout's backend/node_modules.
    symlinkSync(
      path.join(root, 'other-checkout', 'backend', 'node_modules'),
      path.join(root, 'backend', 'node_modules'),
      dirLinkType,
    );
    expect(
      scanWeatherAndStress(root)
        .map(v => `${v.file}:${v.line}`)
        .sort(),
    ).toEqual(links.map(rel => `${rel}:0`).sort());

    // backend/node_modules pointing anywhere else is reported too.
    rmSync(path.join(root, 'backend', 'node_modules'), { recursive: false, force: true });
    symlinkSync(outside, path.join(root, 'backend', 'node_modules'), dirLinkType);
    expect(scanWeatherAndStress(root).map(v => v.file)).toContain('backend/node_modules');
  });

  it('scans .sh, .ps1, .ejs, .hbs, .mdx, .json5, .map and *.env files, never real .env, .env.test or .env.local', () => {
    const rels = [
      'backend/scripts/a.sh',
      'backend/scripts/a.ps1',
      'backend/views/a.ejs',
      'backend/views/a.hbs',
      'docs/features/a.mdx',
      'backend/config/a.json5',
      'frontend/public/a.js.map',
      'backend/prod.env',
      'backend/env.beta.example',
    ];
    const root = makeTree({
      ...Object.fromEntries(rels.map(r => [r, 'weather\n'])),
      'backend/.env': 'weather\n',
      'backend/.env.test': 'weather\n',
      'backend/.env.local': 'weather\n',
      'frontend/src/.env.production': 'weather\n',
    });
    expect(
      scanWeatherAndStress(root)
        .map(v => v.file)
        .sort(),
    ).toEqual([...rels].sort());
  });

  it('in a git work tree, skips gitignored output but flags tracked and untracked unignored files, even under a hook GIT_DIR', () => {
    const root = makeTree({
      '.gitignore': 'backend/coverage-security/\n',
      'backend/modules/x/tracked.mjs': '// weather\n',
      'backend/modules/x/clean.mjs': 'ok\n',
      'backend/coverage-security/lcov-report/index.html': '<p>stress</p>\n',
      'backend/coverage-security/forced.html': '<p>stress</p>\n',
    });
    tempGit(root, ['init', '-q']);
    tempGit(root, ['add', '.gitignore', 'backend/modules/x']);
    // A tracked file is scanned even when an ignore rule matches it.
    tempGit(root, ['add', '-f', 'backend/coverage-security/forced.html']);
    // Untracked and not ignored: scanned.
    writeFileSync(path.join(root, 'backend', 'modules', 'x', 'untracked.mjs'), '// stress\n');

    const expected = [
      'backend/coverage-security/forced.html',
      'backend/modules/x/tracked.mjs',
      'backend/modules/x/untracked.mjs',
    ];
    const detail = scanWeatherAndStressDetailed(root);
    expect(detail.mode).toBe('git');
    expect(detail.violations.map(v => v.file).sort()).toEqual(expected);

    // Simulate the pre-push hook: GIT_DIR points at the real repository.
    process.env.GIT_DIR = path.resolve(repoRoot, tempGit(repoRoot, ['rev-parse', '--git-dir']).trim());
    const underHook = scanWeatherAndStressDetailed(root);
    expect(underHook.mode).toBe('git');
    expect(underHook.violations.map(v => v.file).sort()).toEqual(expected);
  });

  it('falls back to walking the scan roots when the root is not a git work tree', () => {
    const root = makeTree({
      '.gitignore': 'backend/coverage-security/\n',
      'backend/modules/x/a.mjs': '// weather\n',
      'backend/coverage-security/index.html': '<p>stress</p>\n',
    });
    const detail = scanWeatherAndStressDetailed(root);
    expect(detail.mode).toBe('walk');
    expect(detail.violations.map(v => v.file).sort()).toEqual([
      'backend/coverage-security/index.html',
      'backend/modules/x/a.mjs',
    ]);
  });

  it('exits 1 through the CLI on a planted mention and 0 on a clean copy', () => {
    const root = makeCliTree({ 'backend/modules/x/a.mjs': 'export const ok = true;\n' });
    const script = path.join(root, 'scripts', 'doctrine-checks', 'check-no-weather-or-stress.mjs');

    const clean = spawnSync(process.execPath, [script], { encoding: 'utf8' });
    expect(clean.status).toBe(0);

    writeFileSync(path.join(root, 'backend', 'modules', 'x', 'a.mjs'), 'export const stressLevel = 3;\n');
    const dirty = spawnSync(process.execPath, [script], { encoding: 'utf8' });
    expect(dirty.status).toBe(1);
    expect(dirty.stderr).toContain('backend/modules/x/a.mjs:1');
  });

  // Equoria-3vx0w: every file in a scan root is either searched or reported.

  it('searches files of any unlisted type that hold text (.vtt captions, .toml, a .dat loaded as code)', () => {
    const root = makeTree({
      'frontend/public/tutorial.vtt': 'WEBVTT\n\n00:00.000 --> 00:02.000\nCheck the weather before the show\n',
      'backend/config/app.toml': '[game]\nmode = "stress"\n',
      'backend/modules/x/strings.dat': 'module.exports = { label: "weather report" };\n',
      'docs/features/notes.rst': 'Fine\n=====\n\nDistress call\n',
      'backend/modules/x/clean.dat': 'module.exports = { label: "show day" };\n',
    });
    const detail = scanWeatherAndStressDetailed(root);
    expect(detail.violations.map(v => `${v.file}:${v.line}`).sort()).toEqual([
      'backend/config/app.toml:2',
      'backend/modules/x/strings.dat:1',
      'docs/features/notes.rst:4',
      'frontend/public/tutorial.vtt:4',
    ]);
    expect(detail.filesScanned).toBe(5);
  });

  it('skips real images and fonts by their signature, searches a media-named file that holds text, and reports unrecognised binary content', () => {
    const root = makeTree({ 'backend/modules/x/ok.mjs': 'ok\n' });
    writeBytes(root, 'frontend/public/images/horse.png', Buffer.concat([pngHeader, Buffer.from('IHDR weather')]));
    writeBytes(
      root,
      'frontend/public/images/horse.jpg',
      Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10]), Buffer.from('JFIF stress')]),
    );
    writeBytes(
      root,
      'frontend/public/images/horse.webp',
      Buffer.concat([Buffer.from('RIFF'), Buffer.from([0x20, 0, 0, 0]), Buffer.from('WEBPVP8 weather')]),
    );
    writeBytes(
      root,
      'frontend/src/assets/fonts/a.woff2',
      Buffer.concat([Buffer.from('wOF2'), Buffer.from([0, 1, 0, 0]), Buffer.from('stress')]),
    );
    // Named like an image but holds code: searched as text.
    writeBytes(root, 'frontend/public/images/fake.png', 'export const weather = 1;\n');
    // An unknown type with binary content: reported, and its text still searched.
    writeBytes(root, 'backend/modules/x/data.bin', Buffer.concat([Buffer.from([0, 1, 2]), Buffer.from('\nstress')]));
    // No NUL byte, but not UTF-8 text either: reported.
    writeBytes(root, 'backend/modules/x/odd.dat', Buffer.from([0xc3, 0x28, 0x41, 0x0a]));
    const detail = scanWeatherAndStressDetailed(root);
    expect(detail.violations.map(v => `${v.file}:${v.line}`).sort()).toEqual([
      'backend/modules/x/data.bin:0',
      'backend/modules/x/data.bin:2',
      'backend/modules/x/odd.dat:0',
      'frontend/public/images/fake.png:1',
    ]);
    expect(detail.filesScanned).toBe(2);
  });

  it('searches the text inside Office documents and zip archives, words split across runs included, and reports an unreadable archive', () => {
    const root = makeTree({ 'backend/modules/x/ok.mjs': 'ok\n' });
    writeBytes(
      root,
      'docs/features/split.docx',
      makeZip([
        { name: '[Content_Types].xml', data: '<?xml version="1.0"?><Types/>' },
        {
          name: 'word/document.xml',
          data: '<w:document><w:body><w:p><w:r><w:t>Wea</w:t></w:r><w:r><w:t>ther</w:t></w:r></w:p></w:body></w:document>',
        },
      ]),
    );
    writeBytes(
      root,
      'docs/features/alt.docx',
      makeZip([{ name: 'word/document.xml', data: '<w:p><wp:docPr id="1" descr="storm and stress"/></w:p>' }]),
    );
    writeBytes(
      root,
      'docs/features/clean.docx',
      makeZip([
        { name: 'word/document.xml', data: '<w:p><w:r><w:t>Show day</w:t></w:r></w:p>' },
        { name: 'word/media/image1.png', data: Buffer.concat([pngHeader, Buffer.from('weather')]), stored: true },
      ]),
    );
    writeBytes(root, 'frontend/public/pack.zip', makeZip([{ name: 'readme.txt', data: 'ok\nstress\n', stored: true }]));
    writeBytes(root, 'docs/features/broken.docx', Buffer.from('PK\u0003\u0004 not really a zip'));
    const detail = scanWeatherAndStressDetailed(root);
    expect(detail.violations.map(v => `${v.file}:${v.line}`).sort()).toEqual([
      'docs/features/alt.docx!/word/document.xml:1',
      'docs/features/broken.docx:0',
      'docs/features/split.docx!/word/document.xml:1',
      'frontend/public/pack.zip!/readme.txt:2',
    ]);
    expect(detail.violations.find(v => v.file === 'docs/features/broken.docx').snippet).toContain('archive');
    // ok.mjs plus the four readable archives (split, alt, clean, pack).
    expect(detail.filesScanned).toBe(5);
  });

  it('searches packages/database production code once, but not its migration history or installed dependencies', () => {
    const root = makeTree({
      'packages/database/prismaClient.mjs': 'export const stressLevel = 1;\n',
      'packages/database/scripts/lib/guard.mjs': '// weather\n',
      'packages/database/prisma/schema.prisma': 'model Horse { weather Int }\n',
      'packages/database/prisma/migrations/1_x/migration.sql': '-- weather\n',
      'packages/database/prisma/migrations/migration_lock.toml': '# weather\n',
      'packages/database/node_modules/pkg/index.js': '// weather\n',
    });
    expect(
      scanWeatherAndStress(root)
        .map(v => v.file)
        .sort(),
    ).toEqual([
      'packages/database/prisma/schema.prisma',
      'packages/database/prismaClient.mjs',
      'packages/database/scripts/lib/guard.mjs',
    ]);
    expect(scanRoots).toContain('packages/database');
  });

  it('allows the packages/database/node_modules worktree junction only when it points at another checkout’s packages/database/node_modules', () => {
    const root = makeTree({
      'packages/database/prismaClient.mjs': 'ok\n',
      'outside/stuff/real.mjs': '// weather\n',
      'other-checkout/packages/database/node_modules/pkg/index.js': 'ok\n',
    });
    const link = path.join(root, 'packages', 'database', 'node_modules');
    symlinkSync(path.join(root, 'other-checkout', 'packages', 'database', 'node_modules'), link, dirLinkType);
    expect(scanWeatherAndStress(root)).toEqual([]);

    rmSync(link, { recursive: false, force: true });
    symlinkSync(path.join(root, 'outside', 'stuff'), link, dirLinkType);
    expect(scanWeatherAndStress(root)).toMatchObject([{ file: 'packages/database/node_modules', line: 0 }]);
  });

  it('searches nested node_modules folders, skipping only the anchored dependency folders (walk mode)', () => {
    const flagged = ['backend/modules/x/node_modules/vendored/index.mjs', 'frontend/src/node_modules/a.ts'];
    const root = makeTree({
      ...Object.fromEntries(flagged.map(r => [r, 'export const weather = 1;\n'])),
      'backend/node_modules/pkg/index.js': '// weather\n',
      'packages/database/node_modules/pkg/index.js': '// weather\n',
    });
    const detail = scanWeatherAndStressDetailed(root);
    expect(detail.mode).toBe('walk');
    expect(detail.violations.map(v => v.file).sort()).toEqual(flagged);
  });

  it('in git mode, searches tracked files force-added under nested node_modules and .jest-cache, even under a hook GIT_DIR', () => {
    const root = makeTree({
      '.gitignore': 'node_modules/\n.jest-cache/\n',
      'backend/modules/x/a.mjs': 'ok\n',
      'backend/modules/x/node_modules/vendored/index.mjs': 'export const weather = 1;\n',
      'backend/modules/x/.jest-cache/forced.mjs': 'export const stress = 1;\n',
      'frontend/src/node_modules/a.ts': 'export const weather = 1;\n',
      // Anchored folders stay skipped even when force-added.
      'backend/node_modules/pkg/index.js': '// weather\n',
      'backend/.jest-cache/forced.mjs': '// weather\n',
      'packages/database/node_modules/pkg/index.js': '// weather\n',
      // Untracked and gitignored: cannot ship, not searched.
      'backend/modules/y/node_modules/pkg/index.js': '// weather\n',
    });
    tempGit(root, ['init', '-q']);
    tempGit(root, ['add', '.gitignore', 'backend/modules/x/a.mjs']);
    tempGit(root, [
      'add',
      '-f',
      'backend/modules/x/node_modules/vendored/index.mjs',
      'backend/modules/x/.jest-cache/forced.mjs',
      'frontend/src/node_modules/a.ts',
      'backend/node_modules/pkg/index.js',
      'backend/.jest-cache/forced.mjs',
      'packages/database/node_modules/pkg/index.js',
    ]);
    const expected = [
      'backend/modules/x/.jest-cache/forced.mjs',
      'backend/modules/x/node_modules/vendored/index.mjs',
      'frontend/src/node_modules/a.ts',
    ];
    const detail = scanWeatherAndStressDetailed(root);
    expect(detail.mode).toBe('git');
    expect(detail.violations.map(v => v.file).sort()).toEqual(expected);

    process.env.GIT_DIR = path.resolve(repoRoot, tempGit(repoRoot, ['rev-parse', '--git-dir']).trim());
    const underHook = scanWeatherAndStressDetailed(root);
    expect(underHook.mode).toBe('git');
    expect(underHook.violations.map(v => v.file).sort()).toEqual(expected);
  });

  it('never reads env.<name> secret files of an unlisted type (env.beta, env.beta.bak), but searches env.*.example templates and env.* code', () => {
    const rels = ['backend/env.beta.example', 'backend/config/env.mjs'];
    const root = makeTree({
      ...Object.fromEntries(rels.map(r => [r, 'weather\n'])),
      'backend/env.beta': 'weather\n',
      'backend/env.beta.bak': 'weather\n',
      'backend/env.test': 'weather\n',
      'backend/env.beta-readiness': 'weather\n',
    });
    expect(
      scanWeatherAndStress(root)
        .map(v => v.file)
        .sort(),
    ).toEqual([...rels].sort());
  });

  it('reports an extensionless file with a NUL byte and still searches its text', () => {
    const root = makeTree({ 'backend/modules/x/use.mjs': "import { x } from './forecast';\n" });
    writeBytes(root, 'backend/modules/x/forecast', '// \u0000\nexport const weather = "rain";\n');
    writeBytes(root, 'backend/modules/x/quietBlob', Buffer.from([0, 1, 2]));
    const detail = scanWeatherAndStressDetailed(root);
    expect(detail.violations.map(v => `${v.file}:${v.line}`).sort()).toEqual([
      'backend/modules/x/forecast:0',
      'backend/modules/x/forecast:2',
      'backend/modules/x/quietBlob:0',
    ]);
    expect(detail.violations.find(v => v.file === 'backend/modules/x/quietBlob').snippet).toContain('NUL byte');
    expect(detail.filesScanned).toBe(1);
  });

  it('in git mode, reports a submodule gitlink and a nested repository instead of dropping them, even under a hook GIT_DIR', () => {
    const root = makeTree({
      'backend/modules/x/a.mjs': 'ok\n',
      'backend/modules/sub/content.mjs': 'export const weather = 1;\n',
      'frontend/src/nested/b.ts': 'export const stress = 1;\n',
    });
    tempGit(root, ['init', '-q']);
    tempGit(path.join(root, 'backend', 'modules', 'sub'), ['init', '-q']);
    tempGit(path.join(root, 'frontend', 'src', 'nested'), ['init', '-q']);
    tempGit(root, ['add', 'backend/modules/x/a.mjs']);
    const commit = '1234567890abcdef1234567890abcdef12345678';
    // A checked-out submodule and one whose folder is absent from the work tree.
    tempGit(root, ['update-index', '--add', '--cacheinfo', `160000,${commit},backend/modules/sub`]);
    tempGit(root, ['update-index', '--add', '--cacheinfo', `160000,${commit},backend/modules/absentSub`]);
    const expected = ['backend/modules/absentSub:0', 'backend/modules/sub:0', 'frontend/src/nested:0'];
    const detail = scanWeatherAndStressDetailed(root);
    expect(detail.mode).toBe('git');
    expect(detail.violations.map(v => `${v.file}:${v.line}`).sort()).toEqual(expected);

    process.env.GIT_DIR = path.resolve(repoRoot, tempGit(repoRoot, ['rev-parse', '--git-dir']).trim());
    const underHook = scanWeatherAndStressDetailed(root);
    expect(underHook.violations.map(v => `${v.file}:${v.line}`).sort()).toEqual(expected);
  });
});
