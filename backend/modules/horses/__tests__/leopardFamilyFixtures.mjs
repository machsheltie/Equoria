/**
 * A player and a leopard family for the database tests of Equoria-2shnm: parents with two copies
 * of the leopard gene and no PATN1, so every foal of two of them is a leopard horse too.
 * The caller removes what it makes.
 */
import prisma from '../../../../packages/database/prismaClient.mjs';
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';
import { gameCalendarDate } from '../../../utils/gameTime.mjs';

export async function createLeopardOwner(tag, extra = {}) {
  return prisma.user.create({
    data: {
      email: `leopard-${tag}@test.invalid`,
      username: `leopard${tag}`,
      password: 'irrelevant-hash',
      firstName: 'Leopard',
      lastName: 'Fixture',
      emailVerified: true,
      ...extra,
    },
  });
}

/** Two copies of the leopard gene, no PATN1, and nothing that hides them. */
export const twoCopyGenes = () => ({
  ...fixtureColor().colorGenotype,
  G_Gray: 'g/g',
  W_DominantWhite: 'w/w',
  BR1_Brindle1: 'n/n',
  LP_LeopardComplex: 'LP/LP',
  PATN1_Pattern1: 'patn1/patn1',
});

/**
 * A grown horse with those genes and a pattern name from before the ruling. With `familyWhite` it was made after it:
 * its coat has the family record every new leopard horse gets (Equoria-yew2m).
 */
export async function createLeopardParent({
  name,
  sex,
  colorName,
  breedId,
  userId,
  familyWhite,
  client = prisma,
  extra = {},
}) {
  const { phenotype } = fixtureColor();
  const data = await testHorseData(client, {
    name,
    sex,
    age: 5,
    dateOfBirth: gameCalendarDate(new Date(), -5 * 365),
    breedId,
    userId,
    healthStatus: 'Good',
    colorGenotype: twoCopyGenes(),
    phenotype: {
      ...phenotype,
      colorName,
      shade: 'standard',
      isGrey: false,
      isWhite: false,
      isAppaloosa: true,
      ...(familyWhite !== undefined && { leopardFamily: { version: 1, familyWhite } }),
    },
    ...extra,
  });
  return client.horse.create({ data });
}

/** What makes a mare ready to foal. */
export const readyToFoal = (sireId, foalName) => ({
  inFoalSinceDate: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000),
  pregnancySireId: sireId,
  pendingFoalName: foalName,
});
