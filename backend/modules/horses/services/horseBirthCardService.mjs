/**
 * Birth card of a new foal (Equoria-c72yq, owner ruling Q-DESK-858 A).
 *
 * The first time a player opens a new foal on the horse page, a short birth card
 * shows once: portrait, sex, coat and markings, both parents, and any trait the
 * foal shows at birth. It is shown once per foal per owner. Nothing else rides
 * on it: no odds, no genotype, and never a hidden trait (hidden traits are inert
 * and unnamed until revealed), so the traits come only through the public trait
 * view.
 *
 * "Shown once" is a server fact. The card is returned by the same transaction
 * that writes the (player, foal) marker; the marker's primary key makes two
 * simultaneous opens agree on a single winner, and a reopen gets no card.
 *
 * The marker is written with raw SQL because the generated Prisma client is a
 * single copy shared by every checkout on this machine; the table itself is
 * declared in packages/database/prisma/models/horses-breeding.prisma
 * (HorseBirthCardSeen).
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import { playerTraitLabel, visibleTraitKeys } from '../../traits/index.mjs';
import { isFoalByBirthDate } from './foalAgeUtils.mjs';

/**
 * The card's markings: the horse's stored markings only (what the horse page
 * already shows), or null when none are recorded.
 */
function cardMarkings(phenotype) {
  const markings = phenotype?.markings;
  return markings !== null && typeof markings === 'object' && !Array.isArray(markings)
    ? markings
    : null;
}

/**
 * Open a foal for its owner. Returns the birth card the first time, and null
 * every other time (a reopen, a horse that is not a foal, a horse that is not
 * the caller's).
 *
 * @param {number} horseId
 * @param {string} userId - the authenticated player
 * @param {Date} [now]
 * @returns {Promise<null | {
 *   imageUrl: string|null, sex: string, colorName: string|null,
 *   markings: object|null,
 *   sire: {name: string}|null, dam: {name: string}|null,
 *   traits: Array<{name: string}>
 * }>}
 */
export async function openBirthCard(horseId, userId, now = new Date()) {
  return prisma.$transaction(async tx => {
    const horse = await tx.horse.findUnique({
      where: { id: horseId },
      select: {
        userId: true,
        sex: true,
        dateOfBirth: true,
        imageUrl: true,
        phenotype: true,
        epigeneticModifiers: true,
        sire: { select: { name: true } },
        dam: { select: { name: true } },
      },
    });
    if (!horse || horse.userId !== userId || !isFoalByBirthDate(horse.dateOfBirth, now)) {
      return null;
    }

    const written = await tx.$executeRaw`
      INSERT INTO "horse_birth_card_seen" ("userId", "horseId")
      VALUES (${userId}, ${horseId})
      ON CONFLICT ("userId", "horseId") DO NOTHING`;
    if (written === 0) {
      return null;
    }

    return {
      imageUrl: horse.imageUrl ?? null,
      sex: horse.sex,
      colorName: typeof horse.phenotype?.colorName === 'string' ? horse.phenotype.colorName : null,
      markings: cardMarkings(horse.phenotype),
      sire: horse.sire ? { name: horse.sire.name } : null,
      dam: horse.dam ? { name: horse.dam.name } : null,
      // Revealed traits only; a hidden trait is not in this list.
      traits: visibleTraitKeys(horse.epigeneticModifiers).map(key => ({
        name: playerTraitLabel(key),
      })),
    };
  });
}
