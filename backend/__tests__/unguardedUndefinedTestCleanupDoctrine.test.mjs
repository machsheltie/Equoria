/**
 * Behaviour of scripts/doctrine-checks/check-no-unguarded-undefined-test-cleanup.mjs
 * (Equoria-bumpp): a test deleteMany/updateMany filtered by a value that can be
 * undefined matches every row in Prisma, so the check must flag it and pass the
 * guarded forms.
 *
 * Plants files in a temporary tree (never in tracked source) and scans it through
 * the check's own scanner. The temp tree is removed in afterEach.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { afterEach, describe, expect, it } from '@jest/globals';
import {
  findUnsafeCleanup,
  scanRepo,
} from '../../scripts/doctrine-checks/check-no-unguarded-undefined-test-cleanup.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const tempRoots = [];

// The planted snippets spell the Prisma calls DEL( and UPD( so this file does not itself
// contain the unsafe pattern the check scans for; real() restores the names.
const real = text => text.replaceAll('.DEL(', '.deleteMany(').replaceAll('.UPD(', '.updateMany(');

function plant(files) {
  const root = mkdtempSync(path.join(tmpdir(), 'equoria-undef-cleanup-'));
  tempRoots.push(root);
  for (const [rel, content] of Object.entries(files)) {
    const full = path.join(root, rel);
    mkdirSync(path.dirname(full), { recursive: true });
    writeFileSync(full, real(content));
  }
  return root;
}

afterEach(() => {
  while (tempRoots.length > 0) {
    rmSync(tempRoots.pop(), { recursive: true, force: true });
  }
});

describe('check-no-unguarded-undefined-test-cleanup', () => {
  it('flags an optional-chained id used as a deleteMany filter', () => {
    const hits = findUnsafeCleanup(
      real('afterAll(async () => {\n  await prisma.user.DEL({ where: { id: entrant?.id } });\n});\n'),
    );
    expect(hits).toHaveLength(1);
    expect(hits[0].line).toBe(2);
  });

  it('flags an optional chain in a multi-line updateMany where and in an in-array', () => {
    const src = [
      'afterAll(async () => {',
      '  await prisma.horse.UPD({',
      '    where: {',
      '      userId: owner?.id,',
      '    },',
      '    data: { name: x?.name },',
      '  });',
      '  await prisma.horse.DEL({ where: { id: { in: [a?.id, b?.id] } } });',
      '});',
    ].join('\n');
    expect(findUnsafeCleanup(real(src)).map(h => h.line)).toEqual([2, 8]);
  });

  it('flags a variable declared with no value used as the filter in afterAll', () => {
    const src = [
      'let userId;',
      'beforeAll(async () => { userId = (await make()).id; });',
      'afterAll(async () => {',
      '  await prisma.user.DEL({ where: { id: userId } });',
      '});',
    ].join('\n');
    expect(findUnsafeCleanup(real(src))).toHaveLength(1);
  });

  it('passes the guarded forms', () => {
    const src = [
      'let userId;',
      'let suiteStart;',
      'beforeAll(() => { suiteStart = new Date(); });',
      'afterAll(async () => {',
      "  await prisma.user.DEL({ where: { id: entrant?.id ?? 'none' } });",
      '  await prisma.horse.DEL({ where: { id: horse?.id ?? -1 } });',
      '  await prisma.horse.DEL({ where: { id: { in: [a?.id, b?.id].filter(Boolean) } } });',
      '  if (entrant) {',
      '    await prisma.user.DEL({ where: { id: entrant.id } });',
      '  }',
      '  await prisma.user.DEL({ where: { id: { in: ids } } });',
      '  await prisma.auditLog.DEL({ where: { createdAt: { gte: suiteStart } } });',
      '  await prisma.user.DEL({ where: { id: requireFixtureId(user?.id, "user") } });',
      '  await (userId ? prisma.user.DEL({ where: { id: userId } }) : null);',
      '});',
    ].join('\n');
    expect(findUnsafeCleanup(real(src))).toEqual([]);
  });

  it('scans a planted tree: bad file reported, guarded file clean, non-test file ignored', () => {
    const root = plant({
      'backend/__tests__/bad.test.mjs': 'afterAll(async () => { await prisma.user.DEL({ where: { id: u?.id } }); });\n',
      'backend/__tests__/good.test.mjs':
        "afterAll(async () => { await prisma.user.DEL({ where: { id: u?.id ?? 'none' } }); });\n",
      'backend/services/notATest.mjs': 'await prisma.user.DEL({ where: { id: u?.id } });\n',
    });
    const { scanned, violations } = scanRepo(root);
    expect(scanned).toBe(2);
    expect(violations.map(v => v.file)).toEqual(['backend/__tests__/bad.test.mjs']);
  });

  it('passes on the real repository tree through the CLI', () => {
    const run = spawnSync(
      process.execPath,
      [path.join(repoRoot, 'scripts', 'doctrine-checks', 'check-no-unguarded-undefined-test-cleanup.mjs')],
      { cwd: repoRoot, encoding: 'utf8' },
    );
    expect(run.stderr).toBe('');
    expect(run.status).toBe(0);
  });
});
