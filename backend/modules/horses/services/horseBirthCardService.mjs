/**
 * Birth card of a new foal (Equoria-c72yq, owner ruling Q-DESK-858 A; split by
 * Equoria-tszxl).
 *
 * The first time a player opens a new foal on the horse page, a short birth card
 * shows once: portrait, sex, coat and markings, both parents, and any trait the
 * foal shows at birth. It is shown once per foal per owner. Nothing else rides
 * on it: no odds, no genotype, and never a hidden trait (hidden traits are inert
 * and unnamed until revealed), so the traits come only through the public trait
 * view. A foal that wears a bought shade is shown as it was born (Equoria-li9s4.3).
 *
 * Two operations, so that a read never writes:
 *  - getBirthCard: returns the card while this owner has not dismissed it. A
 *    reload before dismissing shows the card again. Writes nothing.
 *  - dismissBirthCard: records "seen" for (player, foal). The marker's primary
 *    key makes a repeated or simultaneous dismiss record one row (createMany
 *    skipDuplicates inside a transaction).
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import { playerTraitLabel, visibleTraitKeys } from '../../traits/index.mjs';
import { coatImageUrl } from './coatImageService.mjs';
import { isFoalByBirthDate } from './foalAgeUtils.mjs';
import { storedMarkingsOf, visibleWhitePattern } from './storedMarkings.mjs';

/**
 * The card's markings: the horse's stored markings only (what the horse page
 * already shows), or null when none are recorded.
 */
function cardMarkings(phenotype) {
  const recorded = Object.entries(storedMarkingsOf(phenotype)).filter(
    ([, value]) => value !== null,
  );
  return recorded.length > 0 ? Object.fromEntries(recorded) : null;
}

const foalHorseSelect = {
  userId: true,
  sex: true,
  dateOfBirth: true,
  imageUrl: true,
  phenotype: true,
  colorGenotype: true,
  epigeneticModifiers: true,
  breed: { select: { name: true } },
  birthShade: { select: { colorName: true, shade: true } },
  sire: { select: { name: true } },
  dam: { select: { name: true } },
};

/** What the dismiss path needs to check ownership and age: nothing else is loaded. */
const ownershipSelect = {
  userId: true,
  dateOfBirth: true,
};

/** A foal that this user owns, or null. */
async function ownedFoal(client, horseId, userId, now, select = foalHorseSelect) {
  const horse = await client.horse.findUnique({
    where: { id: horseId },
    select,
  });
  if (!horse || horse.userId !== userId || !isFoalByBirthDate(horse.dateOfBirth, now)) {
    return null;
  }
  return horse;
}

/**
 * The card for an owned foal the player has not dismissed yet, else null.
 * Read-only: no marker is written here.
 *
 * @param {number} horseId
 * @param {string} userId - the authenticated player
 * @param {Date} [now]
 * @returns {Promise<null | {
 *   imageUrl: string|null, sex: string, colorName: string|null,
 *   shade: string|null, whitePattern: string|null,
 *   markings: object|null,
 *   sire: {name: string}|null, dam: {name: string}|null,
 *   traits: Array<{name: string}>
 * }>}
 */
export async function getBirthCard(horseId, userId, now = new Date()) {
  const horse = await ownedFoal(prisma, horseId, userId, now);
  if (!horse) {
    return null;
  }

  const seen = await prisma.horseBirthCardSeen.findFirst({
    where: { userId, horseId },
    select: { userId: true },
  });
  if (seen) {
    return null;
  }

  // With a bought shade the row holds that shade and its picture; the birth's are kept or looked up.
  const { birthShade } = horse;
  const imageUrl = birthShade ? coatImageUrl(horse.breed?.name, birthShade) : horse.imageUrl;
  const { colorName, shade } = birthShade ?? horse.phenotype ?? {};

  return {
    imageUrl: imageUrl ?? null,
    sex: horse.sex,
    colorName: typeof colorName === 'string' ? colorName : null,
    shade: typeof shade === 'string' ? shade : null,
    // The word for a pattern that can be seen, judged on the coat the card names
    // (Q-DESK-1088 A). The genes are read here and never sent.
    whitePattern: visibleWhitePattern({
      colorGenotype: horse.colorGenotype,
      phenotype: { ...horse.phenotype, colorName },
    }),
    markings: cardMarkings(horse.phenotype),
    sire: horse.sire ? { name: horse.sire.name } : null,
    dam: horse.dam ? { name: horse.dam.name } : null,
    // Revealed traits only; a hidden trait is not in this list.
    traits: visibleTraitKeys(horse.epigeneticModifiers).map(key => ({
      name: playerTraitLabel(key),
    })),
  };
}

/**
 * Record that this owner has dismissed the birth card of an owned foal. Writes
 * one (player, foal) marker; repeating it is harmless. Writes nothing for a horse
 * that is not an owned foal.
 *
 * @param {number} horseId
 * @param {string} userId
 * @param {Date} [now]
 * @returns {Promise<boolean>} true when the horse is an owned foal and its marker is recorded;
 *   false when nothing was recorded
 */
export async function dismissBirthCard(horseId, userId, now = new Date()) {
  return prisma.$transaction(async tx => {
    const horse = await ownedFoal(tx, horseId, userId, now, ownershipSelect);
    if (!horse) {
      return false;
    }

    await tx.horseBirthCardSeen.createMany({
      data: [{ userId, horseId }],
      skipDuplicates: true,
    });
    return true;
  });
}
