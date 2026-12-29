/**
 * Stored horses for the checks that no maintenance script renames a horse that carries the leopard gene (Equoria-yew2m,
 * the approved LP dosage plan, R3 and T6): real rows with a hand-written coat and hand-written genes.
 */
import prisma from '../../../../packages/database/prismaClient.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';
import { gameCalendarDate } from '../../../utils/gameTime.mjs';
import { wildType } from './leopardSpellings.mjs';

/** One copy of the leopard gene, in the usual order and the other one. */
export const oneCopySpellings = ['LP/lp', 'lp/LP'];

export const genesWith = overrides => ({ ...wildType, ...overrides });

/** A coat as the game stores it, with every flag. */
export const storedCoat = (colorName, extra = {}) => ({
  colorName,
  shade: 'standard',
  isGrey: false,
  isRoan: false,
  isAppaloosa: true,
  isWhite: false,
  hasTobiano: false,
  hasFrameOvero: false,
  hasSabino: false,
  hasSplash: false,
  isBrindle: false,
  isFemaleOnly: false,
  faceMarking: 'star',
  legMarkings: { frontLeft: 'coronet', frontRight: 'none', hindLeft: 'sock', hindRight: 'none' },
  advancedMarkings: { bloodyShoulderPresent: false, snowflakePresent: false, frostPresent: false },
  modifiers: { isSooty: false, isFlaxen: false, hasPangare: false, isRabicano: false },
  ...extra,
});

/**
 * Stores one horse for each coat. `phenotype: null` stores a horse without a coat.
 *
 * @param {string} prefix
 * @param {{ name?: string, phenotype: object|null, colorGenotype: object, breedless?: boolean }[]} coats
 * @returns {Promise<{ ids: number[], read: () => Promise<object[]>, remove: () => Promise<number> }>}
 */
export async function storeHorses(prefix, coats) {
  const ids = [];
  const remove = async () => (await prisma.horse.deleteMany({ where: { id: { in: ids } } })).count;
  try {
    for (const [i, { name, phenotype, colorGenotype, breedless = false }] of coats.entries()) {
      const data = await testHorseData(prisma, {
        name: name ?? `${prefix}_${i}`,
        sex: 'Mare',
        age: 4,
        dateOfBirth: gameCalendarDate(new Date(), -4),
        colorGenotype,
        phenotype: phenotype ?? storedCoat('Standard Bay'),
      });
      const { id } = await prisma.horse.create({ data });
      ids.push(id);
      if (phenotype === null) {
        await prisma.$executeRaw`UPDATE horses SET phenotype = NULL WHERE id = ${id}`;
      }
      if (breedless) {
        await prisma.$executeRaw`UPDATE horses SET "breedId" = NULL WHERE id = ${id}`;
      }
    }
  } catch (error) {
    await remove();
    throw error;
  }
  return {
    ids,
    remove,
    /** Everything stored of each, in the order they were given. */
    read: () => prisma.horse.findMany({ where: { id: { in: ids } }, orderBy: { id: 'asc' } }),
  };
}
