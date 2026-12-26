/**
 * The stable page's one clock (Equoria-7ho8q.6.13): it moves at midnight in the game's
 * own Eastern time, when a horse's rest ends and when the player comes back to the
 * page, and the cards are drawn again then and at no other time.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, renderHook, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type * as StatePill from '../statePill';
import { statePill } from '../statePill';
import { useStableClock } from '../useStableClock';
import {
  beside,
  card,
  cards,
  daysAgo,
  horse,
  nowSays,
  open,
  seen,
  serve,
  screenIs,
  tab,
} from './stablePageHelpers';

// The real one, counted: each card asks it once each time it is drawn.
vi.mock('../statePill', async (original) => {
  const real = await original<typeof StatePill>();
  return { ...real, statePill: vi.fn(real.statePill) };
});

const cardDrawings = () => vi.mocked(statePill).mock.calls.length;
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const minute = 60_000;
const hour = 60 * minute;

/** 11:30 PM Eastern on December 23, already the 24th in UTC. */
const lateEvening = Date.parse('2026-12-24T04:30:00Z');

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  screenIs(1440);
  vi.useFakeTimers({ now: lateEvening, shouldAdvanceTime: true });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const evening = () => [
  horse(1, 'Aster', { breedingState: 'inFoal', inFoalSinceDate: '2026-12-21T15:00:00Z' }),
  horse(2, 'Birch', { breedingState: 'resting', breedingCooldownEndsAt: '2026-12-25T15:00:00Z' }),
];
/** Settles the reads, so that only the clock moves after it. */
async function openPage(horses: object[], trainable: object[] = []) {
  serve({ horses, trainable });
  open();
  await waitFor(() => expect(cards()).toHaveLength(horses.length));
  await wait(2000);
}

describe('at midnight', () => {
  it('turns the days, the dots and the heart at Eastern midnight, not before', async () => {
    await openPage(evening());
    expect(card('Aster')).toHaveAccessibleName(/In Foal, 5 days left$/);
    expect(card('Birch')).toHaveAccessibleName(/Resting, 2 days left$/);
    expect(document.querySelector('.stable-plate')).toHaveTextContent('2/2 Fed');

    await wait(28 * minute);
    expect(card('Aster')).toHaveAccessibleName(/In Foal, 5 days left$/);

    await wait(3 * minute);
    expect(card('Aster')).toHaveAccessibleName(/In Foal, 4 days left, needs feed$/);
    expect(card('Birch')).toHaveAccessibleName(/Resting, 1 day left, needs feed$/);
    expect(card('Birch').querySelector('.stable-card__heart')).not.toBeNull();
    expect(document.querySelector('.stable-plate')).toHaveTextContent('0/2 Fed');
  });

  it('asks the server for the new ages and for who can train', async () => {
    await openPage(evening());
    nowSays({
      horses: [horse(1, 'Aster', { ageYears: 7 })],
      trainable: [{ id: 1, canTrain: true }],
    });
    await wait(31 * minute);
    await waitFor(() => expect(card('Aster')).toHaveAccessibleName(/7 years/));
    await waitFor(() => expect(card('Aster')).toHaveAccessibleName(/Ready to Train/));
  });

  it('leaves the cards alone until then', async () => {
    await openPage(evening());
    const drawn = cardDrawings();
    await wait(25 * minute);
    expect(cardDrawings()).toBe(drawn);
    await wait(6 * minute);
    expect(cardDrawings()).toBeGreaterThan(drawn);
  });
});

describe('when a rest ends', () => {
  const ends = new Date(lateEvening + 10 * minute).toISOString();
  it('the horse is ready to train, without a new answer', async () => {
    const resting = { id: 1, age: 6, canTrain: false, nextEligibleAt: ends };
    await openPage([horse(1, 'Aster', { trainingCooldown: ends })], [resting]);
    expect(card('Aster')).not.toHaveAccessibleName(/Ready/);
    await wait(9 * minute);
    expect(card('Aster')).not.toHaveAccessibleName(/Ready/);
    await wait(minute);
    expect(card('Aster')).toHaveAccessibleName(/Ready to Train/);
  });
});

describe('with a new answer', () => {
  it.each(['horses', 'trainable'] as const)('the clock moves to that moment: %s', async (which) => {
    const answers = { horses: [], trainable: [] };
    const queries = new QueryClient();
    const { result, rerender } = renderHook(
      ({ horses, trainable }) => useStableClock(horses, trainable),
      {
        initialProps: answers,
        wrapper: ({ children }) => (
          <QueryClientProvider client={queries}>{children}</QueryClientProvider>
        ),
      }
    );
    const opened = result.current;
    await wait(10 * minute);
    rerender(answers);
    expect(result.current, 'no new answer').toBe(opened);
    rerender({ ...answers, [which]: [] });
    expect(result.current).toBeGreaterThanOrEqual(opened + 10 * minute);
  });

  it('a mare bred since the page was opened has all seven days left', async () => {
    await openPage([horse(1, 'Aster')]);
    await wait(10 * minute);
    const bred = { breedingState: 'inFoal', inFoalSinceDate: new Date().toISOString() };
    nowSays({ horses: [horse(1, 'Aster', bred)] });
    void seen.queries.refetchQueries({ queryKey: ['horses'], exact: true });
    await waitFor(() => expect(card('Aster')).toHaveAccessibleName(/In Foal/));
    expect(card('Aster')).toHaveAccessibleName(/In Foal, 7 days left$/);
  });
});

describe('on coming back to the page', () => {
  it.each([
    ['the tab', () => document.dispatchEvent(new Event('visibilitychange'))],
    ['a page the browser kept', () => window.dispatchEvent(new Event('pageshow'))],
  ])('the days are right at once: %s', async (_what, comeBack) => {
    await openPage(evening());
    // The computer slept: the hours passed, and no timer ran.
    vi.setSystemTime(lateEvening + 8 * hour);
    expect(card('Aster')).toHaveAccessibleName(/In Foal, 5 days left$/);
    act(() => void comeBack());
    expect(card('Aster')).toHaveAccessibleName(/In Foal, 4 days left/);
  });
});

describe('an old needs-care link', () => {
  it('counts from the moment the cards are drawn for, not from a clock of its own', async () => {
    serve({ horses: evening() });
    open('/?show=needs-care');
    const note = () => screen.getByTestId('roster-arrival');
    await waitFor(() => expect(note()).toHaveTextContent('Requires Care: 0 of 2'));
    await wait(2000);
    // Midnight has passed and the page has not turned yet: no timer ran.
    vi.setSystemTime(lateEvening + 8 * hour);
    act(() => tab('Mares').click());
    await waitFor(() => expect(tab('Mares')).toHaveAttribute('aria-selected', 'true'));
    expect(note()).toHaveTextContent('Requires Care: 0 of 2');
    expect(cards()).toEqual([]);
  });
});

describe('Needs Care after midnight, before the page has turned', () => {
  const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
  const summary = () => document.querySelector('.stable-summary__words')?.textContent;

  it('See all, the filter, its line and the count in Refine all say the same', async () => {
    await openPage(
      Array.from({ length: 12 }, (_, i) =>
        horse(i + 1, `Horse ${i + 1}`, i < 8 ? { lastFedDate: daysAgo(1) } : {})
      )
    );
    // No timer ran: the page still stands on the evening, when four are cared for.
    vi.setSystemTime(lateEvening + 8 * hour);

    press(/^Refine/);
    const refine = within(screen.getByRole('region', { name: 'Refine' }));
    const needsCare = refine.getByRole('radio', { name: /^Needs care/ });
    expect(needsCare).toHaveAccessibleDescription('8 horses');
    press('Close');

    fireEvent.click(within(beside()!).getByRole('button', { name: /^See all 8/ }));
    await waitFor(() => expect(summary()).toBe('Needs care: 8 of 12'));
    expect(cards()).toHaveLength(8);
    expect(screen.getByText('8 horses found')).toBeInTheDocument();

    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    expect(summary()).toBe('Needs care: 12 of 12');
    expect(cards()).toHaveLength(12);
  });

  it('nobody found, and why, goes by the same moment', async () => {
    await openPage(evening());
    vi.setSystemTime(lateEvening + 8 * hour);
    press('Needs Care');
    await waitFor(() => expect(summary()).toBe('Needs care: 0 of 2'));
    expect(within(beside()!).getByText('Everyone is cared for tonight.')).toBeInTheDocument();
    expect(cards()).toEqual([]);
    expect(screen.getByText('You have 2 horses; none need care.')).toBeInTheDocument();
  });
});

describe('the countdown in the list', () => {
  const ends = new Date(lateEvening + 20 * hour).toISOString();
  const resting = [{ id: 1, age: 6, canTrain: false, nextEligibleAt: ends }];
  const words = () => screen.getByRole('table').querySelector('tbody')!.textContent;

  it('moves by the minute', async () => {
    localStorage.setItem('stableViewMode', 'list');
    serve({ horses: [horse(1, 'Aster')], trainable: resting });
    open();
    await waitFor(() => expect(screen.getByRole('table')).toHaveTextContent('20h 0m'));
    await wait(3 * minute);
    expect(words()).toContain('19h 57m');
  });

  it('does not draw the cards again', async () => {
    await openPage([horse(1, 'Aster')], resting);
    const drawn = cardDrawings();
    await wait(5 * minute);
    expect(cardDrawings()).toBe(drawn);
    expect(seen.address).toBe('/');
  });
});
