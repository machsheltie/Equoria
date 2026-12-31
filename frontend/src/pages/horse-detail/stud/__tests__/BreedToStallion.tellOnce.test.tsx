/**
 * The answer to a booking is told by one part of the page, once (Equoria-aqxv4.7), in every
 * order of press, answer, leaving, coming back and sign-out, and however often React draws a
 * part or runs its effects.
 *
 * Real BreedToStallion and hooks; MSW answers at the HTTP boundary.
 */
import { StrictMode, Suspense, use, type ReactNode } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { delay, http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ApiError } from '@/lib/api-client';
import { server } from '@/test/msw/server';
import { MockAuthProvider } from '@/test/utils';
import BreedToStallion from '../BreedToStallion';

const clients: QueryClient[] = [];
/** Answers still held when a test ends. */
const held: (() => void)[] = [];
afterEach(() => {
  held.splice(0).forEach((end) => end());
  clients.splice(0).forEach((client) => client.clear());
});

const sonata = { id: 99, name: 'Moonrise Sonata', breed: 'Friesian' };
const other = { id: 98, name: 'Harbor Light', breed: 'Friesian' };
const wren = {
  id: 11,
  name: 'Wren',
  sex: 'Mare',
  ageYears: 5,
  breed: { id: 1, name: 'Friesian' },
  inFoal: false,
  breedingCooldownEndsAt: null,
  pendingStudRequest: null,
  displayedHealth: 'Good',
};

const inFoal = 'Wren is in foal to Moonrise Sonata. The foal is due in 7 days.';
const short = "You don't have enough EQ for this stud fee.";
const yes = () => HttpResponse.json({ success: true, data: { pregnancyStarted: true } });
const refused = () =>
  HttpResponse.json(
    { success: false, message: 'server words', code: 'insufficientFunds' },
    { status: 400 }
  );
const answers: [string, () => Response, string][] = [
  ['yes', yes, inFoal],
  ['refused', refused, short],
];

const settle = () => act(() => delay(40));
const told = (words: string) => screen.queryAllByText(words).length;

function Part({
  stallion = sonata,
  onRefused,
}: {
  stallion?: typeof sonata;
  onRefused?: (_error: ApiError) => void;
}) {
  return (
    <BreedToStallion
      stallion={stallion}
      kind="public"
      fee={500}
      ownerName="Alder Hollow"
      onRefused={onRefused}
    />
  );
}

/** Draws these parts of a page; `show` draws others in their place. */
function openPage(parts: ReactNode, isStrict = false) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  clients.push(client);
  const page = (shown: ReactNode) => {
    const all = (
      <QueryClientProvider client={client}>
        <MockAuthProvider userOverrides={{ money: 5000 }}>
          <MemoryRouter>{shown}</MemoryRouter>
        </MockAuthProvider>
      </QueryClientProvider>
    );
    return isStrict ? <StrictMode>{all}</StrictMode> : all;
  };
  server.use(http.get('*/api/v1/horses', () => HttpResponse.json({ success: true, data: [wren] })));
  const { rerender } = render(page(parts));
  return {
    client,
    show: async (next: ReactNode) => {
      rerender(page(next));
      await settle();
    },
    /** Books Wren in the first part. The answer comes when the returned function is called. */
    book: async (reply: () => Response) => {
      let release = () => {};
      const answered = new Promise<void>((resolve) => {
        release = resolve;
      });
      held.push(release);
      server.use(
        http.post('*/api/v1/studs/99/bookings', async () => {
          await answered;
          return reply();
        })
      );
      fireEvent.click(screen.getAllByRole('button', { name: /^Breed to Moonrise/ })[0]);
      fireEvent.change(await screen.findByLabelText('Choose one of your mares'), {
        target: { value: '11' },
      });
      await settle();
      expect(client.isMutating()).toBe(1);
      return async () => {
        release();
        await settle();
      };
    },
  };
}

const twoParts = (
  <>
    <Part key="one" />
    <Part key="two" />
  </>
);

describe.each([
  ['', false],
  [' (every effect run twice)', true],
])('the answer to a booking is told once%s', (_mode, isStrict) => {
  it.each(answers)('by the part that is there: %s', async (_, reply, words) => {
    const { book } = openPage(<Part />, isStrict);
    const answer = await book(reply);
    await answer();
    expect(told(words)).toBe(1);
  });

  it.each(answers)('two parts there when it comes: %s', async (_, reply, words) => {
    const { book } = openPage(twoParts, isStrict);
    const answer = await book(reply);
    await answer();
    expect(told(words)).toBe(1);
    for (const each of screen.getAllByRole('button', { name: /^Breed to Moonrise/ })) {
      expect(each).toBeEnabled();
    }
  });

  it.each(answers)('two parts opened together after it: %s', async (_, reply, words) => {
    const { show, book } = openPage(<Part key="pressed" />, isStrict);
    const answer = await book(reply);
    await show(null);
    await answer();
    await show(twoParts);
    expect(told(words)).toBe(1);
  });

  it.each(answers)('opened again before it, and again after: %s', async (_, reply, words) => {
    const { show, book } = openPage(<Part key="one" />, isStrict);
    const answer = await book(reply);
    await show(<Part key="two" />);
    expect(screen.getByText('Breeding…')).toBeInTheDocument();
    await answer();
    expect(told(words)).toBe(1);
    await show(<Part key="three" />);
    expect(told(words)).toBe(0);
  });

  it.each(answers)('not again by a part that went to another: %s', async (_, reply, words) => {
    const { show, book } = openPage(<Part />, isStrict);
    const answer = await book(reply);
    await answer();
    await show(<Part stallion={other} />);
    expect(told(words)).toBe(0);
    await show(<Part />);
    expect(told(words)).toBe(0);
  });

  it.each(answers)('by a part that was at another when it came: %s', async (_, reply, words) => {
    const { show, book } = openPage(<Part />, isStrict);
    const answer = await book(reply);
    await show(<Part stallion={other} />);
    await answer();
    expect(told(words)).toBe(0);
    await show(<Part />);
    expect(told(words)).toBe(1);
  });
});

describe('an answer that waits for a part to tell it', () => {
  it('is not lost with a part that React drew and threw away', async () => {
    const { show, book } = openPage(<Part key="pressed" />);
    const answer = await book(yes);
    await show(null);
    await answer();
    const never = new Promise<void>(() => {});
    const NeverReady = () => {
      use(never);
      return null;
    };
    await show(
      <Suspense key="waiting" fallback="Waiting">
        <Part />
        <NeverReady />
      </Suspense>
    );
    expect(screen.getByText('Waiting')).toBeInTheDocument();
    expect(told(inFoal)).toBe(0);
    await show(<Part key="after" />);
    expect(told(inFoal)).toBe(1);
  });

  it('is forgotten after a day: "due in 7 days" is not true for ever', async () => {
    const { client, show, book } = openPage(<Part key="pressed" />);
    const answer = await book(yes);
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      await show(null);
      await answer();
      await act(() => vi.advanceTimersByTimeAsync(23 * 60 * 60_000));
      expect(client.getMutationCache().getAll()).toHaveLength(1);
      await act(() => vi.advanceTimersByTimeAsync(2 * 60 * 60_000));
    } finally {
      vi.useRealTimers();
    }
    await show(<Part key="later" />);
    expect(told(inFoal)).toBe(0);
  });

  it('is told to nobody after a sign-out, and no page hears of a refusal', async () => {
    const onRefused = vi.fn();
    const { client, show, book } = openPage(<Part key="pressed" onRefused={onRefused} />);
    const answer = await book(refused);
    await show(null);
    client.clear();
    await answer();
    await show(<Part key="next player" />);
    expect(told(short)).toBe(0);
    expect(onRefused).not.toHaveBeenCalled();
  });

  it('is passed on as a refusal once, also when the part is gone', async () => {
    const onRefused = vi.fn();
    const { show, book } = openPage(<Part onRefused={onRefused} />);
    const answer = await book(refused);
    await show(null);
    await answer();
    expect(onRefused).toHaveBeenCalledTimes(1);
  });
});

describe('every booking has its own answer, told once', () => {
  /** Wren is chosen again in the open list. The answer comes when the returned function is called. */
  const chooseAgain = async () => {
    let release = () => {};
    const answered = new Promise<void>((resolve) => {
      release = resolve;
    });
    held.push(release);
    server.use(
      http.post('*/api/v1/studs/99/bookings', async () => {
        await answered;
        return refused();
      })
    );
    const list = screen.getByLabelText('Choose one of your mares');
    fireEvent.pointerDown(list);
    fireEvent.change(list, { target: { value: '11' } });
    await settle();
    return async () => {
      release();
      await settle();
    };
  };

  it('refused three times in the same words', async () => {
    const onRefused = vi.fn();
    const { client, book } = openPage(<Part onRefused={onRefused} />);
    const answer = await book(refused);
    await answer();
    expect(told(short)).toBe(1);
    for (const times of [2, 3]) {
      const answerAgain = await chooseAgain();
      expect(told(short)).toBe(0);
      await answerAgain();
      expect(client.getMutationCache().getAll()).toHaveLength(times);
      expect(told(short)).toBe(1);
      expect(onRefused).toHaveBeenCalledTimes(times);
    }
    const numbers = onRefused.mock.calls.map(([, press]) => press);
    expect(new Set(numbers).size).toBe(3);
  });

  it('refused, told, and refused again while the player was away', async () => {
    const { show, book } = openPage(<Part key="one" />);
    const first = await book(refused);
    await first();
    await show(<Part key="two" />);
    expect(told(short)).toBe(0);
    const second = await book(refused);
    await show(null);
    await second();
    await show(<Part key="three" />);
    expect(told(short)).toBe(1);
    await show(<Part key="four" />);
    expect(told(short)).toBe(0);
  });
});
