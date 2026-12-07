/**
 * The retirement-schedule leak doctrine check guards a rider's hidden retirement
 * age (owner ruling 2026-10-23, Equoria-or2ua; Equoria-mt4f9).
 *
 * The clean-tree case scans the real repository. The planted cases write a
 * throwaway `backend/` tree in an OS temp directory (never inside the repo) and
 * remove it afterwards, so no tracked source is mutated.
 */

import { describe, it, expect, afterEach } from '@jest/globals';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  scanRetirementScheduleLeaks,
  riderOwnerFiles,
  riderRawTableExemptFiles,
  stripLineComment,
  stripComments,
  stripCommentsLineByLine,
} from '../../scripts/doctrine-checks/check-no-retirement-schedule-leak.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const tempRoots = [];

function makeTempTree(files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'riderRetirementLeak-'));
  tempRoots.push(root);
  for (const [rel, content] of Object.entries(files)) {
    const full = path.join(root, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content);
  }
  return root;
}

afterEach(() => {
  while (tempRoots.length > 0) {
    fs.rmSync(tempRoots.pop(), { recursive: true, force: true });
  }
  expect(tempRoots).toHaveLength(0);
});

describe('retirement-schedule leak check: rider relation (Equoria-mt4f9)', () => {
  it('passes on the clean repository tree', () => {
    expect(scanRetirementScheduleLeaks(repoRoot)).toEqual([]);
  });

  it('fails on a riderRetirementSchedule include planted in a player-facing controller', () => {
    const root = makeTempTree({
      'backend/modules/riders/controllers/riderLeakController.mjs':
        'export const roster = (prisma) => prisma.rider.findMany({ include: { riderRetirementSchedule: true } });\n',
    });
    const violations = scanRetirementScheduleLeaks(root);
    expect(violations).toHaveLength(1);
    expect(violations[0]).toMatchObject({
      kind: 'rider-schedule',
      file: 'backend/modules/riders/controllers/riderLeakController.mjs',
      line: 1,
    });
  });

  it('fails on a direct delegate read of the relation table from another module', () => {
    const root = makeTempTree({
      'backend/modules/horses/services/horseLeak.mjs':
        'export const peek = (tx, riderId) => tx.riderRetirementSchedule.findUnique({ where: { riderId } });\n',
    });
    expect(scanRetirementScheduleLeaks(root).map(v => v.kind)).toEqual(['rider-schedule']);
  });

  it('allows the three rider owner files, tests, comments and service import paths', () => {
    const owned = Object.fromEntries(
      [...riderOwnerFiles].map(rel => [rel, 'export const q = { riderRetirementSchedule: { isNot: null } };\n']),
    );
    const root = makeTempTree({
      ...owned,
      'backend/modules/riders/controllers/riderOk.mjs':
        "import { riderAgeYears } from '../services/riderRetirementScheduleService.mjs';\n// riderRetirementSchedule is hidden\n/* riderRetirementSchedule */\nexport const a = riderAgeYears;\n",
      'backend/modules/riders/__tests__/riderLeak.test.mjs':
        'export const t = { include: { riderRetirementSchedule: true } };\n',
    });
    expect(scanRetirementScheduleLeaks(root)).toEqual([]);
  });

  it('fails on a rider include planted in the groom schedule module, which is not a rider owner', () => {
    const groomModule = 'backend/modules/grooms/services/groomRetirementScheduleService.mjs';
    const root = makeTempTree({
      [groomModule]:
        'export const riderInfo = (p, id) => p.rider.findUnique({ where: { id }, include: { riderRetirementSchedule: true } });\n',
    });
    expect(scanRetirementScheduleLeaks(root)).toMatchObject([{ kind: 'rider-schedule', file: groomModule, line: 1 }]);
  });

  it('still lets the groom schedule module declare its own schedule API', () => {
    const root = makeTempTree({
      'backend/modules/grooms/services/groomRetirementScheduleService.mjs':
        'export function drawRetirementAge() { return 1; }\nexport const q = { retirementSchedule: true };\n',
    });
    expect(scanRetirementScheduleLeaks(root)).toEqual([]);
  });

  it('fails on raw SQL naming the rider schedule table outside the owners', () => {
    const file = 'backend/modules/riders/controllers/riderRawLeak.mjs';
    const root = makeTempTree({
      [file]: 'export const q = p => p.$queryRaw`SELECT s."retirementAge" FROM rider_retirement_schedules s`;\n',
    });
    expect(scanRetirementScheduleLeaks(root)).toMatchObject([{ kind: 'rider-schedule-table', file, line: 1 }]);
  });

  it('exempts the time-back undo by full path only, and the rider owners for the raw table', () => {
    const sql = 'export const q = "UPDATE rider_retirement_schedules SET x = NULL";\n';
    // Equoria-w4ep5 fix round 1: the time-back file is exempt only on its rule's
    // exact `table:` line, so that is what it plants (the SQL line is now flagged there).
    const ruleLine = "export const rules = [\n  {\n    table: 'rider_retirement_schedules',\n  },\n];\n";
    expect([...riderRawTableExemptFiles]).toEqual(['backend/modules/staff/services/timeBackRules.mjs']);
    const allowed = makeTempTree({
      'backend/modules/staff/services/timeBackRules.mjs': ruleLine,
      'backend/modules/riders/services/riderRetirementBackfillService.mjs': sql,
    });
    expect(scanRetirementScheduleLeaks(allowed)).toEqual([]);
    const sameBasename = makeTempTree({ 'backend/utils/timeBackRules.mjs': sql });
    expect(scanRetirementScheduleLeaks(sameBasename).map(v => v.kind)).toEqual(['rider-schedule-table']);
    const sameBasenameRule = makeTempTree({ 'backend/utils/timeBackRules.mjs': ruleLine });
    expect(scanRetirementScheduleLeaks(sameBasenameRule).map(v => [v.kind, v.line])).toEqual([
      ['rider-schedule-table', 3],
    ]);
  });

  it('does not let a // inside a string literal hide a leak later on the line', () => {
    const root = makeTempTree({
      'backend/modules/riders/controllers/riderSlashLeak.mjs':
        "export const q = p => p.rider.findMany({ where: { u: 'http://x' }, include: { riderRetirementSchedule: true } });\n",
    });
    expect(scanRetirementScheduleLeaks(root).map(v => v.kind)).toEqual(['rider-schedule']);
  });

  it('stripLineComment cuts a real trailing comment but keeps code after a quoted //', () => {
    expect(stripLineComment('const a = 1; // riderRetirementSchedule')).toBe('const a = 1; ');
    expect(stripLineComment("const u = 'http://x'; const b = 2;")).toBe("const u = 'http://x'; const b = 2;");
    expect(stripLineComment("const u = 'a\\'//'; // note")).toBe("const u = 'a\\'//'; ");
  });
});

describe('retirement-schedule leak check: comment stripping and exemptions (Equoria-w4ep5)', () => {
  const riderLeakLine = 'export const q = { include: { riderRetirementSchedule: true } };';
  const controller = 'backend/modules/riders/controllers/riderStripLeak.mjs';

  it('does not let a // inside a regex literal hide a leak on the same line', () => {
    const root = makeTempTree({
      [controller]:
        "export const f = s => s.replace(/\\/\\//g, ''), q = { include: { riderRetirementSchedule: true } };\n",
    });
    expect(scanRetirementScheduleLeaks(root)).toMatchObject([{ kind: 'rider-schedule', file: controller, line: 1 }]);
  });
  it('strips a real trailing comment after a quote inside a regex literal; the scan keeps the old over-report', () => {
    expect(stripLineComment("const r = /'/; // note")).toBe("const r = /'/; ");
    expect(stripComments("const r = /'/; // riderRetirementSchedule\nconst s = 1;\n")).toBe(
      "const r = /'/; \nconst s = 1;\n",
    );
    // Fix round 1: a line is checked against the pre-w4ep5 strip too, which reads
    // the `'` as a string opener, so the comment is still reported, as it was before.
    const root = makeTempTree({
      [controller]: "export const r = /'/; // riderRetirementSchedule is hidden\n",
    });
    expect(scanRetirementScheduleLeaks(root)).toMatchObject([{ kind: 'rider-schedule', file: controller, line: 1 }]);
  });

  it('does not let a /* inside a regex character class open a block comment', () => {
    const root = makeTempTree({
      [controller]: `export const r = /[/*]/;\n${riderLeakLine}\nexport const z = 1; /* end */\n`,
    });
    expect(scanRetirementScheduleLeaks(root)).toMatchObject([{ kind: 'rider-schedule', line: 2 }]);
  });

  it('still reads division and a following comment correctly', () => {
    expect(stripLineComment('const h = total / 2; // riderRetirementSchedule')).toBe('const h = total / 2; ');
    expect(stripLineComment('const h = (a + b) / c / d; // note')).toBe('const h = (a + b) / c / d; ');
    expect(stripLineComment('const r = x.split(/,/); // note')).toBe('const r = x.split(/,/); ');
    const root = makeTempTree({
      [controller]: 'export const h = (a, b) => a / b; // riderRetirementSchedule in a comment\n',
    });
    expect(scanRetirementScheduleLeaks(root)).toEqual([]);
  });

  it('matches the raw table name case-insensitively', () => {
    const upper = 'backend/modules/riders/controllers/riderUpperTable.mjs';
    const mixed = 'backend/modules/riders/controllers/riderMixedTable.mjs';
    const root = makeTempTree({
      [upper]: 'export const q = p => p.$queryRaw`SELECT 1 FROM RIDER_RETIREMENT_SCHEDULES`;\n',
      [mixed]: 'export const q = "SELECT 1 FROM Rider_Retirement_Schedules";\n',
    });
    expect(scanRetirementScheduleLeaks(root).map(v => [v.kind, v.file])).toEqual(
      expect.arrayContaining([
        ['rider-schedule-table', upper],
        ['rider-schedule-table', mixed],
      ]),
    );
  });

  it('does not let a quoted /* hide the lines after it up to the next */', () => {
    const root = makeTempTree({
      [controller]: `export const g = 'dir/*';\n${riderLeakLine}\nexport const h = '*/';\n`,
    });
    expect(scanRetirementScheduleLeaks(root)).toMatchObject([{ kind: 'rider-schedule', line: 2 }]);
  });

  it('does not let a /* in a double-quoted or template string hide later lines', () => {
    const root = makeTempTree({
      [controller]: `export const g = ["src/**/*.mjs", \`lib/*\`];\n${riderLeakLine}\nexport const h = "*/";\n`,
    });
    expect(scanRetirementScheduleLeaks(root)).toMatchObject([{ kind: 'rider-schedule', line: 2 }]);
  });

  it('still strips a real block comment, including one that mentions a quote', () => {
    const root = makeTempTree({
      [controller]:
        '/* it\'s riderRetirementSchedule */\n/*\n * "riderRetirementSchedule"\n */\nexport const ok = 1;\n',
    });
    expect(scanRetirementScheduleLeaks(root)).toEqual([]);
  });

  it("checks every other pattern in the time-back file; only its one `table: 'rider_retirement_schedules',` line is exempt", () => {
    const timeBack = 'backend/modules/staff/services/timeBackRules.mjs';
    const root = makeTempTree({
      [timeBack]: [
        'export const a = { include: { riderRetirementSchedule: true } };',
        'export const b = { include: { retirementSchedule: true } };',
        "import { ensureRetirementSchedule } from './x.mjs';",
        'export { drawRetirementAge } from "./y.mjs";',
        'export const c = "UPDATE rider_retirement_schedules SET \\"noticeSentAt\\" = NULL";',
        'export const d = "SELECT \\"retirementAge\\" FROM rider_retirement_schedules";',
        "    table: 'rider_retirement_schedules',",
        '',
      ].join('\n'),
    });
    expect(scanRetirementScheduleLeaks(root).map(v => [v.kind, v.line])).toEqual([
      ['rider-schedule', 1],
      ['include-key', 2],
      ['schedule-api', 3],
      ['re-export', 4],
      ['rider-schedule-table', 5],
      ['rider-schedule-table', 6],
      ['rider-schedule-age', 6],
    ]);
  });
});

describe('retirement-schedule leak check: time-back exemption is one exact line (Equoria-w4ep5 fix round 1)', () => {
  const timeBack = 'backend/modules/staff/services/timeBackRules.mjs';
  const noticeRule = [
    '  {',
    "    key: 'RiderRetirementSchedule.noticeSentAt',",
    "    table: 'rider_retirement_schedules',",
    "    column: 'noticeSentAt',",
    "    id: 'riderId',",
    '  },',
  ];
  const plant = extra =>
    makeTempTree({ [timeBack]: ['export const rules = [', ...noticeRule, '];', ...extra, ''].join('\n') });
  const kindsAndLines = root => scanRetirementScheduleLeaks(root).map(v => [v.kind, v.line]);

  it('passes the real rule shape, whose table line appears once', () => {
    expect(kindsAndLines(plant([]))).toEqual([]);
  });

  it('fails on SELECT * from the table in the time-back file', () => {
    expect(
      kindsAndLines(plant(['export const q = p => p.$queryRaw`SELECT * FROM rider_retirement_schedules`;'])),
    ).toEqual([['rider-schedule-table', 9]]);
  });

  it('fails on an UPDATE ... RETURNING * of the table in the time-back file', () => {
    expect(
      kindsAndLines(
        plant([
          'export const q = p => p.$queryRaw`UPDATE rider_retirement_schedules SET "noticeSentAt" = NULL RETURNING *`;',
        ]),
      ),
    ).toEqual([['rider-schedule-table', 9]]);
  });

  it('fails on multi-line SQL in the time-back file, both on the age line and on the table line', () => {
    expect(
      kindsAndLines(
        plant(['export const q = p => p.$queryRaw`SELECT "retirementAge"', '  FROM rider_retirement_schedules`;']),
      ),
    ).toEqual([
      ['rider-schedule-age', 9],
      ['rider-schedule-table', 10],
    ]);
  });

  it('fails on a new multi-line rule for the table that copies retirementAge', () => {
    const ageRule = [
      'export const more = [',
      '  {',
      "    key: 'RiderRetirementSchedule.retirementAge',",
      "    table: 'rider_retirement_schedules',",
      "    column: 'retirementAge',",
      "    id: 'riderId',",
      '  },',
      '];',
    ];
    expect(kindsAndLines(plant(ageRule))).toEqual([
      ['rider-schedule-age', 11],
      ['rider-schedule-table', 12],
      ['rider-schedule-age', 13],
    ]);
  });

  it('fails on a second rule line for the table even when it names another column', () => {
    expect(kindsAndLines(plant(["    table: 'rider_retirement_schedules',"]))).toEqual([['rider-schedule-table', 9]]);
  });
});

describe('retirement-schedule leak check: a wrong regex guess never blinds more than the old strip (Equoria-w4ep5 fix round 1)', () => {
  const controller = 'backend/modules/riders/controllers/riderGuessLeak.mjs';
  const leakLines = [
    'export const a = 1;',
    'export const q = p => p.rider.findMany({ include: { riderRetirementSchedule: true } });',
    'export const r = p => p.$queryRaw`SELECT * FROM rider_retirement_schedules`;',
    'export const s = { retirementSchedule: true };',
  ];

  it('catches leaks after a keyword-named property divided, o.in / 2, followed by a glob template', () => {
    const root = makeTempTree({
      [controller]: [
        'export const ratio = (o, dir) => o.in / 2 + `/${dir}`;',
        'export const glob = dir => `${dir}/*.mjs`;',
        ...leakLines,
        '',
      ].join('\n'),
    });
    expect(scanRetirementScheduleLeaks(root).map(v => [v.kind, v.line])).toEqual([
      ['rider-schedule', 4],
      ['rider-schedule-table', 5],
      ['include-key', 6],
    ]);
  });

  it('catches leaks after a regex holding a backtick right after the ) of an if head', () => {
    const root = makeTempTree({
      [controller]: [
        'export const t = (ok, s) => { if (ok) /`/.test(s); };',
        'export const glob = dir => `${dir}/*.mjs`;',
        ...leakLines,
        '',
      ].join('\n'),
    });
    expect(scanRetirementScheduleLeaks(root).map(v => [v.kind, v.line])).toEqual([
      ['rider-schedule', 4],
      ['rider-schedule-table', 5],
      ['include-key', 6],
    ]);
  });

  it('catches leaks the whole-file strip alone misses (a++ / 2 read as a regex), through the old per-line strip', () => {
    const source = [
      'export const f = (a, d) => a++ / 2 + `/${d}`;',
      'export const glob = d => `${d}/*.mjs`;',
      ...leakLines,
      '',
    ].join('\n');
    // The whole-file strip on its own loses lines 3-6 here ...
    expect(stripComments(source).split('\n').slice(2, 6).join('').trim()).toBe('');
    // ... and the pre-w4ep5 per-line strip keeps them, so the scan still reports them.
    expect(stripCommentsLineByLine(source)[3]).toContain('riderRetirementSchedule');
    const root = makeTempTree({ [controller]: source });
    expect(scanRetirementScheduleLeaks(root).map(v => [v.kind, v.line])).toEqual([
      ['rider-schedule', 4],
      ['rider-schedule-table', 5],
      ['include-key', 6],
    ]);
  });

  it('reads a regex after the ) of an if head when its character class holds // or /*', () => {
    const root = makeTempTree({
      [controller]: [
        'export const u = (ok, s) => { if (ok) /[//]/.test(s) && { riderRetirementSchedule: 1 }; };',
        'export const v = (ok, s) => { if (ok) /[/*]/.test(s); };',
        ...leakLines,
        'export const w = 1; /* end */',
        '',
      ].join('\n'),
    });
    expect(scanRetirementScheduleLeaks(root).map(v => [v.kind, v.line])).toEqual([
      ['rider-schedule', 1],
      ['rider-schedule', 4],
      ['rider-schedule-table', 5],
      ['include-key', 6],
    ]);
  });
});
