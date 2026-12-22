/**
 * The event Parades of a month's theme (Equoria-ni6lx). Owner rulings: the Head Admin says
 * how many, which disciplines and the entry fee when setting up the theme (Q-DESK-968 B,
 * Q-DESK-524). The plan is one discipline per Parade, so the list's length is how many, and
 * one fee they all charge. The game fills in neither.
 */
import { isParadeDiscipline } from './themeParadePort.mjs';

/** The entry fee bounds every show has (createEventParade refuses the same). */
const maxEntryFee = 100_000;

export function describeParades(theme) {
  return {
    disciplines: theme.paradeDisciplines,
    entryFee: theme.paradeEntryFee,
    openedAt: theme.paradesOpenedAt,
  };
}

/** Why a plan is refused, or null when it may be stored (an omitted plan is not a change). */
export function paradePlanProblem(parades) {
  if (parades === undefined) {
    return null;
  }
  const disciplines = parades?.disciplines;
  if (!Array.isArray(disciplines) || !disciplines.every(isParadeDiscipline)) {
    return 'Parades are a list with one discipline for each Parade.';
  }
  const { entryFee } = parades;
  if (
    disciplines.length > 0 &&
    (!Number.isInteger(entryFee) || entryFee < 0 || entryFee > maxEntryFee)
  ) {
    return 'The Parades need an entry fee, a whole number from 0 to 100,000.';
  }
  return null;
}

/**
 * The columns a save writes for its plan: none when it is omitted or the same, or null when
 * the set has already opened and may not change.
 */
export function paradePlanUpdate(theme, parades) {
  if (parades === undefined) {
    return {};
  }
  const paradeDisciplines = parades.disciplines;
  const paradeEntryFee = paradeDisciplines.length > 0 ? parades.entryFee : null;
  const same =
    theme?.paradeEntryFee === paradeEntryFee &&
    theme.paradeDisciplines.length === paradeDisciplines.length &&
    theme.paradeDisciplines.every((discipline, index) => discipline === paradeDisciplines[index]);
  if (same) {
    return {};
  }
  return theme?.paradesOpenedAt ? null : { paradeDisciplines, paradeEntryFee };
}
