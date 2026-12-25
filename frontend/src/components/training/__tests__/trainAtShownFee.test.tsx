/**
 * Train sends the fee its button shows (Equoria-6ylxn.3), on both pages that train: the horse
 * page's Training tab and the Training Center's popup.
 *
 * Old contract: a press named no fee, and whatever the horse's trainer cost was taken. Now a
 * refused press says the price changed and shows the new fee, also while the trainer is still
 * being read again or cannot be. Real components, hooks and apiClient; only HTTP is answered.
 */

import React from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom';
import { describe, it, expect, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { delay, http, HttpResponse } from 'msw';
import { server } from '../../../test/msw/server';
import { MemoryRouter } from '../../../test/utils';
import type { TrainableHorse } from '@/lib/api-client';
import TrainingTab from '@/pages/horse-detail/TrainingTab';
import type { Horse } from '@/pages/horse-detail/HorseDetailPageTypes';
import TrainingSessionModal from '../TrainingSessionModal';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const words = 'The price changed. The button shows the new price.';

const horse: Horse = {
  id: 1,
  name: 'TestFixture-Comet',
  breed: 'Thoroughbred',
  age: 5,
  gender: 'Mare',
  dateOfBirth: '2021-01-01T00:00:00Z',
  healthStatus: 'Good',
  stats: {
    precision: 50,
    strength: 50,
    speed: 50,
    agility: 50,
    intelligence: 50,
    stamina: 50,
    balance: 50,
    flexibility: 50,
    obedience: 50,
    focus: 50,
  },
  disciplineScores: { Dressage: 10 },
};
const trainableHorse: TrainableHorse = {
  id: 1,
  name: horse.name,
  gender: 'Mare',
  age: 5,
  canTrain: true,
  bestDisciplines: [],
};

const assignment = (trainerName: string, trainerSessionRate: number) => ({
  id: 7,
  trainerId: 31,
  horseId: horse.id,
  horseName: horse.name,
  trainerName,
  trainerPersonality: 'patient',
  trainerSessionRate,
  startDate: '2026-10-01T00:00:00Z',
  isActive: true,
});
const list = (...rows: unknown[]) => HttpResponse.json({ success: true, data: rows });
const oldTrainer = () => list(assignment('Alice Thornton', 200));
const newTrainer = () => list(assignment('Bram Vale', 500));
const failed = () => HttpResponse.json({ success: false, message: 'down' }, { status: 500 });
const never = async () => {
  await delay('infinite');
  return newTrainer();
};

/** The first assignments read answers `first`, every later one `later`; counts them. */
function serveTrainer(first: () => Response, later: () => Response | Promise<Response>) {
  const reads = { count: 0 };
  server.use(
    http.get(`${base}/api/v1/trainers/assignments`, () => {
      reads.count += 1;
      return reads.count === 1 ? first() : later();
    }),
    http.get(`${base}/api/v1/training/status/${horse.id}`, () => list())
  );
  return reads;
}

/** Trains at 500 and refuses anything else, as the server does; records the bodies sent. */
function trainsAt500() {
  const sent: unknown[] = [];
  server.use(
    http.post(`${base}/api/v1/training/train`, async ({ request }) => {
      const body = (await request.json()) as { price?: unknown };
      sent.push(body);
      return body.price === 500
        ? HttpResponse.json({
            success: true,
            message: 'server words',
            updatedScore: 15,
            nextEligibleDate: '2031-03-09T05:00:00.000Z',
          })
        : HttpResponse.json(
            {
              success: false,
              message: 'server words',
              data: { code: 'priceChanged', currentPrice: 500 },
            },
            { status: 409 }
          );
    })
  );
  return sent;
}

const onClose = vi.fn();
const pages = {
  tab: {
    ui: <TrainingTab horse={horse} />,
    discipline: 'dressage',
    button: () => screen.findByTestId('train-button'),
    pick: async () =>
      userEvent.click(await screen.findByRole('button', { name: /select dressage discipline/i })),
    // Nothing is left picked once the session is done.
    trained: () => expect(screen.queryByTestId('train-button')).not.toBeInTheDocument(),
  },
  popup: {
    ui: <TrainingSessionModal horse={trainableHorse} onClose={onClose} />,
    discipline: 'Barrel Racing',
    button: () => screen.findByRole('button', { name: /Train Horse|Start Training/ }),
    pick: async () => undefined,
    trained: () => expect(onClose).toHaveBeenCalledTimes(1),
  },
};
type Page = keyof typeof pages;
const both: Page[] = ['tab', 'popup'];

async function open(page: Page) {
  onClose.mockClear();
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>{pages[page].ui}</MemoryRouter>
    </QueryClientProvider>
  );
  await pages[page].pick();
}

async function press(page: Page) {
  await userEvent.click(await pages[page].button());
}

/** Wait for the fee on the button, which must also be one that works. */
async function expectFee(page: Page, fee: number) {
  await waitFor(async () => expect(await pages[page].button()).toHaveTextContent(String(fee)));
  expect(await pages[page].button()).toBeEnabled();
}

const sentBody = (page: Page, price: number | null) => ({
  horseId: horse.id,
  discipline: expect.stringMatching(new RegExp(pages[page].discipline, 'i')),
  price,
});

describe.each(both)('Train at the shown fee: %s (Equoria-6ylxn.3)', (page) => {
  it('says the price changed, shows the new fee, and the next press trains at it', async () => {
    const reads = serveTrainer(oldTrainer, newTrainer);
    const sent = trainsAt500();
    await open(page);
    await expectFee(page, 200);
    await press(page);

    expect(await screen.findByText(words)).toBeInTheDocument();
    await waitFor(() => expect(reads.count).toBe(2));
    await expectFee(page, 500);

    await press(page);
    await waitFor(pages[page].trained);
    expect(sent).toEqual([sentBody(page, 200), sentBody(page, 500)]);
  });

  it.each([
    ['never answers', never],
    ['fails', failed],
  ])('a re-read that %s leaves the new fee on a button that works', async (_how, later) => {
    const reads = serveTrainer(oldTrainer, later);
    const sent = trainsAt500();
    await open(page);
    await expectFee(page, 200);
    await press(page);

    expect(await screen.findByText(words)).toBeInTheDocument();
    await waitFor(() => expect(reads.count).toBe(2));
    await new Promise((resolve) => setTimeout(resolve, 60));
    await expectFee(page, 500);

    await press(page);
    await waitFor(pages[page].trained);
    expect(sent).toEqual([sentBody(page, 200), sentBody(page, 500)]);
  });

  it.each([
    ['is read', newTrainer],
    ['never answers', never],
    ['fails again', failed],
  ])(
    'a trainer that could not be read: the press names no fee, and the refusal shows it (re-read %s)',
    async (_how, later) => {
      const reads = serveTrainer(failed, later);
      const sent = trainsAt500();
      await open(page);
      await waitFor(() => expect(reads.count).toBe(1));
      expect(await pages[page].button()).not.toHaveTextContent(/\d/);
      await press(page);

      expect(await screen.findByText(words)).toBeInTheDocument();
      await waitFor(() => expect(reads.count).toBe(2));
      await expectFee(page, 500);
      await press(page);
      await waitFor(pages[page].trained);
      expect(sent).toEqual([sentBody(page, null), sentBody(page, 500)]);
    }
  );

  it('the fee read after the refusal wins over the one the refusal named', async () => {
    serveTrainer(oldTrainer, () => list(assignment('Cora Finch', 300)));
    trainsAt500();
    await open(page);
    await expectFee(page, 200);
    await press(page);

    expect(await screen.findByText(words)).toBeInTheDocument();
    await expectFee(page, 300);
  });
});

describe('the trainer beside the Train button after a refusal (Equoria-6ylxn.3)', () => {
  const panel = () => within(screen.getByTestId('horse-trainer-panel'));

  async function refusedWith(later: () => Response | Promise<Response>) {
    serveTrainer(oldTrainer, later);
    trainsAt500();
    await open('tab');
    await expectFee('tab', 200);
    expect(panel().getByText('Alice Thornton')).toBeInTheDocument();
    await press('tab');
    await screen.findByText(words);
  }

  it.each([
    ['never answers', never, 'Loading trainer…'],
    ['fails', failed, 'The trainer could not be loaded right now.'],
  ])('a re-read that %s names no trainer and no old fee', async (_how, later, copy) => {
    await refusedWith(later);

    expect(await panel().findByText(copy)).toBeInTheDocument();
    expect(panel().queryByText('Alice Thornton')).not.toBeInTheDocument();
    expect(panel().queryByText(/per session/)).not.toBeInTheDocument();
  });

  it('a re-read that answers names the new trainer and fee', async () => {
    await refusedWith(newTrainer);

    expect(await panel().findByText('Bram Vale')).toBeInTheDocument();
    expect(panel().getByText(/per session/)).toHaveTextContent('500');
  });

  it('a re-read that finds no trainer offers to assign one, with no Train button', async () => {
    await refusedWith(() => list());

    expect(await screen.findByTestId('training-assign-trainer')).toBeInTheDocument();
    expect(screen.queryByTestId('train-button')).not.toBeInTheDocument();
  });
});
