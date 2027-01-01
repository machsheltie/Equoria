/**
 * Feed on a feeding day that is still open to a mare in foal (Equoria-xrbw9,
 * docs/features/admin-time-back.md). A time-back can put her feed clock on a day
 * she was not fed on; the server says so (feedingDayOpen) and takes the feed.
 * The real horse read, feed and buttons; MSW only at the HTTP boundary.
 */

import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { useHorse } from '@/hooks/api/useHorses';
import { server } from '@/test/msw/server';
import HorseActionBar from '../HorseActionBar';
import { normalizeHorseDetail } from '../normalizeHorseDetail';
import StallActions from '../StallActions';

const fedToday = 'Fed today. Available again at midnight Eastern time.';
const ok = (data: unknown) => HttpResponse.json({ success: true, data });

/** A mare in foal whose hunger is full and whose feed clock stands on today. */
const mare = () => ({
  id: 7,
  name: 'Comet',
  sex: 'Mare',
  age: 6,
  ageYears: 6,
  equippedFeedType: 'basic',
  lastFedDate: new Date().toISOString(),
  feedHealth: 'Excellent',
  inFoalSinceDate: new Date(Date.now() - 2 * 86_400_000).toISOString(),
});

type Buttons = typeof HorseActionBar | typeof StallActions;

function HorsePage({ Actions }: { Actions: Buttons }) {
  const { data } = useHorse(7);
  return data ? (
    <Actions
      horse={normalizeHorseDetail(data)}
      onAssignRider={() => {}}
      onListForSale={() => {}}
      refetch={() => {}}
    />
  ) : null;
}

async function feedButton(Actions: Buttons, answer: object) {
  const sent = { reads: 0, feeds: 0 };
  server.use(
    http.get('*/api/v1/horses/7', () => {
      sent.reads += 1;
      return ok({ ...mare(), ...answer });
    }),
    http.post('*/api/v1/horses/7/feed', () => {
      sent.feeds += 1;
      const { id, name, equippedFeedType, lastFedDate, feedHealth } = mare();
      return ok({
        horse: { id, name, equippedFeedType, lastFedDate, feedHealth },
        feed: { tier: 'basic', name: 'Basic Feed' },
        remainingUnits: 9,
        statBoost: null,
      });
    })
  );
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <HorsePage Actions={Actions} />
      </MemoryRouter>
    </QueryClientProvider>
  );
  return { button: await screen.findByTestId('action-feed'), sent };
}

describe.each([
  ['the Quick Actions bar', HorseActionBar],
  ['the stall', StallActions],
])('Feed in %s, with her feed clock on today (Equoria-xrbw9)', (_place, Actions) => {
  it('is on while her feeding day is open, and off once she is fed', async () => {
    const { button, sent } = await feedButton(Actions, { feedingDayOpen: true });
    expect(button).toBeEnabled();
    expect(button).toHaveAttribute('title', 'Feed this horse');

    fireEvent.click(button);
    await waitFor(() => expect(button).toHaveAttribute('title', fedToday));
    expect(button).toBeDisabled();
    // The feed itself closed the day, not a second read of her.
    expect(sent).toEqual({ reads: 1, feeds: 1 });
  });

  it.each([{ feedingDayOpen: false }, {}])('stays off when the server says %j', async (answer) => {
    const { button } = await feedButton(Actions, answer);
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('title', fedToday);
  });

  it('stays off with no feed equipped, open day or not', async () => {
    const { button } = await feedButton(Actions, { feedingDayOpen: true, equippedFeedType: null });
    expect(button).toBeDisabled();
  });
});
