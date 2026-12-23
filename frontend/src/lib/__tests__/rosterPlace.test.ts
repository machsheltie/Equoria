/**
 * What the stable page remembers in this browser tab ends with its player
 * (Equoria-7ho8q.6.12): the first-day card too, which the next player to sign in
 * would otherwise be shown.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import {
  claimRosterPlace,
  forgetRosterPlace,
  readRosterPlace,
  saveRosterPlace,
} from '../rosterPlace';

const isFirstDay = () => sessionStorage.getItem('equoria-day1') === '1';

beforeEach(() => {
  sessionStorage.clear();
  claimRosterPlace('1');
  saveRosterPlace({ search: 'barn=mares', page: 1, scroll: 300 });
  sessionStorage.setItem('equoria-day1', '1');
});

describe('the first-day card and the kept places', () => {
  it('stay while the same player plays on', () => {
    claimRosterPlace('1');
    expect(isFirstDay()).toBe(true);
    expect(readRosterPlace()?.scroll).toBe(300);
  });

  it('go at log out and at the end of a session', () => {
    forgetRosterPlace();
    expect(isFirstDay()).toBe(false);
    expect(readRosterPlace()).toBeNull();
  });

  it('go when the server names another player', () => {
    claimRosterPlace('2');
    expect(isFirstDay()).toBe(false);
    expect(readRosterPlace()).toBeNull();
  });
});
