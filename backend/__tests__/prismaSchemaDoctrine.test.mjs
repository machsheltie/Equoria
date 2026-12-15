/**
 * Prisma's schema directory contract (Equoria-q4uem.23).
 *
 * The first two assertions are intentionally structural: they catch a CLI
 * target that still points at one schema.prisma file and a split that leaves
 * model/enum declarations in the configuration file. The file-size assertion
 * plants a temporary production .prisma file so the doctrine gate cannot pass
 * while silently ignoring the new schema tree.
 */

import { afterEach, describe, expect, it } from '@jest/globals';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { scanOverThreshold, sourceThreshold } from '../../scripts/doctrine-checks/check-file-size-thresholds.mjs';
import { findLegacyPrismaSchemaTargets } from '../../scripts/doctrine-checks/check-prisma-schema-targets.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const prismaRoot = path.join(repoRoot, 'packages', 'database', 'prisma');
const schemaFile = path.join(prismaRoot, 'schema.prisma');
const plantedSizeFile = path.join(prismaRoot, 'models', 'schemaSizeSentinel.prisma');

const tempRoots = [];

afterEach(() => {
  fs.rmSync(plantedSizeFile, { force: true });
  while (tempRoots.length > 0) {
    fs.rmSync(tempRoots.pop(), { recursive: true, force: true });
  }
});

describe('Prisma bounded-context schema contract', () => {
  it('has no live Prisma CLI target ending in schema.prisma', () => {
    expect(findLegacyPrismaSchemaTargets(repoRoot)).toEqual([]);
  });

  it('fails closed when a live workflow is planted with the legacy target', () => {
    const root = fs.mkdtempSync(path.join(repoRoot, '.prisma-schema-targets-'));
    tempRoots.push(root);
    const workflow = path.join(root, '.github', 'workflows', 'planted.yml');
    fs.mkdirSync(path.dirname(workflow), { recursive: true });
    fs.writeFileSync(workflow, 'run: npx prisma generate --schema=prisma/schema.prisma\n');

    expect(findLegacyPrismaSchemaTargets(root)).toEqual([
      expect.objectContaining({
        file: '.github/workflows/planted.yml',
        kind: 'cli-target',
      }),
    ]);
  });

  it('keeps schema.prisma as configuration and stores declarations in model files', () => {
    const config = fs.readFileSync(schemaFile, 'utf8');
    expect(config).toMatch(/^generator\s+client\s*\{/m);
    expect(config).toMatch(/^datasource\s+db\s*\{/m);
    expect(config).not.toMatch(/^(model|enum)\s+\w+\s*\{/m);

    const modelFiles = fs
      .readdirSync(path.join(prismaRoot, 'models'))
      .filter(name => name.endsWith('.prisma'))
      .sort();
    expect(modelFiles).toEqual([
      'community.prisma',
      'competition-economy.prisma',
      'horses-breeding.prisma',
      'identity.prisma',
      'operations.prisma',
      'staff-riders-trainers.prisma',
      'staff.prisma',
    ]);

    const declarations = modelFiles.flatMap(name => {
      const text = fs.readFileSync(path.join(prismaRoot, 'models', name), 'utf8');
      return [...text.matchAll(/^(model|enum)\s+(\w+)\s*\{/gm)].map(match => match[2]);
    });
    expect(new Set(declarations).size).toBe(declarations.length);
    expect(declarations.length).toBeGreaterThan(70);
  });

  it('governs an oversized production .prisma file and not only backend/frontend source', () => {
    fs.mkdirSync(path.dirname(plantedSizeFile), { recursive: true });
    fs.writeFileSync(plantedSizeFile, `${'x\n'.repeat(sourceThreshold + 1)}`);

    const observed = scanOverThreshold();
    const sentinelKey = 'packages/database/prisma/models/schemaSizeSentinel.prisma';
    expect(Object.prototype.hasOwnProperty.call(observed, sentinelKey)).toBe(true);
    expect(observed[sentinelKey]).toBe(sourceThreshold + 1);
  });
});
