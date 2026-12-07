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

afterEach(() => {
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

  it('scans .cts, .less, .env.example and extensionless files, never real .env files, and skips binary data', () => {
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
    expect(
      scanWeatherAndStress(root)
        .map(v => v.file)
        .sort(),
    ).toEqual([...rels].sort());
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
});
