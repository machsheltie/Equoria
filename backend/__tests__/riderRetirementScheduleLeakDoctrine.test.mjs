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
    expect([...riderRawTableExemptFiles]).toEqual(['backend/modules/staff/services/timeBackRules.mjs']);
    const allowed = makeTempTree({
      'backend/modules/staff/services/timeBackRules.mjs': sql,
      'backend/modules/riders/services/riderRetirementBackfillService.mjs': sql,
    });
    expect(scanRetirementScheduleLeaks(allowed)).toEqual([]);
    const sameBasename = makeTempTree({ 'backend/utils/timeBackRules.mjs': sql });
    expect(scanRetirementScheduleLeaks(sameBasename).map(v => v.kind)).toEqual(['rider-schedule-table']);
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
