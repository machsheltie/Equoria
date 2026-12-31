/**
 * Equoria-8xxnf.20: the finished coat of a founder pair and their foal, saved to real
 * horse rows in the test database and read back. The four values come back as they were,
 * both hidden records still read current, and a foal of the saved parents is the foal
 * the unsaved ones give. A horse's coat is drawn from these values alone (Q-DESK-857 A),
 * so nothing else has to be compared after a reload.
 *
 * Every row is owned by this file and removed afterwards. Real code, no mocks.
 */

import { describe, it, expect, afterAll } from '@jest/globals';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';
import { gameCalendarDate } from '../../../utils/gameTime.mjs';
import { foalBirthAppearance } from '../services/birthAppearance.mjs';
import { readAppearanceGenomeRecord } from '../services/appearanceGenomeRecord.mjs';
import { readAppearanceTendencyRecord } from '../services/appearanceTendencyRecord.mjs';
import { foalInput, founderPair } from './birthAppearanceTestUtils.mjs';

const stamp = `birthAppearance_${Date.now()}`;
const ownedIds = [];

const coatOf = ({ colorGenotype, phenotype, appearanceGenome, appearanceTendencies }) => ({
  colorGenotype,
  phenotype,
  appearanceGenome,
  appearanceTendencies,
});

/** Saves a horse with this coat and reads the coat back from the database. */
async function savedCoat(label, sex, birth) {
  const { id } = await prisma.horse.create({
    data: await testHorseData(prisma, {
      ...coatOf(birth),
      name: `${stamp}_${label}`,
      sex,
      age: 4,
      dateOfBirth: gameCalendarDate(new Date(), 0),
    }),
  });
  ownedIds.push(id);
  const [row] = await prisma.$queryRaw`
    SELECT sex, "colorGenotype", phenotype, "appearanceGenome", "appearanceTendencies"
    FROM horses WHERE id = ${id}
  `;
  expect(row.sex).toBe(sex);
  expect(readAppearanceGenomeRecord(row.appearanceGenome, row).state).toBe('current');
  expect(readAppearanceTendencyRecord(row.appearanceTendencies).state).toBe('current');
  return coatOf(row);
}

afterAll(async () => {
  const { count } = await prisma.horse.deleteMany({ where: { id: { in: ownedIds } } });
  expect(count).toBe(ownedIds.length);
});

describe('a finished coat in the database', () => {
  it.each(['Morgan', 'American Paint Horse', 'Appaloosa'])(
    '%s: founders and foal come back unchanged and breed the same',
    async breedName => {
      const { sire, dam } = founderPair(breedName, 0x500);
      const saved = {
        sire: { ...sire, ...(await savedCoat(`${breedName}_sire`, 'Stallion', sire)) },
        dam: { ...dam, ...(await savedCoat(`${breedName}_dam`, 'Mare', dam)) },
      };
      expect(saved).toEqual({ sire, dam });
      for (let seed = 0x501; seed <= 0x510; seed++) {
        const foal = foalBirthAppearance(foalInput(breedName, { sire, dam }, seed));
        expect(foal.source).toBe('new');
        expect(foalBirthAppearance(foalInput(breedName, saved, seed))).toEqual(foal);
        if (seed === 0x501) {
          expect(await savedCoat(`${breedName}_foal`, 'Colt', foal)).toEqual(coatOf(foal));
        }
      }
    },
    60000,
  );
});
// Named for one wide run, never to land (Equoria-dklvd.3).
