/**
 * The Prestige words that several parts of the game share (Equoria-jyf8c.4): the six ranks in
 * order, the kind of competition a result belongs to, and how far up the ladder an event class
 * counts. The points, results and career paths each rank asks for are in
 * modules/horses/rules/horsePrestigeRankRules.mjs.
 *
 * Every value here is a code the database stores. None of them is a word for players: a screen
 * needs its own authored label.
 */

import { disciplineValues } from './schema.mjs';

/** Bible volume 13, Prestige credential ladder, lowest first. The database accepts only these. */
export const prestigeRanks = Object.freeze([
  'recognized',
  'accomplished',
  'distinguished',
  'elite',
  'renowned',
  'legendary',
]);

function rankPosition(rank) {
  const position = prestigeRanks.indexOf(rank);
  if (position === -1) {
    throw new Error(`Unknown Prestige rank: ${rank}`);
  }
  return position;
}

/**
 * Whether a held rank is enough where `needed` is asked for. A rank the game does not know, or
 * one that was not read (undefined), throws.
 *
 * @param {string|null} held - null for a horse without a rank
 * @param {string} needed
 * @returns {boolean}
 */
export function prestigeRankAtLeast(held, needed) {
  const neededPosition = rankPosition(needed);
  return held !== null && rankPosition(held) >= neededPosition;
}

/** A horse's Prestige over every kind of competition together. */
export const overallPrestigeScope = Object.freeze({
  scopeKey: 'overall',
  showType: null,
  discipline: null,
});

/** Conformation Shows are one kind of competition and Parades another, as in the entry rules. */
const singleKindDisciplines = new Map([
  ['conformation', 'Conformation'],
  ['parade', 'Parade'],
]);

/**
 * The kind of competition a show or ledger row belongs to: its own discipline for a ridden
 * show, one kind for all Conformation Shows and one for all Parades, whatever riding discipline
 * the row names. Totals and ranks must be kept by this scope, never by the row's own discipline.
 * A ridden discipline the game does not have throws: a misspelled one would otherwise be a kind
 * of competition of its own, with ranks of its own.
 *
 * @param {{ showType: string, discipline: string }} row
 * @returns {{ scopeKey: string, showType: string, discipline: string }} as a rank row stores it
 */
export function prestigeScopeOf({ showType, discipline }) {
  const scopeDiscipline =
    showType === 'ridden'
      ? disciplineValues.find(known => known === discipline)
      : singleKindDisciplines.get(showType);
  if (!scopeDiscipline) {
    throw new Error(`No Prestige scope for show type ${showType}, discipline ${discipline}`);
  }
  return {
    scopeKey: `${showType}/${scopeDiscipline}`,
    showType,
    discipline: scopeDiscipline,
  };
}

/** Bible volume 13: which event classes give credentials, and which of them are major events. */
const credentialLevels = new Map([
  ['regular', null],
  ['seasonalEvent', null],
  ['qualifier', 'qualifier'],
  ['championship', 'championship'],
  ['prestigeInvitational', 'major'],
  ['registryChampionship', 'major'],
  ['seasonalChampionship', 'major'],
]);

/**
 * @param {string} eventClass - as stored on the show and the ledger row
 * @returns {'qualifier'|'championship'|'major'|null} null for a class that gives no credentials
 */
export function credentialLevelOf(eventClass) {
  const level = credentialLevels.get(eventClass);
  if (level === undefined) {
    throw new Error(`Unknown Prestige event class: ${eventClass}`);
  }
  return level;
}
