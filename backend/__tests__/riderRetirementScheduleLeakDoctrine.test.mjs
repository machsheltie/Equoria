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
});
