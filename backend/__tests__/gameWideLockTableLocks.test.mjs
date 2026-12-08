/**
 * The game-wide lock doctrine check, rule 7 (Equoria-ngxha): a test file that
 * issues a table-level lock statement, itself or through a module it imports,
 * holds the game-wide suite lock exclusive.
 *
 * Why: a table lock (CREATE TRIGGER, ALTER TABLE, LOCK TABLE, ...) queues
 * behind any transaction that has written the table, and every later write to
 * that table queues behind it. On CI's other worker the held transaction is
 * another file's row-lock barrier racer, and that file then counts its own
 * next write as queued behind its barrier though it waits on nothing the
 * barrier holds (Equoria-kly8b, CI run 48014763289).
 *
 * The planted cases write a throwaway tree in an OS temp directory (never
 * inside the repo) and remove it afterwards. Reads files only, so it opts out
 * of the lock.
 *
 * @gameWideLock none
 */

import { describe, it, expect, afterEach } from '@jest/globals';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  findTableLockStatements,
  loadAllowlist,
  scanGameWideLock,
} from '../../scripts/doctrine-checks/check-game-wide-lock-exclusive.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const noAllowlist = { calls: [], exclusive: [] };
const tempRoots = [];

const exclusiveHeader = '/**\n * Injects a failure with a trigger.\n *\n * @gameWideLock exclusive\n */\n';
const noneHeader = '/**\n * Reads files only.\n *\n * @gameWideLock none\n */\n';

function makeTempTree(files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gameWideLockTableLocks-'));
  tempRoots.push(root);
  for (const [rel, content] of Object.entries(files)) {
    const full = path.join(root, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content);
  }
  return root;
}

const kinds = result => result.violations.map(v => `${v.file}:${v.line} ${v.kind}`);

const triggerBody = [
  "it('fails the write', async () => {",
  '  await prisma.$executeRawUnsafe(`CREATE TRIGGER failShows BEFORE UPDATE ON shows FOR EACH ROW EXECUTE FUNCTION failShows()`);',
  '  await prisma.$executeRawUnsafe(`DROP TRIGGER IF EXISTS failShows ON shows`);',
  '});',
  '',
].join('\n');

afterEach(() => {
  while (tempRoots.length > 0) {
    fs.rmSync(tempRoots.pop(), { recursive: true, force: true });
  }
});

describe('game-wide lock doctrine check, rule 7: table-lock statements (Equoria-ngxha)', () => {
  it('fails a shared file that creates a trigger, and passes it once it is exclusive', () => {
    const shared = makeTempTree({ 'backend/__tests__/trigger.test.mjs': triggerBody });
    const result = scanGameWideLock(shared, noAllowlist);
    expect(kinds(result)).toEqual(['backend/__tests__/trigger.test.mjs:2 tableLockWithoutExclusive']);
    expect(result.violations[0].message).toContain('issues CREATE TRIGGER');
    expect(result.violations[0].message).toContain('@gameWideLock exclusive');

    // Exclusive for the table lock alone: no all-row job, and rule 2 does not
    // call it exclusive for nothing.
    const exclusive = makeTempTree({ 'backend/__tests__/trigger.test.mjs': `${exclusiveHeader}${triggerBody}` });
    const passed = scanGameWideLock(exclusive, noAllowlist);
    expect(kinds(passed)).toEqual([]);
    expect(passed.files).toEqual([
      expect.objectContaining({
        file: 'backend/__tests__/trigger.test.mjs',
        mode: 'exclusive',
        tableLock: expect.objectContaining({ statement: 'CREATE TRIGGER' }),
      }),
    ]);
  });

  it('follows the import closure: a script or helper the file imports that locks a table', () => {
    const root = makeTempTree({
      'backend/scripts/rebuildTotals.mjs': [
        "import prisma from '../../packages/database/prismaClient.mjs';",
        'export async function rebuildTotals() {',
        '  return prisma.$transaction(async tx => {',
        '    await tx.$executeRaw`LOCK TABLE "monthlyTotals" IN SHARE ROW EXCLUSIVE MODE`;',
        '  });',
        '}',
        '',
      ].join('\n'),
      'backend/__tests__/helpers/totalsHelper.mjs':
        "export { rebuildTotals } from '../../scripts/rebuildTotals.mjs';\n",
      'backend/__tests__/direct.test.mjs':
        "import { rebuildTotals } from '../scripts/rebuildTotals.mjs';\nit('rebuilds', () => rebuildTotals());\n",
      'backend/__tests__/viaHelper.test.mjs':
        "import { rebuildTotals } from './helpers/totalsHelper.mjs';\nit('rebuilds', () => rebuildTotals());\n",
      'backend/__tests__/unrelated.test.mjs': "import x from './helpers/other.mjs';\nit('reads', () => x);\n",
      'backend/__tests__/helpers/other.mjs': 'export default 1;\n',
    });
    const result = scanGameWideLock(root, noAllowlist);
    expect(kinds(result)).toEqual([
      'backend/__tests__/direct.test.mjs:1 tableLockWithoutExclusive',
      'backend/__tests__/viaHelper.test.mjs:1 tableLockWithoutExclusive',
    ]);
    expect(result.violations[1].message).toContain(
      'backend/__tests__/viaHelper.test.mjs -> backend/__tests__/helpers/totalsHelper.mjs -> backend/scripts/rebuildTotals.mjs:4',
    );
    expect(result.violations[1].message).toContain('issues LOCK TABLE');
  });

  it('reads every table-lock form, and none of the look-alikes', () => {
    const locking = [
      'CREATE TRIGGER t BEFORE INSERT ON horses FOR EACH ROW EXECUTE FUNCTION f()',
      'create or replace constraint trigger t after insert on horses',
      'DROP TRIGGER IF EXISTS t ON horses',
      'CREATE RULE r AS ON INSERT TO horses DO INSTEAD NOTHING',
      'DROP RULE r ON horses',
      'ALTER TABLE horses ADD CONSTRAINT c CHECK (id <> 1) NOT VALID',
      'alter table horses disable trigger all',
      'ALTER INDEX horsesNameIdx RENAME TO horsesNameIndex',
      'ALTER MATERIALIZED VIEW standings RENAME TO standingsView',
      'LOCK TABLE "competition_results" IN ACCESS EXCLUSIVE MODE',
      'LOCK "shows" IN SHARE MODE',
      'lock only shows, horses in row exclusive mode',
      'TRUNCATE TABLE horses',
      'TRUNCATE "horses" CASCADE',
      'CREATE INDEX horsesNameIdx ON horses (name)',
      'CREATE UNIQUE INDEX horsesTagIdx ON horses (tag)',
      'DROP INDEX horsesNameIdx',
      'REINDEX TABLE horses',
      'CLUSTER horses USING horsesNameIdx;',
      'VACUUM FULL horses',
      'VACUUM (FULL, ANALYZE) horses',
      'REFRESH MATERIALIZED VIEW standings',
      'CREATE TABLE plantedFk (horseId int REFERENCES horses(id))',
      'DROP TABLE plantedFk',
    ];
    for (const sql of locking) {
      const found = findTableLockStatements(`await prisma.$executeRawUnsafe(\`${sql}\`);\n`);
      expect({ sql, count: found.length }).toEqual({ sql, count: 1 });
    }

    const notLocking = [
      'SELECT id FROM horses WHERE id = 1 FOR UPDATE',
      'CREATE TEMP TABLE scratch (id int)',
      'ANALYZE horses',
      'CREATE FUNCTION f() RETURNS trigger AS $$ BEGIN RETURN NEW; END $$ LANGUAGE plpgsql',
      'does not truncate the name',
      'runs in cluster mode',
      'CLUSTER_ENABLED',
    ];
    for (const text of notLocking) {
      const found = findTableLockStatements(`const text = '${text}';\n`);
      expect({ text, found }).toEqual({ text, found: [] });
    }
  });

  // Codex REVISE at 34eb28032: PostgreSQL's LOCK takes neither TABLE nor an IN
  // ... MODE clause (`LOCK [ TABLE ] [ ONLY ] name [ * ] [, ...] [ IN lockmode
  // MODE ] [ NOWAIT ]`) and then defaults to ACCESS EXCLUSIVE, so the bare
  // forms lock the table too.
  it('reads every PostgreSQL LOCK form where a statement starts, in every raw-SQL wrapper', () => {
    const locking = [
      ['bare name, $executeRawUnsafe template', 'await prisma.$executeRawUnsafe(`LOCK shows`);', 'LOCK shows'],
      ['bare name, $executeRaw tagged', 'await tx.$executeRaw`LOCK shows`;', 'LOCK shows'],
      ['ONLY, lower case, $queryRaw tagged', 'await tx.$queryRaw`lock only shows`;', 'lock only shows'],
      ['descendants star, single-quoted', "await tx.$executeRawUnsafe('LOCK shows *');", 'LOCK shows *'],
      ['two tables, double-quoted', 'await tx.$executeRawUnsafe("LOCK shows, horses");', 'LOCK shows, horses'],
      [
        'schema-qualified quoted name',
        'await tx.$executeRaw`LOCK public."competition_results"`;',
        'LOCK public."competition_results"',
      ],
      ['quoted name with NOWAIT', 'await tx.$executeRawUnsafe(\'LOCK "shows" NOWAIT\');', 'LOCK "shows" NOWAIT'],
      ['escaped quotes in a JS string', 'await tx.$executeRawUnsafe("LOCK \\"shows\\"");', 'LOCK \\"shows\\"'],
      [
        'spread over lines, mixed case, ONLY and star in a list',
        'await tx.$executeRaw`\n  Lock\n    ONLY shows *,\n    horses\n`;',
        'Lock ONLY shows *, horses',
      ],
      ['after another statement', 'await tx.$executeRawUnsafe(`BEGIN; LOCK shows; COMMIT`);', 'LOCK shows'],
      [
        'inside a DO block, with a mode',
        'await tx.$executeRawUnsafe(`DO $$ BEGIN LOCK shows IN ACCESS EXCLUSIVE MODE; END $$`);',
        'LOCK shows IN ACCESS EXCLUSIVE MODE',
      ],
      ['interpolated name', 'await tx.$executeRaw`LOCK ${Prisma.raw(tableName)}`;', 'LOCK ${Prisma.raw(tableName)}'],
      ['after an escaped newline', "await tx.$executeRawUnsafe('SELECT 1;\\nLOCK shows');", 'LOCK shows'],
      [
        'mode and NOWAIT, tab separated',
        'await tx.$executeRawUnsafe(`LOCK\tshows in share row exclusive mode nowait`);',
        'LOCK shows in share row exclusive mode nowait',
      ],
      ['a SQL string held in a constant', "const lockSql = 'LOCK horses';", 'LOCK horses'],
    ];
    for (const [form, source, statement] of locking) {
      const found = findTableLockStatements(`${source}\n`).map(s => s.statement);
      expect({ form, found }).toEqual({ form, found: [statement] });
    }

    const notLocking = [
      ['an identifier', 'const lockHorse = async id => lockRow(id);'],
      ['an advisory lock call', 'await tx.$queryRaw`SELECT pg_advisory_xact_lock(${key})`;'],
      ['a snake_case word', "const advisory_lock = 'advisory_lock';"],
      ['a row lock', 'await tx.$queryRaw`SELECT * FROM shows WHERE id = 1 FOR UPDATE`;'],
      ['SKIP LOCKED', 'await tx.$queryRaw`SELECT id FROM shows FOR UPDATE SKIP LOCKED`;'],
      ['prose mid-title', "it('takes the lock shows hold during settlement', () => {});"],
      ['prose at the start of a title', "it('lock shows the horse row', () => {});"],
      ['prose in a message', "throw new Error('Could not lock the row');"],
      ['a block comment', '/* LOCK shows; */'],
      ['a lock helper call', "await gameWideLock.acquire('shows');"],
    ];
    for (const [form, source] of notLocking) {
      const found = findTableLockStatements(`${source}\n`);
      expect({ form, found }).toEqual({ form, found: [] });
    }
  });

  it('fails a shared file that takes a bare LOCK, and passes it once it is exclusive', () => {
    const body = "it('waits', async () => {\n  await tx.$executeRaw`LOCK shows`;\n});\n";
    const shared = makeTempTree({ 'backend/__tests__/bareLock.test.mjs': body });
    const result = scanGameWideLock(shared, noAllowlist);
    expect(kinds(result)).toEqual(['backend/__tests__/bareLock.test.mjs:2 tableLockWithoutExclusive']);
    expect(result.violations[0].message).toContain('issues LOCK shows');

    const exclusive = makeTempTree({ 'backend/__tests__/bareLock.test.mjs': `${exclusiveHeader}${body}` });
    expect(kinds(scanGameWideLock(exclusive, noAllowlist))).toEqual([]);
  });

  it('does not count a statement in a comment, and holds a none file to rule 6 instead', () => {
    const root = makeTempTree({
      'backend/__tests__/commented.test.mjs':
        "// CREATE TRIGGER failShows BEFORE UPDATE ON shows\n/* LOCK TABLE shows */\nit('reads', () => {});\n",
      'backend/__tests__/planted.test.mjs': `${noneHeader}const planted = 'ALTER TABLE horses ADD CONSTRAINT c CHECK (id <> 1)';\n`,
    });
    expect(kinds(scanGameWideLock(root, noAllowlist))).toEqual([]);
  });

  it('skips a pinned payload line, once per pin, and fails a pin that matches nothing', () => {
    const payload = 'const payload = "\'; DROP TABLE users; --";';
    const root = makeTempTree({
      'backend/__tests__/injection.test.mjs': `${payload}\nit('refuses', () => payload);\n`,
      'backend/__tests__/twice.test.mjs': `${payload}\n${payload}\n`,
    });
    const pins = [
      { file: 'backend/__tests__/injection.test.mjs', texts: [payload], reason: 'planted payload' },
      { file: 'backend/__tests__/twice.test.mjs', texts: [payload], reason: 'pins one line of two' },
      { file: 'backend/__tests__/gone.test.mjs', texts: ['DROP TABLE gone;'], reason: 'stale' },
    ];
    expect(kinds(scanGameWideLock(root, { ...noAllowlist, tableLockText: pins }))).toEqual([
      'backend/__tests__/twice.test.mjs:2 tableLockWithoutExclusive',
      'backend/__tests__/gone.test.mjs:0 staleAllowlist',
    ]);
  });

  it('refuses a tableLockTextNotExecuted entry without its pinned texts or a reason', () => {
    const write = entry => {
      const root = makeTempTree({ 'allowlist.json': JSON.stringify({ tableLockTextNotExecuted: [entry] }) });
      return path.join(root, 'allowlist.json');
    };
    expect(() => loadAllowlist(write({ file: 'backend/__tests__/a.test.mjs', reason: 'no texts' }))).toThrow(
      /tableLockTextNotExecuted/,
    );
    expect(() => loadAllowlist(write({ file: 'backend/__tests__/a.test.mjs', texts: ['DROP TABLE x;'] }))).toThrow(
      /tableLockTextNotExecuted/,
    );
    expect(() =>
      loadAllowlist(write({ file: 'backend/__tests__/a.test.mjs', texts: [' DROP TABLE x;'], reason: 'untrimmed' })),
    ).toThrow(/tableLockTextNotExecuted/);
  });

  it('marks the real table-locking suites exclusive for their table lock', () => {
    const { violations, files } = scanGameWideLock(repoRoot);
    expect(violations).toEqual([]);
    const locking = files.filter(f => f.tableLock).map(f => [f.file, f.mode]);
    // Every file the check finds issuing a table lock holds the lock exclusive
    // (the clean scan above), and the suites Equoria-kly8b named are among them.
    for (const file of [
      'backend/modules/competition/__tests__/conformationShowSettlementServerAuthoritative.integration.test.mjs',
      'backend/modules/competition/__tests__/unknownShowTypeCounterFailSoft.integration.test.mjs',
      'backend/modules/competition/__tests__/showControllerErrorCodes.integration.test.mjs',
      'backend/modules/admin/__tests__/adminSetHorseAge.integration.test.mjs',
      'backend/modules/breeding/__tests__/typedNotFound404.integration.test.mjs',
      'backend/modules/staff/__tests__/staffCheckinMfaSecurityState.integration.test.mjs',
      'backend/modules/training/__tests__/eagerLearnerTraining.integration.test.mjs',
      'backend/modules/training/__tests__/focusedTraining.integration.test.mjs',
      'backend/modules/training/__tests__/trainingAtomicWrites.integration.test.mjs',
      'backend/__tests__/backfillLeaderboardMonthlyTotalsLiveGuard.integration.test.mjs',
      'backend/modules/competition/__tests__/leaderboardMonthlyTotalsSettlement.integration.test.mjs',
      'backend/__tests__/soldHorseLeaderboardsStayWithEntrant.integration.test.mjs',
    ]) {
      expect(locking).toContainEqual([file, 'exclusive']);
    }
    expect(locking.every(([, mode]) => mode === 'exclusive')).toBe(true);
  });
});
