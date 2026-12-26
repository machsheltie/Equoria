/**
 * A horse on a Horse Sales thread (Equoria-m2jpv.1, owner ruling Q-DESK-910 A). A player starting
 * a thread there may attach one of their own horses that is for sale or at stud; the thread shows
 * it as a card worked out at every read.
 *
 * Only the horse's id is stored: no price, terms, name or owner is copied into the thread. So the
 * check when posting takes no lock on the horse. A sale just after it leaves the same thread as
 * posting first and selling second, and the card says "sold" either way.
 */

import { liveHorseAgeYears, liveHorseSex } from '../../../utils/horseAge.mjs';
import { marketTermsOf, maxBreedingAgeYears } from '../../horses/index.mjs';

const refusal = (status, code, message) => ({ status, body: { success: false, code, message } });

/** What the check and the card read. Never sent as it is: salesHorseCard picks what a player sees. */
export const salesHorseSelect = Object.freeze({
  id: true,
  userId: true,
  name: true,
  age: true,
  dateOfBirth: true,
  sex: true,
  phenotype: true,
  imageUrl: true,
  forSale: true,
  salePrice: true,
  studStatus: true,
  studFee: true,
  breed: { select: { name: true } },
});

/** The refusal for a horse sent with a thread in another section, or null. */
export const horseSectionRefusal = (section, horseId) =>
  horseId === undefined || section === 'sales'
    ? null
    : refusal(400, 'forumHorseSection', 'A horse can only be shown on a thread in Horse Sales.');

/**
 * The refusal for a horse this author may not attach now, or null. A missing horse and another
 * player's get the same answer, so it never tells which horses exist.
 */
export async function salesHorseRefusal(tx, horseId, authorId) {
  const horse = await tx.horse.findUnique({ where: { id: horseId }, select: salesHorseSelect });
  if (!horse || horse.userId !== authorId) {
    return refusal(404, 'forumHorseNotFound', 'That horse could not be found in your stable.');
  }
  const { sale, stud } = marketTermsOf(horse);
  return sale || stud
    ? null
    : refusal(
        409,
        'forumHorseNotListed',
        `${horse.name} is not for sale or at stud any more. Choose another horse, or post without one.`,
      );
}

/**
 * The card of a thread's horse, or null for a thread without one. Once the writer no longer owns
 * the horse the card names nothing: its new owner may have renamed it, and never chose to be here.
 */
export function salesHorseCard(horse, writerId) {
  if (!horse) {
    return null;
  }
  if (horse.userId !== writerId) {
    return { state: horse.userId === null ? 'withdrawn' : 'sold' };
  }
  const { sale, stud } = marketTermsOf(horse);
  const age = liveHorseAgeYears(horse);
  if (!sale && !stud) {
    return { state: age > maxBreedingAgeYears ? 'retired' : 'withdrawn', name: horse.name };
  }
  return {
    state: 'listed',
    horseId: horse.id,
    name: horse.name,
    breed: horse.breed?.name ?? 'Unknown',
    age,
    sex: liveHorseSex(horse),
    color: horse.phenotype?.colorName ?? null,
    imageUrl: horse.imageUrl,
    sale,
    stud,
  };
}
