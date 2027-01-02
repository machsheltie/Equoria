/**
 * Clydesdale against the real database (Equoria-63q08): one breed data set.
 * The database row is the seed file, and the correction migration writes the same two loci the
 * seed holds (Sabino 1 removed; W20 at the rare default per Q-DESK-752). Real DB (equoria_test or the
 * lane), no mocks.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const migrationFile = resolve(
  here,
  '../../../../packages/database/prisma/migrations/20261216200000_clydesdale_sabino_w20/migration.sql',
);

describe('Clydesdale in the real database (Equoria-63q08)', () => {
  let row;
  let seed;

  beforeAll(async () => {
    row = await prisma.breed.findUnique({
      where: { name: 'Clydesdale' },
      select: { name: true, defaultTrait: true, breedGeneticProfile: true },
    });
    seed = parseBreedSourceFile(
      readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Clydesdale.txt'), 'utf8'),
      'Clydesdale.txt',
    );
  }, 60000);

  it('the database row is the seed file: same profile, same default discipline', () => {
    expect(row).not.toBeNull();
    expect(row.breedGeneticProfile).toEqual(seed.profile);
    expect(row.defaultTrait).toBe(seed.defaultTrait);
  });

  it('stores no Sabino 1 carriers, W20/w at 0.009 and W20/W20 at 0.001', () => {
    const { allowedAlleles, alleleWeights } = row.breedGeneticProfile;
    expect(allowedAlleles.SB1_Sabino1).toEqual(['n/n']);
    expect(alleleWeights.SB1_Sabino1).toEqual({ 'n/n': 1 });
    expect(allowedAlleles.W_DominantWhite).toEqual(['w/w', 'W20/w', 'W20/W20']);
    expect(alleleWeights.W_DominantWhite).toEqual({ 'w/w': 0.99, 'W20/w': 0.009, 'W20/W20': 0.001 });
  });

  it('the migration writes the same two loci as the seed file, with the W20 weights of its own time', () => {
    const sql = readFileSync(migrationFile, 'utf8');
    const literals = [...sql.matchAll(/\|\| '(\{.*\})'::jsonb/g)].map(match => JSON.parse(match[1]));
    expect(literals).toHaveLength(2);
    const [weights, allowed] = literals;
    // Equoria-dklvd.1 (owner ruling 2026-12-30, chat-1230-no-foal-only-colors; it authorizes changing this test). Old contract:
    // this migration ends at today's seed. New contract: a later one sells two copies, so these are the values of its own time.
    const written = {
      SB1_Sabino1: seed.profile.alleleWeights.SB1_Sabino1,
      W_DominantWhite: { 'w/w': 0.99, 'W20/w': 0.01, 'W20/W20': 0 },
    };
    for (const locus of ['SB1_Sabino1', 'W_DominantWhite']) {
      expect(weights[locus]).toEqual(written[locus]);
      expect(allowed[locus]).toEqual(seed.profile.allowedAlleles[locus]);
    }
    expect(Object.keys(weights).sort()).toEqual(['SB1_Sabino1', 'W_DominantWhite']);
    expect(Object.keys(allowed).sort()).toEqual(['SB1_Sabino1', 'W_DominantWhite']);
  });
});
