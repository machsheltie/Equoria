/**
 * The two club team events and their parts (Equoria-t6jpd.1; owner rulings Q-DESK-1018 and
 * Q-DESK-1070). Pure: no database.
 */

import { describe, it, expect } from '@jest/globals';
import { partShowOf, teamEventOf } from '../../../constants/teamEvents.mjs';
import { competitionDisciplines, isKnownDiscipline } from '../rules/disciplineRules.mjs';

const partsOf = discipline => teamEventOf(discipline).parts.map(part => [part.key, part.name, part.discipline]);

describe('the team events (Equoria-t6jpd.1)', () => {
  // The keys are the six the show_entries_team_check CHECK accepts, written out on purpose.
  it('Jousting is a knockout of the Charge, the Ring and the Turn', () => {
    expect(teamEventOf('Jousting').format).toBe('knockout');
    expect(partsOf('Jousting')).toEqual([
      ['charge', 'Charge', 'Racing'],
      ['ring', 'Ring', 'Roping'],
      ['turn', 'Turn', 'Reining'],
    ]);
  });

  it('Chariot Racing is a relay of the First Lap, the Turning Posts and the Last Lap', () => {
    expect(teamEventOf('Chariot Racing').format).toBe('relay');
    expect(partsOf('Chariot Racing')).toEqual([
      ['firstLap', 'First Lap', 'Combined Driving'],
      ['turningPosts', 'Turning Posts', 'Fine Harness'],
      ['lastLap', 'Last Lap', 'Harness Racing'],
    ]);
  });

  it('judges every part as a real competition discipline, and neither event is one itself', () => {
    for (const discipline of ['Jousting', 'Chariot Racing']) {
      expect(competitionDisciplines).not.toContain(discipline);
      for (const part of teamEventOf(discipline).parts) {
        expect([part.key, isKnownDiscipline(part.discipline)]).toEqual([part.key, true]);
      }
    }
  });

  it.each(['Racing', 'jousting', 'toString', '', null, undefined])('refuses %p as a team event', name => {
    expect(() => teamEventOf(name)).toThrow('Not a team event');
  });
});

describe('partShowOf (Equoria-t6jpd.1)', () => {
  const show = Object.freeze({ id: 5, name: 'Winter Court', showType: 'team', discipline: 'Jousting' });

  it("gives the same show, judged as a ridden show in the part's discipline", () => {
    expect(partShowOf(show, 'ring')).toEqual({
      id: 5,
      name: 'Winter Court',
      showType: 'ridden',
      discipline: 'Roping',
    });
    expect(show.discipline).toBe('Jousting');
  });

  it.each(['firstLap', 'Ring', '', undefined])("refuses %p, which is not one of the show's parts", part => {
    expect(() => partShowOf(show, part)).toThrow('is not a part of Jousting');
  });

  it('refuses a show that is not a team event', () => {
    expect(() => partShowOf({ ...show, discipline: 'Racing' }, 'ring')).toThrow('Not a team event');
  });
});
