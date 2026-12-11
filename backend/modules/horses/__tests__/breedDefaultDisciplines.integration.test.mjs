/**
 * Every breed's birth discipline is the owner's approved list, the same in the
 * seed files and the database (Equoria-cdmk1, Equoria-n7ph5).
 *
 * Owner ruling 2026-10-28 (q232): the per-breed default discipline list is
 * approved as written; gaited breeds are always Gaited. A store or starter horse
 * is born with its breed's discipline at +5 (birthDiscipline.mjs reads
 * breeds."defaultTrait"). Before, every breed held the placeholder 'Trait', so a
 * non-gaited store or starter horse was born with no discipline.
 *
 * The seed files (backend/data/breeds/*.txt, default_trait) own the value; the
 * 20261028150000_breed_default_disciplines migration writes the same values to
 * existing databases. The breed profile carries no discipline field, only the
 * gaited flag, which must agree.
 *
 * Equoria-fbnw8: breedProfiles.json is deleted. Old contract: the gaited flag
 * agreed across the seed and that JSON. New contract: it agrees across the seed
 * and the DB breed profile (read through the loader), so no leg is dropped
 * except the file that no longer exists.
 *
 * Real database read; no mocks.
 */

import { describe, it, expect } from '@jest/globals';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { DISCIPLINES } from '../../../constants/schema.mjs';
import { breedDefaultDiscipline } from '../services/birthDiscipline.mjs';
import { getBreedProfile } from '../data/breedProfileLoader.mjs';
import { breedRosterCount } from '../../../__tests__/helpers/breedRosterCount.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const backend = resolve(here, '../../..');
const breedsDir = resolve(backend, 'data/breeds');
const disciplines = new Set(Object.values(DISCIPLINES));

const seed = readdirSync(breedsDir)
  .filter(file => file.endsWith('.txt'))
  .map(file => {
    const body = readFileSync(resolve(breedsDir, file), 'utf8');
    const match = /VALUES\s*\(\s*'((?:[^']|'')*)'\s*,\s*'((?:[^']|'')*)'/.exec(body);
    return {
      file,
      name: match?.[1].replace(/''/g, "'"),
      discipline: match?.[2].replace(/''/g, "'"),
      gaited: /"isGaitedBreed"\s*:\s*true/.test(body),
    };
  });

describe('breed default disciplines (q232)', () => {
  // Old contract: 312 breeds. Owner ruling q337 (2026-11-03): keep 'Tennessee
  // Walking Horse' and remove the duplicate 'Tennessee Walking' -> 311.
  // Owner ruling q441 (2026-12-02): merge 'Paint Horse' into 'American Paint Horse' -> 310.
  // Owner ruling q443 (2026-12-03): add 'Exmoor pony' -> 311.
  // Equoria-n67nc (2026-12-11): add 'Guizhou Pony' -> 312; the count lives in breedRosterCount.mjs.
  it('every seed breed in the roster names a real discipline, never the placeholder', () => {
    expect(seed).toHaveLength(breedRosterCount);
    const bad = seed.filter(row => !row.name || !disciplines.has(row.discipline));
    expect(bad).toEqual([]);
  });

  it('gaited breeds are Gaited and no other breed is, in the seed and in the DB breed profile', () => {
    const wrong = seed.filter(
      row =>
        (row.discipline === 'Gaited') !== row.gaited ||
        Boolean(getBreedProfile(row.name).ratingProfiles.isGaitedBreed) !== row.gaited,
    );
    expect(wrong.map(row => row.name)).toEqual([]);
  });

  it('the database holds the same discipline for every breed, and store horses get it', async () => {
    const rows = await prisma.breed.findMany({
      where: { name: { in: seed.map(row => row.name) } },
      select: { name: true, defaultTrait: true, breedGeneticProfile: true },
    });
    expect(rows).toHaveLength(seed.length);
    const byName = new Map(rows.map(row => [row.name, row]));
    const mismatched = seed.filter(row => byName.get(row.name)?.defaultTrait !== row.discipline);
    expect(mismatched.map(row => row.name)).toEqual([]);
    const notBorn = seed.filter(row => breedDefaultDiscipline(byName.get(row.name)) !== row.discipline);
    expect(notBorn.map(row => row.name)).toEqual([]);
  }, 30000);
});
