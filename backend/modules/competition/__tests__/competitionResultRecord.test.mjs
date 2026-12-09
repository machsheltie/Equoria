/**
 * competitionResultRecord.test.mjs (Equoria-q4uem.10, design §6)
 *
 * Pure tests of the result-record shape guards and the horse show-row
 * projection. `statGains` holds two different shapes (a ridden stat gain and a
 * conformation ribbon) and legacy rows may hold anything, so the guards must
 * reject every shape that is not exactly theirs. The integration tests reach
 * some of these cases only through ownership filtering; these pin the guards
 * themselves.
 */

import { describe, it, expect } from '@jest/globals';
import {
  readStatGain,
  readConformationAward,
  toHorseShowRow,
  toResultView,
} from '../services/competitionResultRecord.mjs';

describe('readStatGain', () => {
  it('reads a ridden stat gain', () => {
    expect(readStatGain({ stat: 'focus', gain: 1 })).toEqual({ stat: 'focus', gain: 1 });
  });

  it('returns null for a conformation ribbon shape', () => {
    expect(readStatGain({ ribbon: 'Blue', titlePoints: 10 })).toBeNull();
  });

  it('returns null when the stat is not a string', () => {
    expect(readStatGain({ stat: 7 })).toBeNull();
    expect(readStatGain({ stat: 7, gain: 1 })).toBeNull();
  });

  it('returns null for a non-integer gain', () => {
    expect(readStatGain({ stat: 'focus', gain: 1.5 })).toBeNull();
    expect(readStatGain({ stat: 'focus', gain: '1' })).toBeNull();
  });

  it('returns null for null, arrays and primitives', () => {
    expect(readStatGain(null)).toBeNull();
    expect(readStatGain([{ stat: 'focus', gain: 1 }])).toBeNull();
    expect(readStatGain('focus')).toBeNull();
  });
});

describe('legacy JSON-string statGains (written by resultModelService.saveResult, no production callers)', () => {
  it('reads a stringified stat gain or ribbon, and rejects an unparseable string', () => {
    expect(readStatGain(JSON.stringify({ stat: 'speed', gain: 1 }))).toEqual({ stat: 'speed', gain: 1 });
    expect(readConformationAward(JSON.stringify({ ribbon: 'Blue', titlePoints: 10 }))).toEqual({
      ribbon: 'Blue',
      titlePoints: 10,
    });
    expect(readStatGain('{not json')).toBeNull();
    expect(readStatGain(JSON.stringify([{ stat: 'speed', gain: 1 }]))).toBeNull();
  });
});

describe('readConformationAward', () => {
  it('reads a ribbon award and rejects a stat-gain shape', () => {
    expect(readConformationAward({ ribbon: 'Red', titlePoints: 7 })).toEqual({ ribbon: 'Red', titlePoints: 7 });
    expect(readConformationAward({ stat: 'focus', gain: 1 })).toBeNull();
    expect(readConformationAward({ ribbon: 'Red', titlePoints: 7.5 })).toBeNull();
  });
});

describe('toHorseShowRow', () => {
  const upcomingShow = {
    id: 12,
    name: 'Harvest Moon Dressage',
    discipline: 'Dressage',
    showType: 'ridden',
    status: 'open',
    runDate: new Date('2026-10-20T07:00:00.000Z'),
  };

  it('shows an upcoming show with its scheduled date and every outcome unknown', () => {
    expect(toHorseShowRow(upcomingShow, null)).toEqual({
      showId: 12,
      showName: 'Harvest Moon Dressage',
      competitionType: { showType: 'ridden', discipline: 'Dressage' },
      status: 'upcoming',
      date: '2026-10-20T07:00:00.000Z',
      placement: null,
      horsePointsAwarded: null,
      winnings: null,
      statGain: null,
      conformationAward: null,
    });
  });

  it('marks a show being settled as running', () => {
    expect(toHorseShowRow({ ...upcomingShow, status: 'executing' }, null).status).toBe('running');
  });
});

describe('toResultView', () => {
  const baseRow = {
    id: 42,
    horseId: 7,
    placement: 1,
    score: '88.50',
    prizeWon: '500.00',
    runDate: new Date('2026-10-20T07:00:00.000Z'),
    discipline: 'Dressage',
    statGains: { stat: 'focus', gain: 1 },
    horsePointsAwarded: 30,
    horse: { name: 'Starlight', userId: 'buyer-id', user: { username: 'buyerName' } },
    entrant: { username: 'sellerName' },
  };

  it('derives ownerName from entrant, never from the horse current owner', () => {
    const view = toResultView(baseRow, 'observer-id');
    expect(view.ownerName).toBe('sellerName');
  });

  it('returns null ownerName when entrant is absent without falling back to horse owner', () => {
    const view = toResultView({ ...baseRow, entrant: null }, 'observer-id');
    expect(view.ownerName).toBeNull();
  });

  // Equoria-j52zs: the entrant keeps the result (q256); the current owner sees the stat gain (R7).
  const soldRow = { ...baseRow, entrantUserId: 'seller-id' };

  it('marks the entry as the seller’s, without the stat gain of the horse she sold', () => {
    const view = toResultView(soldRow, 'seller-id');
    expect(view).toMatchObject({ isViewerEntry: true, isViewerHorse: false, statGain: null });
  });

  it('gives the buyer the stat gain of the horse she owns, but not the entry', () => {
    const view = toResultView(soldRow, 'buyer-id');
    expect(view).toMatchObject({
      isViewerEntry: false,
      isViewerHorse: true,
      statGain: { stat: 'focus', gain: 1 },
    });
  });

  it('reads a null entrant as the horse owner’s entry, and no one else’s (Q-DESK-537 A)', () => {
    const noEntrant = { ...soldRow, entrantUserId: null };
    expect(toResultView(noEntrant, 'buyer-id')).toMatchObject({ isViewerEntry: true, isViewerHorse: true });
    expect(toResultView(noEntrant, 'seller-id')).toMatchObject({ isViewerEntry: false, isViewerHorse: false });
  });

  it('gives a signed-out viewer neither flag', () => {
    const view = toResultView(soldRow, undefined);
    expect(view).toMatchObject({ isViewerEntry: false, isViewerHorse: false, statGain: null });
  });

  it('never puts the entrant’s account id in the view', () => {
    const view = toResultView(soldRow, 'seller-id');
    expect(JSON.stringify(view)).not.toContain('seller-id');
  });
});
