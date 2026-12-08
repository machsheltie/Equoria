/**
 * tackCountsIn.test.mjs (Equoria-szhht)
 *
 * The Tack Shop's discipline filter reads each item's `countsIn`. This pins it
 * to the show scorer: for every catalogue item, `countsIn` names exactly the
 * disciplines where tackPoints gives the item points, plus 'Conformation' when
 * conformationTackPoints does. No hand-kept list can drift from the score.
 */

import { describe, it, expect } from '@jest/globals';
import { allTackItems, tackCountsIn } from '../../economy/index.mjs';
import { competitionDisciplines } from '../rules/disciplineRules.mjs';
import { conformationTackPoints, tackPoints } from '../rules/tackScoring.mjs';

function scoredIn(item) {
  const tack = { [item.category]: item.id };
  const disciplines = competitionDisciplines.filter(d => tackPoints(tack, d) > 0);
  return conformationTackPoints(tack) > 0 ? [...disciplines, 'Conformation'] : disciplines;
}

describe('tackCountsIn matches the show scorer (Equoria-szhht)', () => {
  it.each(allTackItems().map(item => [item.id, item]))('%s counts exactly where it scores', (_id, item) => {
    expect([...tackCountsIn(item)].sort()).toEqual(scoredIn(item).sort());
  });

  it('the catalogue has scoring tack in both kinds of show, so the check is not vacuous', () => {
    const counted = allTackItems().map(tackCountsIn);
    expect(counted.some(list => list.includes('Conformation'))).toBe(true);
    expect(counted.some(list => list.includes('Dressage'))).toBe(true);
    expect(counted.some(list => list.length === 0)).toBe(true);
  });
});
