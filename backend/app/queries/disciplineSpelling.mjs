/**
 * The one name of a competition discipline a show was stored under (Equoria-bdpvw): shows
 * hold older spellings ('show-jumping'), and players read the bible's name only.
 */
import { competitionDisciplines } from '../../modules/competition/index.mjs';

const spellingKey = text => text.toLowerCase().replace(/[^a-z0-9]/g, '');
const disciplineBySpelling = new Map(competitionDisciplines.map(name => [spellingKey(name), name]));

/**
 * @param {string} discipline - as stored on the show
 * @returns {string|null} the discipline's name, or null when it is none of the 24
 */
export function competitionDisciplineNamed(discipline) {
  return disciplineBySpelling.get(spellingKey(discipline)) ?? null;
}
