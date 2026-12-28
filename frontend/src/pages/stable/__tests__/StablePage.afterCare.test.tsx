/**
 * Back on the stable page after a horse was cared for (Equoria-7ho8q.6.9 release
 * review I1, blind review 2). The way back is inside the game, so nothing reloads:
 * the care itself must have the page's reads made again, when it goes through and
 * when it is refused because the horse has moved on. The page, its reads and the
 * care hooks are the real ones; only the server's answers are given.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { Link, MemoryRouter, Route, Routes, useNavigate, useParams } from 'react-router';
import { useShoeHorse } from '@/hooks/api/useFarrier';
import { useFeedHorse } from '@/hooks/api/useFeedHorse';
import { useGroomHorse } from '@/hooks/api/useGroomCare';
import { useHorse } from '@/hooks/api/useHorses';
import { useTrainHorse } from '@/hooks/api/useTraining';
import { useBookVetAppointment } from '@/hooks/api/useVet';
import { createAppQueryClient } from '@/lib/queryClient';
import { server } from '@/test/msw/server';
import StablePage from '../StablePage';
import {
  beside,
  card,
  daysAgo,
  horse,
  later,
  nowSays,
  plate,
  screenIs,
  serve,
} from './stablePageHelpers';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  screenIs(1440);
});
afterEach(() => vi.restoreAllMocks());

interface Care {
  press: () => void;
  isSuccess: boolean;
  isError: boolean;
}
type UseCare = (_horseId: number) => Care;

const useGrooming: UseCare = (horseId) => {
  const { mutate, isSuccess, isError } = useGroomHorse(horseId);
  return { press: () => mutate({}), isSuccess, isError };
};
const useShoeing: UseCare = (horseId) => {
  const { mutate, isSuccess, isError } = useShoeHorse();
  return { press: () => mutate({ horseId, serviceId: 'shoeing' }), isSuccess, isError };
};
const useCheckUp: UseCare = (horseId) => {
  const { mutate, isSuccess, isError } = useBookVetAppointment();
  const booking = { horseId, serviceId: 'health-check', price: 100 };
  return { press: () => mutate(booking), isSuccess, isError };
};
const useFeeding: UseCare = (horseId) => {
  const { mutate, isSuccess, isError } = useFeedHorse(horseId);
  return { press: () => mutate(), isSuccess, isError };
};
const useTraining: UseCare = (horseId) => {
  const { mutate, isSuccess, isError } = useTrainHorse();
  const session = { horseId, discipline: 'Dressage', price: null };
  return { press: () => mutate(session), isSuccess, isError };
};

/** The horse's page as far as one kind of care goes: one press, and the ways back. */
function CarePage({ useCare }: { useCare: UseCare }) {
  const horseId = Number(useParams().id);
  const care = useCare(horseId);
  const read = useHorse(horseId);
  const navigate = useNavigate();
  return (
    <>
      {read.data && <p>Her own page</p>}
      <button type="button" onClick={care.press}>
        Care
      </button>
      {care.isSuccess && <p>Done</p>}
      {care.isError && <p>Refused</p>}
      <Link to="/">Home</Link>
      <button type="button" onClick={() => navigate(-1)}>
        Back
      </button>
    </>
  );
}

/** How often the horse's own read was asked for. */
let ownReads = 0;

/** The stable page, and the horse's page that does this care. */
function openStable(useCare: UseCare) {
  ownReads = 0;
  server.use(
    http.get(`${base}/api/v1/horses/1`, () => {
      ownReads += 1;
      return HttpResponse.json({ success: true, data: horse(1, 'Aster') });
    })
  );
  const queries = createAppQueryClient();
  render(
    <QueryClientProvider client={queries}>
      <MemoryRouter>
        <Routes>
          <Route path="/" element={<StablePage />} />
          <Route path="/horses/:id" element={<CarePage useCare={useCare} />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
  return queries;
}

/**
 * Open Aster, press, wait for the server's answer, and go home inside the game.
 * With `nothingReadIn`, nothing may be read between the answer and going home.
 */
async function careAndGoHome(outcome: 'Done' | 'Refused', nothingReadIn?: QueryClient) {
  const user = userEvent.setup();
  await user.click(card('Aster'));
  if (nothingReadIn) expect(await screen.findByText('Her own page')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Care' }));
  expect(await screen.findByText(outcome)).toBeInTheDocument();
  if (nothingReadIn) {
    await waitFor(() => expect(nothingReadIn.isFetching()).toBe(0));
    expect(ownReads).toBe(1);
  }
  await user.click(screen.getByRole('link', { name: 'Home' }));
}

const refuses = (status: number, message: string, data: object | null = null) =>
  HttpResponse.json({ success: false, message, data }, { status });

const toDo = (kind: string) => beside()!.querySelector(`[data-kind="${kind}"] dd`);
const dots = (kind: string) =>
  card('Aster')
    .querySelector(`[data-kind="${kind}"] .stable-card__dots`)!
    .getAttribute('data-dots');

const canTrain = [{ id: 1, age: 6, canTrain: true }];
const cannotTrain = [{ id: 1, age: 6, canTrain: false, ineligibleReason: 'Not now' }];
const inBadHealth = { displayedHealth: 'Bad', vetHealth: 'Bad' };

describe('after grooming, going home inside the game', () => {
  it.each([
    [
      'the groom went through',
      'Done' as const,
      () => HttpResponse.json({ success: true, data: {} }),
    ],
    [
      'the horse had been groomed elsewhere',
      'Refused' as const,
      () => refuses(409, 'Groomed today'),
    ],
  ])('%s: the card and the count have moved', async (_what, outcome, answer) => {
    serve({ horses: [horse(1, 'Aster', { lastGroomed: daysAgo(5) })] });
    server.use(
      http.post(`${base}/api/v1/grooms/care/1/groom`, () => {
        nowSays({ horses: [horse(1, 'Aster')] });
        return answer();
      })
    );
    openStable(useGrooming);

    await waitFor(() => expect(toDo('groomed')).toHaveTextContent('1'));
    expect(card('Aster')).toHaveAccessibleName(/needs [^.]*groom/i);
    expect(dots('groomed')).toBe('0');

    await careAndGoHome(outcome);

    await waitFor(() => expect(toDo('groomed')).toHaveTextContent('0'));
    expect(card('Aster')).not.toHaveAccessibleName(/needs [^.]*groom/i);
    expect(dots('groomed')).toBe('5');
    expect(within(beside()!).queryByText(/grooming due/i)).not.toBeInTheDocument();
  });
});

describe('after a refused shoeing or vet visit, going home inside the game', () => {
  it('shod elsewhere: the card and the count stop asking for the farrier', async () => {
    serve({ horses: [horse(1, 'Aster', { lastShod: daysAgo(10) })] });
    server.use(
      http.post(`${base}/api/v1/farrier/shoe-horse`, () => {
        nowSays({ horses: [horse(1, 'Aster')] });
        return refuses(409, 'Aster has already been shod this week');
      })
    );
    openStable(useShoeing);

    await waitFor(() => expect(toDo('shod')).toHaveTextContent('1'));
    expect(card('Aster')).toHaveAccessibleName(/needs [^.]*shoes/i);
    expect(dots('shod')).toBe('0');

    await careAndGoHome('Refused');

    await waitFor(() => expect(toDo('shod')).toHaveTextContent('0'));
    expect(card('Aster')).not.toHaveAccessibleName(/needs [^.]*shoes/i);
    expect(dots('shod')).toBe('5');
  });

  it('vetted elsewhere: the vet is no longer asked for, and she can train', async () => {
    serve({
      horses: [horse(1, 'Aster', { ...inBadHealth, lastVettedDate: daysAgo(10) })],
      trainable: cannotTrain,
    });
    server.use(
      http.post(`${base}/api/v1/vet/book-appointment`, () => {
        nowSays({ horses: [horse(1, 'Aster')], trainable: canTrain });
        return refuses(409, 'Aster has already been vetted');
      })
    );
    openStable(useCheckUp);

    await waitFor(() => expect(toDo('vetted')).toHaveTextContent('1'));
    expect(card('Aster')).toHaveAccessibleName(/needs [^.]*vet visit/i);
    expect(card('Aster')).not.toHaveAccessibleName(/ready to train/i);

    await careAndGoHome('Refused');

    await waitFor(() => expect(toDo('vetted')).toHaveTextContent('0'));
    expect(card('Aster')).not.toHaveAccessibleName(/needs [^.]*vet visit/i);
    await waitFor(() => expect(card('Aster')).toHaveAccessibleName(/ready to train/i));
  });

  it('a fee that moved with her health: the card now asks for the vet', async () => {
    serve({ horses: [horse(1, 'Aster')] });
    server.use(
      http.post(`${base}/api/v1/vet/book-appointment`, () => {
        nowSays({ horses: [horse(1, 'Aster', inBadHealth)] });
        return refuses(409, 'The price has changed', { code: 'priceChanged', currentPrice: 500 });
      })
    );
    openStable(useCheckUp);

    await waitFor(() => expect(toDo('vetted')).toHaveTextContent('0'));

    await careAndGoHome('Refused');

    await waitFor(() => expect(toDo('vetted')).toHaveTextContent('1'));
    expect(card('Aster')).toHaveAccessibleName(/needs [^.]*vet visit/i);
  });
});

describe('a feeding and the stable page', () => {
  const feeding = () => ({
    horse: { id: 1, name: 'Aster', lastFedDate: daysAgo(0), equippedFeedType: 'basic' },
    feed: { tier: 'basic', name: 'Basic Feed' },
    remainingUnits: 9,
    statBoost: null,
  });

  it('answered after the player went Back: the card and the counts move', async () => {
    serve({ horses: [horse(1, 'Aster', { lastFedDate: daysAgo(2) })] });
    const answer = later();
    server.use(http.post(`${base}/api/v1/horses/1/feed`, answer.answer));
    openStable(useFeeding);
    const user = userEvent.setup();

    await waitFor(() => expect(toDo('fed')).toHaveTextContent('1'));
    await user.click(card('Aster'));
    await user.click(screen.getByRole('button', { name: 'Care' }));
    await user.click(screen.getByRole('button', { name: 'Back' }));
    // Back before the answer: she is not fed yet.
    expect(toDo('fed')).toHaveTextContent('1');
    expect(dots('fed')).toBe('0');
    expect(plate()).toContain('0/1 Fed');

    nowSays({ horses: [horse(1, 'Aster')] });
    await answer.come(feeding());

    await waitFor(() => expect(toDo('fed')).toHaveTextContent('0'));
    expect(card('Aster')).not.toHaveAccessibleName(/needs [^.]*feed/i);
    expect(dots('fed')).toBe('5');
    expect(plate()).toContain('1/1 Fed');
  });

  it("answered on her own page: the horse's own read is not asked again", async () => {
    serve({ horses: [horse(1, 'Aster', { lastFedDate: daysAgo(2) })] });
    server.use(http.post(`${base}/api/v1/horses/1/feed`, () => HttpResponse.json(feeding())));
    const queries = openStable(useFeeding);
    const user = userEvent.setup();

    await waitFor(() => expect(toDo('fed')).toHaveTextContent('1'));
    await user.click(card('Aster'));
    expect(await screen.findByText('Her own page')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Care' }));
    expect(await screen.findByText('Done')).toBeInTheDocument();
    await waitFor(() => expect(queries.isFetching()).toBe(0));

    expect(ownReads).toBe(1);
  });

  it('refused because she was fed elsewhere: she is ready to train again', async () => {
    const hungry = { displayedHealth: 'Bad', feedHealth: 'Bad', lastFedDate: daysAgo(2) };
    serve({ horses: [horse(1, 'Aster', hungry)], trainable: cannotTrain });
    server.use(
      http.post(`${base}/api/v1/horses/1/feed`, () => {
        nowSays({ horses: [horse(1, 'Aster')], trainable: canTrain });
        return refuses(400, 'Aster has already been fed today');
      })
    );
    openStable(useFeeding);

    await waitFor(() => expect(toDo('fed')).toHaveTextContent('1'));
    expect(card('Aster')).not.toHaveAccessibleName(/ready to train/i);

    await careAndGoHome('Refused');

    await waitFor(() => expect(toDo('fed')).toHaveTextContent('0'));
    await waitFor(() => expect(card('Aster')).toHaveAccessibleName(/ready to train/i));
  });
});

describe('a refused training, going home inside the game', () => {
  it('trained elsewhere: the card no longer says Ready to Train', async () => {
    serve({ horses: [horse(1, 'Aster')], trainable: canTrain });
    server.use(
      http.post(`${base}/api/v1/training/train`, () => {
        nowSays({ trainable: cannotTrain });
        return refuses(400, 'Aster has already trained this week');
      })
    );
    openStable(useTraining);

    await waitFor(() => expect(card('Aster')).toHaveAccessibleName(/ready to train/i));

    await careAndGoHome('Refused');

    await waitFor(() => expect(card('Aster')).not.toHaveAccessibleName(/ready to train/i));
  });
});

/**
 * The press worked and its answer never came (Equoria-sqgjl): nothing is read while
 * her page is open, and the card stops asking on the way back, once the server answers.
 */
describe('a care that worked but whose answer was lost, going home inside the game', () => {
  it('grooming, no answer: the card and the count stop asking', async () => {
    serve({ horses: [horse(1, 'Aster', { lastGroomed: daysAgo(5) })] });
    server.use(
      http.post(`${base}/api/v1/grooms/care/1/groom`, () => {
        nowSays({ horses: [horse(1, 'Aster')] });
        return HttpResponse.error();
      })
    );
    const queries = openStable(useGrooming);
    await waitFor(() => expect(toDo('groomed')).toHaveTextContent('1'));

    await careAndGoHome('Refused', queries);

    await waitFor(() => expect(toDo('groomed')).toHaveTextContent('0'));
    expect(card('Aster')).not.toHaveAccessibleName(/needs [^.]*groom/i);
  });

  it('vet visit, a 503: the vet is no longer asked for, and she can train', async () => {
    serve({
      horses: [horse(1, 'Aster', { ...inBadHealth, lastVettedDate: daysAgo(10) })],
      trainable: cannotTrain,
    });
    server.use(
      http.post(`${base}/api/v1/vet/book-appointment`, () => {
        nowSays({ horses: [horse(1, 'Aster')], trainable: canTrain });
        return refuses(503, 'Unavailable');
      })
    );
    const queries = openStable(useCheckUp);
    await waitFor(() => expect(toDo('vetted')).toHaveTextContent('1'));

    await careAndGoHome('Refused', queries);

    await waitFor(() => expect(toDo('vetted')).toHaveTextContent('0'));
    expect(card('Aster')).not.toHaveAccessibleName(/needs [^.]*vet visit/i);
    await waitFor(() => expect(card('Aster')).toHaveAccessibleName(/ready to train/i));
  });
});

/** The same, but the player is already home when the answer is lost (review 1, Minor 1). */
describe('a care whose answer is lost after the player went home', () => {
  const ready = /ready to train/i;
  const hungry = { displayedHealth: 'Bad', feedHealth: 'Bad', lastFedDate: daysAgo(2) };
  const needsVet = { ...inBadHealth, lastVettedDate: daysAgo(10) };
  const well = [horse(1, 'Aster')];

  /** Press, go Back, and only then lose the answer; from then on the server says `now`. */
  async function loseTheAnswerAtHome(
    useCare: UseCare,
    path: string,
    before: () => void,
    now: Parameters<typeof nowSays>[0]
  ) {
    const answer = later();
    server.use(http.post(`${base}/api/v1/${path}`, answer.answer));
    const queries = openStable(useCare);
    const user = userEvent.setup();
    await waitFor(before);

    await user.click(card('Aster'));
    await user.click(screen.getByRole('button', { name: 'Care' }));
    await user.click(screen.getByRole('button', { name: 'Back' }));
    await waitFor(() => expect(queries.isFetching()).toBe(0));
    before();

    nowSays(now);
    await answer.fail();
  }

  it('training: the card stops saying Ready to Train', async () => {
    serve({ horses: well, trainable: canTrain });
    await loseTheAnswerAtHome(
      useTraining,
      'training/train',
      () => expect(card('Aster')).toHaveAccessibleName(ready),
      { trainable: cannotTrain }
    );

    await waitFor(() => expect(card('Aster')).not.toHaveAccessibleName(ready));
  });

  it('feeding: the count stops asking, and she can train', async () => {
    serve({ horses: [horse(1, 'Aster', hungry)], trainable: cannotTrain });
    await loseTheAnswerAtHome(
      useFeeding,
      'horses/1/feed',
      () => {
        expect(toDo('fed')).toHaveTextContent('1');
        expect(card('Aster')).not.toHaveAccessibleName(ready);
      },
      { horses: well, trainable: canTrain }
    );

    await waitFor(() => expect(toDo('fed')).toHaveTextContent('0'));
    await waitFor(() => expect(card('Aster')).toHaveAccessibleName(ready));
  });

  it('grooming: the card and the count stop asking', async () => {
    serve({ horses: [horse(1, 'Aster', { lastGroomed: daysAgo(5) })] });
    await loseTheAnswerAtHome(
      useGrooming,
      'grooms/care/1/groom',
      () => expect(toDo('groomed')).toHaveTextContent('1'),
      { horses: well }
    );

    await waitFor(() => expect(toDo('groomed')).toHaveTextContent('0'));
    expect(card('Aster')).not.toHaveAccessibleName(/needs [^.]*groom/i);
  });

  it('vet visit: the vet is no longer asked for, and she can train', async () => {
    serve({ horses: [horse(1, 'Aster', needsVet)], trainable: cannotTrain });
    await loseTheAnswerAtHome(
      useCheckUp,
      'vet/book-appointment',
      () => {
        expect(toDo('vetted')).toHaveTextContent('1');
        expect(card('Aster')).not.toHaveAccessibleName(ready);
      },
      { horses: well, trainable: canTrain }
    );

    await waitFor(() => expect(toDo('vetted')).toHaveTextContent('0'));
    await waitFor(() => expect(card('Aster')).toHaveAccessibleName(ready));
  });
});
