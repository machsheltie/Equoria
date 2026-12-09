/**
 * Discipline saddles, harnesses and bridles (economy / tackShop): one saddle or
 * harness and one bridle per discipline in the one DISCIPLINES list, the shop's
 * single tack price, and the hidden aliases of the retired shared tack. Split
 * out of tackInventory.mjs (Equoria-994lp); the catalogue spreads these in.
 */

import { DISCIPLINES } from '../../../../constants/schema.mjs';
import { drivingDisciplines, tackBonusLabel } from './tackBonusLabels.mjs';

/** The driving disciplines wear a harness in the saddle slot. */
const harnessDisciplines = new Set(drivingDisciplines);

/** Every discipline, from the one discipline list in constants/schema.mjs. */
const allDisciplines = Object.values(DISCIPLINES);

/**
 * Owner ruling 2026-10-26 (q78, Equoria-dslww): every tack item costs 500
 * coins: saddles, harnesses, bridles, the All Purpose pair, halters, pads,
 * wraps, reins, girths, breastplates, the Coming soon items, the decorations
 * and the retired aliases. This is the one price; the catalogue reads it.
 */
export const tackPrice = 500;

const newArtIds =
  'hunter-saddle cross-country-saddle racing-saddle reining-bridle barrel-racing-bridle team-penning-bridle ' +
  'eventing-saddle show-jumping-saddle endurance-saddle gaited-saddle gymkhana-saddle polo-saddle steeplechase-saddle vaulting-saddle';
export const keptImage = Object.freeze({
  ...Object.fromEntries(newArtIds.split(' ').map(id => [id, `/images/tack/${id}.png`])),
  'all-purpose-saddle': '/images/tack/allpurposesaddle.png',
  'all-purpose-bridle': '/images/tack/all-purpose-bridle.png',
  'dressage-saddle': '/images/tack/dressage-saddle.png',
  'dressage-bridle': '/images/tack/dressage-bridle.png',
  'saddleseat-saddle': '/images/tack/saddleseatsaddle.png',
  'saddleseat-bridle': '/images/tack/saddleseat-bridle.png',
  'hunter-bridle': '/images/tack/hunter-bridle.png',
  'western-pleasure-saddle': '/images/tack/western-pleasure-saddle.png',
  'western-pleasure-bridle': '/images/tack/western-pleasure-bridle.png',
  'reining-saddle': '/images/tack/reining-saddle.png',
  'cutting-saddle': '/images/tack/cutting-saddle.png',
  'cutting-bridle': '/images/tack/cutting-bridle.png',
  'barrel-racing-saddle': '/images/tack/barrel-racing-saddle.png',
  'roping-saddle': '/images/tack/roping-saddle.png',
  'roping-bridle': '/images/tack/roping-bridle.png',
  'team-penning-saddle': '/images/tack/team-penning-saddle.png',
  'rodeo-saddle': '/images/tack/rodeo-saddle.png',
  'rodeo-bridle': '/images/tack/rodeo-bridle.png',
  'show-halter': '/images/tack/show-halter.png',
  'show-lead-rope': '/images/tack/show-lead-rope.png',
});

const slug = discipline => discipline.toLowerCase().replaceAll(' ', '-');

function disciplineSaddleOrHarness(discipline) {
  const harness = harnessDisciplines.has(discipline);
  // Fine Harness already says what it is; the others take the noun.
  const name = discipline.endsWith('Harness')
    ? discipline
    : `${discipline} ${harness ? 'Harness' : 'Saddle'}`;
  const id = slug(name);
  return {
    id,
    category: 'saddle',
    name,
    description: harness
      ? `A harness built for ${discipline}, worn where other disciplines use a saddle.`
      : `A saddle made for ${discipline} and no other discipline.`,
    cost: tackPrice,
    bonus: tackBonusLabel([discipline]),
    tier: 'quality',
    disciplines: [discipline],
    // Only a harness counts in the saddle place in a driving discipline (Q-DESK-529 C).
    ...(harness ? { harness: true } : {}),
    ...(keptImage[id] ? { image: keptImage[id] } : {}),
  };
}

function disciplineBridle(discipline) {
  const id = `${slug(discipline)}-bridle`;
  return {
    id,
    category: 'bridle',
    name: `${discipline} Bridle`,
    description: `A bridle made for ${discipline} and no other discipline.`,
    cost: tackPrice,
    bonus: tackBonusLabel([discipline]),
    tier: 'quality',
    disciplines: [discipline],
    ...(keptImage[id] ? { image: keptImage[id] } : {}),
  };
}

export const disciplineSaddles = allDisciplines.map(disciplineSaddleOrHarness);
export const disciplineBridles = allDisciplines.map(disciplineBridle);

/**
 * Saddles and bridles that were shared by several disciplines before the
 * one-discipline ruling (q02). Players may still have them on a horse, so they
 * keep working as hidden aliases of the single-discipline item named by
 * `target` (the first discipline they listed) at the one saddle-and-bridle price.
 * `racing-bridle` kept its id on the Racing bridle and needs no alias.
 */
const retiredSharedTack = Object.freeze([
  { id: 'jumping-saddle', target: 'show-jumping-saddle' },
  { id: 'western-saddle', target: 'western-pleasure-saddle' },
  { id: 'racing-exercise-saddle', target: 'racing-saddle' },
  { id: 'snaffle-bridle', target: 'dressage-bridle' },
  { id: 'hackamore', target: 'western-pleasure-bridle' },
  { id: 'double-bridle', target: 'dressage-bridle' },
  { id: 'figure-eight-bridle', target: 'show-jumping-bridle' },
]);

export const retiredSharedAliases = retiredSharedTack.map(({ id, target }) => {
  const item = [...disciplineSaddles, ...disciplineBridles].find(i => i.id === target);
  return { ...item, id, isLegacyAlias: true };
});

// ── Tack inventory catalog ──────────────────────────────────────────────────
