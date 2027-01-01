/**
 * The words beside a foal on the Progeny tab (Equoria-vdsgk.2; design of 2026-12-22, section 3):
 * its honors, then its one best show result. The server picks the result; these are only words.
 */

import { describe, it, expect } from 'vitest';
import { progenyHonorsLine, progenyResultLine } from '../progenyWords';
import type { ProgenyHonor, ProgenyResult } from '@/lib/api/horses';

const honor = (parts: Partial<ProgenyHonor>): ProgenyHonor => ({
  id: 90,
  hallOfFame: false,
  conformationTitle: null,
  rank: null,
  result: null,
  ...parts,
});

const result = (parts: Partial<ProgenyResult>): ProgenyResult => ({
  event: null,
  showType: 'ridden',
  discipline: 'Dressage',
  placement: 1,
  showName: 'Moonlit Cup',
  date: '2026-12-20T08:10:00.000Z',
  moreTitles: 0,
  ...parts,
});

describe('progenyHonorsLine', () => {
  it('says Hall of Fame, then the Conformation title', () => {
    expect(progenyHonorsLine(honor({ hallOfFame: true, conformationTitle: 'Noteworthy' }))).toBe(
      'Hall of Fame · Conformation title: Noteworthy'
    );
    expect(progenyHonorsLine(honor({ hallOfFame: true }))).toBe('Hall of Fame');
    expect(progenyHonorsLine(honor({ conformationTitle: 'Distinguished' }))).toBe(
      'Conformation title: Distinguished'
    );
  });

  it('names the rank after Hall of Fame, with its kind of competition and the word rank', () => {
    const elite = { showType: 'ridden', discipline: 'Dressage', rank: 'elite' };
    expect(
      progenyHonorsLine(honor({ hallOfFame: true, conformationTitle: 'Noteworthy', rank: elite }))
    ).toBe('Hall of Fame · Elite rank in Dressage · Conformation title: Noteworthy');
    expect(
      progenyHonorsLine(honor({ rank: { showType: null, discipline: null, rank: 'renowned' } }))
    ).toBe('Renowned rank');
    // "Distinguished" is a Conformation title too.
    expect(
      progenyHonorsLine(
        honor({
          conformationTitle: 'Distinguished',
          rank: { showType: null, discipline: null, rank: 'distinguished' },
        })
      )
    ).toBe('Distinguished rank · Conformation title: Distinguished');
  });

  it.each([
    ['conformation', 'Conformation', 'Legendary rank in Conformation'],
    ['parade', 'Parade', 'Legendary rank in Parade'],
    ['ridden', 'Show Jumping', 'Legendary rank in Show Jumping'],
  ])('names a %s rank', (showType, discipline, words) => {
    expect(progenyHonorsLine(honor({ rank: { showType, discipline, rank: 'legendary' } }))).toBe(
      words
    );
  });

  it('never prints a rank it does not know', () => {
    expect(
      progenyHonorsLine(honor({ rank: { showType: null, discipline: null, rank: 'mythic' } }))
    ).toBeNull();
  });

  it('says nothing for a foal with no honors', () => {
    expect(progenyHonorsLine(honor({ result: result({}) }))).toBeNull();
  });
});

describe('progenyResultLine', () => {
  const march8 = '2027-03-08T08:10:00.000Z';

  it.each([
    ['Championship', 'Won the Dressage Championship, March 8, 2027'],
    ['Prestige Invitational', 'Won the Dressage Prestige Invitational, March 8, 2027'],
    ['Registry Championship', 'Won the Dressage Registry Championship, March 8, 2027'],
    ['Seasonal Championship', 'Won the Dressage Seasonal Championship, March 8, 2027'],
    ['Qualifier', 'Won the Dressage Qualifier, March 8, 2027'],
  ])('names a win of the %s', (event, words) => {
    expect(progenyResultLine(result({ event, date: march8 }))).toBe(words);
  });

  it.each([
    [2, 'Second in the Dressage Championship, March 8, 2027'],
    [3, 'Third in the Dressage Championship, March 8, 2027'],
  ])('names place %i in a major event', (placement, words) => {
    expect(progenyResultLine(result({ event: 'Championship', placement, date: march8 }))).toBe(
      words
    );
  });

  it.each([
    [1, ', and one more title'],
    [2, ', and two more titles'],
    [9, ', and nine more titles'],
    [12, ', and 12 more titles'],
  ])('counts %i further titles after a title won', (moreTitles, ending) => {
    expect(progenyResultLine(result({ event: 'Championship', moreTitles, date: march8 }))).toBe(
      `Won the Dressage Championship, March 8, 2027${ending}`
    );
  });

  it('names the show of an ordinary win, ridden, in Conformation and in a Parade', () => {
    expect(progenyResultLine(result({}))).toBe('Won Dressage at Moonlit Cup, December 20, 2026');
    expect(
      progenyResultLine(result({ showType: 'conformation', discipline: 'Conformation' }))
    ).toBe('Won in Conformation at Moonlit Cup, December 20, 2026');
    expect(progenyResultLine(result({ showType: 'parade', discipline: 'Parade' }))).toBe(
      'Won the Parade at Moonlit Cup, December 20, 2026'
    );
  });

  it('gives the day on the game clock, Eastern', () => {
    // 3 a.m. UTC on March 9 is still the evening of March 8 in the game.
    expect(
      progenyResultLine(result({ event: 'Championship', date: '2027-03-09T03:00:00.000Z' }))
    ).toBe('Won the Dressage Championship, March 8, 2027');
  });

  it('never calls a title winner a Champion, which is a Conformation title', () => {
    expect(progenyResultLine(result({ event: 'Championship' }))).not.toMatch(/\bChampion\b/);
  });
});
