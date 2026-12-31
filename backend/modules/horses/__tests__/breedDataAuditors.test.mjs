/**
 * breedDataAuditors.test.mjs (Equoria-26qjf.4 AC3)
 *
 * Wires the three sample-data auditors (samples/Breeds/_validate.mjs,
 * _audit_color_rules.mjs, _audit_base_color.mjs) into the jest test command / CI
 * as a DATA GUARD. These auditors are the editable source-of-truth's correctness
 * checks; running them here makes a future bad edit to a breed source file fail
 * the build, not just a manual run.
 *
 * No DB, no mocks — each auditor is spawned as a child process against the
 * samples/Breeds directory (the auditors are self-locating via import.meta.url,
 * overridable with BREED_DIR). The test parses each auditor's summary line and
 * asserts the clean counts the epic established:
 *   - _validate:          312 OK / 0 FAIL
 *   - _audit_color_rules: 0 hard errors
 *   - _audit_base_color:  0 implausible, 0 map-keys-not-found
 *
 * Story: Equoria-26qjf.4
 */

import { describe, test, expect } from '@jest/globals';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
// backend/modules/horses/__tests__ → repo root is four levels up
// (__tests__ → horses → modules → backend → repo root).
const repoRoot = join(HERE, '..', '..', '..', '..');
// Equoria-dsd2a: c12c53c72 (Equoria-26qjf.3) relocated the 312 breed
// SQL profile files samples/Breeds/*.txt -> backend/data/breeds/*.txt.
// The auditor SCRIPTS still live in samples/Breeds/ (they are editing
// tools, not seed data), so we spawn them from there but point them at
// the canonical breed-data directory via BREED_DIR.
const auditorScriptsDir = join(repoRoot, 'samples', 'Breeds');
const breedsDataDir = join(repoRoot, 'backend', 'data', 'breeds');

function runAuditor(scriptName, breedDir = breedsDataDir) {
  const scriptPath = join(auditorScriptsDir, scriptName);
  return execFileSync(process.execPath, [scriptPath], {
    encoding: 'utf8',
    env: { ...process.env, BREED_DIR: breedDir },
    maxBuffer: 10 * 1024 * 1024,
  });
}

describe('breed-data auditors (Equoria-26qjf.4 AC3 — data guard)', () => {
  test('_validate.mjs: every breed file passes (0 FAIL)', () => {
    const out = runAuditor('_validate.mjs');
    // Summary: "=== 312 OK / 0 FAIL / 312 total ==="
    const m = out.match(/===\s*(\d+)\s*OK\s*\/\s*(\d+)\s*FAIL\s*\/\s*(\d+)\s*total\s*===/);
    expect(m).not.toBeNull();
    const [, ok, fail, total] = m.map(Number);
    expect(fail).toBe(0);
    expect(ok).toBe(total);
    // Old contract: 312 breeds. Owner ruling q337 (2026-11-03): keep 'Tennessee
    // Walking Horse' and remove the duplicate 'Tennessee Walking' -> 311.
    // Owner ruling q441 (2026-12-02): merge 'Paint Horse' into 'American Paint Horse' -> 310.
    // Owner ruling q443 (2026-12-03): add 'Exmoor pony' -> 311.
    expect(total).toBeGreaterThanOrEqual(311);
  });

  test('_audit_color_rules.mjs: 0 hard errors', () => {
    const out = runAuditor('_audit_color_rules.mjs');
    // Summary: "=== AUDIT: 0 hard errors, N warnings, across 312 breeds ==="
    const m = out.match(/AUDIT:\s*(\d+)\s*hard errors/);
    expect(m).not.toBeNull();
    expect(Number(m[1])).toBe(0);
  });

  // Q-DESK-964 A (Equoria-hvo8m): markingBias.faceBySex holds a whole face table per sex.
  describe('_audit_color_rules.mjs checks each face table by sex', () => {
    const plain = { none: 1, star: 0, strip: 0, blaze: 0, snip: 0 };

    function auditWithFaceBySex(faceBySex) {
      const folder = mkdtempSync(join(tmpdir(), 'equoria-breed-audit-'));
      try {
        const source = readFileSync(join(breedsDataDir, 'Konik.txt'), 'utf8');
        const [before, json, after] = source.split('$json$');
        const profile = JSON.parse(json);
        profile.markingBias.faceBySex = faceBySex;
        writeFileSync(join(folder, 'Konik.txt'), [before, JSON.stringify(profile), after].join('$json$'));
        return runAuditor('_audit_color_rules.mjs', folder);
      } finally {
        rmSync(folder, { recursive: true, force: true });
      }
    }

    test('a whole table for each sex passes', () => {
      expect(auditWithFaceBySex({ male: plain, female: { ...plain, none: 0.9, star: 0.1 } })).toMatch(
        /AUDIT: 0 hard errors/,
      );
    });

    test.each([
      ['does not sum to 1', { male: { ...plain, none: 0.8 } }, /faceBySex\.male sums? 0\.800/],
      ['names another sex', { stallion: plain }, /faceBySex key "stallion"/],
      ['uses an unknown word', { male: { none: 0.9, bald: 0.1 } }, /faceBySex\.male marking "bald"/],
    ])('a table that %s is one hard error', (_, faceBySex, message) => {
      const out = auditWithFaceBySex(faceBySex);
      expect(out).toMatch(/AUDIT: 1 hard errors/);
      expect(out).toMatch(message);
    });
  });

  test('_audit_base_color.mjs: 0 implausible, 0 map-keys-not-found', () => {
    const out = runAuditor('_audit_base_color.mjs');
    // Summary: "=== BASE-COLOR AUDIT: 43 plausible, 0 implausible, 0 map-keys-not-found (of 43 checked) ==="
    const m = out.match(/BASE-COLOR AUDIT:\s*(\d+)\s*plausible,\s*(\d+)\s*implausible,\s*(\d+)\s*map-keys-not-found/);
    expect(m).not.toBeNull();
    const [, plausible, implausible, missing] = m.map(Number);
    expect(implausible).toBe(0);
    expect(missing).toBe(0);
    expect(plausible).toBeGreaterThan(0);
  });
});
// throwaway: run by name for Equoria-lvdh1
