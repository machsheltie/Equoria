/**
 * Refine Roster's counts and words (Equoria-1sx3d.8): every count is what the
 * choice really leaves, and the message for "nothing matches" names the reason
 * and offers a fix that works.
 */
import { describe, expect, it } from 'vitest';
import type { HorseCardData } from '@/lib/api-client';
import type { RiderAssignment } from '@/lib/api/types';
import { noRosterFilters, type RosterChoices, type RosterFilterValues } from '../rosterOrder';
import {
  narrowRoster,
  refineOptions,
  rosterBarnWords,
  rosterNoMatch,
  rosterSummaryWords,
} from '../rosterRefine';

const today = new Date().toISOString();
const horse = (id: number, name: string, facts: Partial<Record<string, unknown>> = {}) => ({
  ...{ id, name, sex: 'Mare', ageYears: 6, temperament: 'Calm', healthStatus: 'Good' },
  ...{ lastFedDate: today, lastShod: today, lastGroomed: today, lastVettedDate: today },
  breed: { id: 1, name: 'Arabian' },
  ...facts,
});
const shire = { breed: { id: 2, name: 'Shire' } };
const mares = [
  horse(1, 'Aster'),
  horse(2, 'Birch', { lastFedDate: null }),
  horse(3, 'Cedar', { lastFedDate: null, temperament: 'Bold' }),
  horse(4, 'Dune', { ageYears: 12 }),
] as unknown as HorseCardData[];
const colt = horse(5, 'Elm', { ...shire, sex: 'Colt', ageYears: 1 }) as unknown as HorseCardData;
const stable = [...mares, colt];
const assignments = [
  { id: 1, riderId: 7, horseId: 1, riderName: 'Mira', isActive: true },
  { id: 2, riderId: 8, horseId: 2, riderName: 'Tobias', isActive: false },
] as unknown as RiderAssignment[];

const choose = (filters: Partial<RosterFilterValues>, search = ''): RosterChoices => ({
  filters: { ...noRosterFilters, ...filters },
  search,
  order: 'oldest',
});
const barn = rosterBarnWords('mares');
const noMatch = (choices: RosterChoices, horses = mares) =>
  rosterNoMatch(barn, horses, choices, assignments, Date.now());

describe('the count beside a choice', () => {
  it('is what choosing it leaves, for every choice of every filter, with a search on', () => {
    const start = choose({ health: 'needsCare', temperament: 'Bold' }, 'e');
    const options = refineOptions(stable, mares, start, assignments, Date.now());
    expect(Object.keys(options)).toEqual(['breed', 'age', 'health', 'temperament', 'rider']);
    for (const [key, choices] of Object.entries(options)) {
      for (const { value, count } of choices) {
        const chosen = { ...start, filters: { ...start.filters, [key]: value } };
        expect(count, `${key} ${value}`).toBe(
          narrowRoster(mares, chosen, assignments, Date.now()).length
        );
      }
    }
  });

  it('keeps choices that leave no horse, with a 0', () => {
    const { breed } = refineOptions(stable, mares, choose({}), assignments, Date.now());
    expect(breed).toEqual([
      { value: '', label: 'Any breed', count: 4 },
      { value: 'Arabian', label: 'Arabian', count: 4 },
      { value: 'Shire', label: 'Shire', count: 0 },
    ]);
  });
});

it('lists health from the best to the worst, in its own words', () => {
  const healths = ['Bad', 'Good', 'Excellent', 'Very Good', 'Fair'];
  const horses = healths.map((healthStatus, index) =>
    horse(index, `Horse ${index}`, { healthStatus })
  ) as unknown as HorseCardData[];
  const { health } = refineOptions(horses, horses, choose({}), assignments, Date.now());
  expect(health.map(({ label }) => label)).toEqual([
    ...['Any', 'Needs care', 'Cared for'],
    ...['Excellent', 'Very Good', 'Good', 'Fair', 'Bad'],
  ]);
});

describe('the summary line', () => {
  const words = (choices: RosterChoices, open = barn) =>
    rosterSummaryWords(open, mares, choices, assignments, Date.now());

  it('is nothing when nothing is narrowed', () => {
    expect(words(choose({}))).toBeNull();
    expect(words(choose({}, '  '))).toBeNull();
  });

  it('names the barn, every choice, and how many are left', () => {
    expect(words(choose({ breed: 'Arabian', health: 'needsCare' }))).toBe(
      'Mares · Arabian · Needs care: 2 of 4'
    );
    expect(words(choose({ rider: '7' }, 'ast'))).toBe('Mares · Rider: Mira · “ast”: 1 of 4');
    expect(words(choose({ age: '3to20' }), rosterBarnWords('all'))).toBe(
      'All horses · 3 to 20: 4 of 4'
    );
    expect(words(choose({ age: '3to20' }), rosterBarnWords('custom:4', 'Show String'))).toBe(
      'Show String · 3 to 20: 4 of 4'
    );
  });
});

describe('when nothing matches', () => {
  it('names the choice no horse has, and offers to take it off', () => {
    const answer = noMatch(choose({ breed: 'Shire' }));
    expect(answer.title).toBe('No mares match this filter');
    expect(answer.reason).toBe('You have 4 mares; none are Shire.');
    expect(answer.fix).toBeNull(); // Clear All Filters does the same
  });

  it('counts what the player does have beside it', () => {
    const answer = noMatch(choose({ breed: 'Shire', health: 'needsCare' }));
    expect(answer.title).toBe('No mares match these 2 filters');
    expect(answer.reason).toBe('You have 4 mares: 2 need care and none are Shire.');
    expect(answer.fix?.label).toBe('Remove Shire');
    expect(narrowRoster(mares, answer.fix!.choices, assignments, Date.now())).toHaveLength(2);
    expect(answer.fix!.choices.order).toBe('oldest');
  });

  it('says so when each has horses but no horse has them all', () => {
    const two = noMatch(choose({ temperament: 'Bold', rider: '7' }));
    expect(two.reason).toBe(
      'You have 4 mares: 1 is Bold and 1 is ridden by Mira, but none match both.'
    );
    const three = noMatch(choose({ temperament: 'Bold', rider: '7', age: '3to20' }));
    expect(three.reason).toBe(
      'You have 4 mares: 4 are 3 to 20, 1 is Bold and 1 is ridden by Mira, but none match all 3.'
    );
  });

  it('offers no fix when no single one brings a horse back', () => {
    const answer = noMatch(choose({ breed: 'Shire', age: '21plus' }));
    expect(answer.reason).toBe('You have 4 mares: none are Shire and none are 21 or older.');
    expect(answer.fix).toBeNull();
  });

  it('knows when the search is the reason', () => {
    const alone = noMatch(choose({}, 'zeph'));
    expect(alone.title).toBe('No mares match your search');
    expect(alone.reason).toBe('You have 4 mares; none have “zeph” in their name.');
    expect(alone.clearLabel).toBe('Clear Search');
    expect(alone.fix).toBeNull();

    const both = noMatch(choose({ breed: 'Arabian' }, 'zeph'));
    expect(both.title).toBe('No mares match your search and this filter');
    expect(both.clearLabel).toBe('Clear Search and Filters');
    expect(both.fix?.label).toBe('Clear Search');
    expect(narrowRoster(mares, both.fix!.choices, assignments, Date.now())).toHaveLength(4);
  });

  it('works for a barn of the player, and for one horse', () => {
    const own = rosterNoMatch(
      rosterBarnWords('custom:4', 'Show String'),
      [mares[0]],
      choose({ breed: 'Shire' }),
      assignments,
      Date.now()
    );
    expect(own.title).toBe('No horses in Show String match this filter');
    expect(own.reason).toBe('You have 1 horse in Show String; it is not Shire.');
  });
});
