/**
 * Raw server error text is never rendered on a refused action, third group
 * (Equoria-mr1kq, FRONTEND_ASYNC_STATE_DOCTRINE §4).
 *
 * Training, show entry and conformation entry printed the thrown error's
 * `.message` verbatim, and the api-client puts the server body's `message` on
 * that error. A refusal or fault whose body carries internals (here a sentinel)
 * therefore reached the player. The REAL components, hooks and api-client run;
 * only the network is stubbed (MSW).
 */

import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom';
import { describe, it, expect } from 'vitest';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { server } from '@/test/msw/server';
import { MockAuthProvider } from '@/test/utils';
import { userMessageFor } from '@/lib/http/userMessage';
import { TrainingSheet } from '@/components/training/grounds/TrainingSheet';
import { pressOnceSeen } from '@/components/training/grounds/__tests__/fixtures';
import { serveSheet, sheet } from '@/components/training/grounds/__tests__/fixtures';
import TrainingTab from '@/pages/horse-detail/TrainingTab';
import CompetitionBrowserPage from '@/pages/CompetitionBrowserPage';
import ConformationEntryModal from '@/components/competition/ConformationEntryModal';
import type { Horse } from '@/pages/horse-detail/HorseDetailPageTypes';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const sentinel = 'internal detail: connection reset by 10.0.0.7:5432, relation "horses"';
const serverFaultCopy = userMessageFor({ statusCode: 500 }).message;

const refuse = (status: number, code?: string) =>
  HttpResponse.json({ success: false, message: sentinel, ...(code ? { code } : {}) }, { status });

const noSentinel = () =>
  expect(screen.queryByText(/connection reset by 10\.0\.0\.7/)).not.toBeInTheDocument();

function renderWith(ui: React.ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MockAuthProvider>
        <MemoryRouter>{ui}</MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
}

// The sheet of the Training Grounds took the place of the training popup (Equoria-dcpyc.12).
describe('TrainingSheet — failed training (Equoria-mr1kq)', () => {
  const train = async () => {
    serveSheet(() => sheet());
    renderWith(<TrainingSheet horseId={1} />);
    // The first press here is taken once the button has stood long enough to be read.
    await pressOnceSeen(() =>
      screen.findByRole('button', { name: /in Barrel Racing for 400 EQ$/ })
    );
  };

  it('shows mapped copy for a server fault', async () => {
    server.use(http.post(`${base}/api/v1/training/train`, () => refuse(500)));
    await train();

    expect(await screen.findByText(serverFaultCopy)).toBeInTheDocument();
    noSentinel();
  });

  it('shows mapped copy for a refusal', async () => {
    server.use(http.post(`${base}/api/v1/training/train`, () => refuse(400)));
    await train();

    expect(
      await screen.findByText(
        "That training session couldn't go ahead. The horse may be on cooldown, too young or in poor health."
      )
    ).toBeInTheDocument();
    noSentinel();
  });

  it.each([
    [400, 'trainerRequired', 'Assign a trainer to this horse before training it.'],
    [
      503,
      'trainerUnavailable',
      "We couldn't reach your trainer, so your horse wasn't trained and nothing was charged. Try again in a moment.",
    ],
  ])('names the trainer refusal behind a %i %s (Equoria-jt69g)', async (status, code, copy) => {
    server.use(http.post(`${base}/api/v1/training/train`, () => refuse(status, code)));
    await train();

    expect(await screen.findByText(copy)).toBeInTheDocument();
    noSentinel();
  });
});

describe('TrainingTab — failed training (Equoria-mr1kq)', () => {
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

  const confirm = async () => {
    server.use(
      http.get(`${base}/api/v1/training/status/:horseId`, () =>
        HttpResponse.json({ success: true, data: [] })
      ),
      // Owner ruling 2026-10-26 (q81, Equoria-r8a6h): a trainer is required to
      // train; a horse with none is offered "Assign Trainer" instead of the
      // discipline picker. This horse is otherwise eligible, so it has a
      // fee-free fixture trainer.
      http.get(`${base}/api/v1/trainers/assignments`, () =>
        HttpResponse.json({
          success: true,
          data: [
            {
              id: 1,
              trainerId: 1,
              horseId: horse.id,
              horseName: horse.name,
              trainerName: 'TestFixture-Trainer',
              trainerPersonality: 'focused',
              trainerSessionRate: 0,
              startDate: '2026-01-01T00:00:00Z',
              isActive: true,
            },
          ],
        })
      )
    );
    const user = userEvent.setup();
    renderWith(<TrainingTab horse={horse} />);
    await user.click(await screen.findByRole('button', { name: /select dressage discipline/i }));
    // Owner ruling q163 (2026-10-28, Equoria-tjh8k): picking the discipline only
    // selects it; one "Train — <fee>" button trains. Old contract: a Confirm
    // Training dialog.
    await user.click(await screen.findByTestId('train-button'));
  };

  it('shows mapped copy for a server fault', async () => {
    server.use(http.post(`${base}/api/v1/training/train`, () => refuse(500)));
    await confirm();

    expect(await screen.findByText(serverFaultCopy)).toBeInTheDocument();
    noSentinel();
  });

  it('shows mapped copy for a refusal', async () => {
    server.use(http.post(`${base}/api/v1/training/train`, () => refuse(400)));
    await confirm();

    expect(
      await screen.findByText(
        "That training session couldn't go ahead. The horse may be on cooldown, too young or in poor health."
      )
    ).toBeInTheDocument();
    noSentinel();
  });
});

describe('CompetitionBrowserPage — failed entry (Equoria-mr1kq)', () => {
  const enter = async () => {
    server.use(
      http.get(`${base}/api/v1/competition`, () =>
        HttpResponse.json({
          success: true,
          data: [
            {
              id: 2,
              name: 'Silverbrook Dressage Cup',
              discipline: 'Dressage',
              showType: 'ridden',
              date: '2026-10-30T12:00:00.000Z',
              runDate: '2026-10-30T12:00:00.000Z',
              closeDate: '2026-10-30T12:00:00.000Z',
              prizePool: 100,
              entryFee: 0,
              status: 'open',
            },
          ],
        })
      ),
      // Equoria-eb13w: the window reads which horses may enter before Enter works.
      http.get(`${base}/api/v1/competition/show/2/entry-options`, () =>
        HttpResponse.json({
          success: true,
          data: {
            show: { id: 2 },
            horses: [1, 2].map((horseId) => ({ horseId, eligible: true, reason: null })),
          },
        })
      )
    );
    const user = userEvent.setup();
    renderWith(<CompetitionBrowserPage />);
    await user.click(await screen.findByTestId('competition-card'));
    const button = await screen.findByRole('button', { name: /enter competition/i });
    await waitFor(() => expect(button).toBeEnabled());
    await user.click(button);
  };

  it('shows mapped copy for a server fault', async () => {
    server.use(http.post(`${base}/api/v1/competition/enter`, () => refuse(500)));
    await enter();

    expect(await screen.findByText(serverFaultCopy)).toBeInTheDocument();
    noSentinel();
  });

  it('shows mapped copy for a refusal', async () => {
    server.use(http.post(`${base}/api/v1/competition/enter`, () => refuse(400)));
    await enter();

    expect(
      await screen.findByText("That horse can't be entered in this show right now.")
    ).toBeInTheDocument();
    noSentinel();
  });
});

describe('ConformationEntryModal — failed entry (Equoria-mr1kq)', () => {
  const enter = async () => {
    server.use(
      http.get(`${base}/api/v1/competition/conformation/eligibility/7`, () =>
        HttpResponse.json({
          success: true,
          data: {
            horseId: 7,
            horseName: 'Starlight',
            eligible: true,
            errors: [],
            warnings: [],
            ageClass: 'Mature',
            groomAssigned: true,
          },
        })
      ),
      http.get(`${base}/api/v1/grooms/user/:userId`, () =>
        HttpResponse.json({
          success: true,
          data: [
            {
              id: 3,
              name: 'Mara Quill',
              firstName: 'Mara',
              lastName: 'Quill',
              skillLevel: 'expert',
              specialty: 'foalCare',
              personality: 'gentle',
              experience: 8,
              sessionRate: 100,
              isActive: true,
            },
          ],
        })
      )
    );
    const user = userEvent.setup();
    renderWith(
      <ConformationEntryModal
        isOpen
        onClose={() => undefined}
        show={{ id: 101, name: 'Moonlit Classic', entryFee: 0 }}
        horse={{ id: 7, name: 'Starlight', sex: 'Mare' }}
      />
    );
    const select = await screen.findByTestId('conformation-groom-select');
    await screen.findByRole('option', { name: /mara quill/i });
    await user.selectOptions(select, '3');
    await user.click(screen.getByTestId('conformation-entry-submit'));
  };

  it('shows mapped copy for a server fault', async () => {
    server.use(http.post(`${base}/api/v1/competition/conformation/enter`, () => refuse(500)));
    await enter();

    expect(await screen.findByText(serverFaultCopy)).toBeInTheDocument();
    noSentinel();
  });

  it('shows mapped copy for a refusal', async () => {
    server.use(http.post(`${base}/api/v1/competition/conformation/enter`, () => refuse(400)));
    await enter();

    expect(
      await screen.findByText("That horse can't be entered in this show right now.")
    ).toBeInTheDocument();
    noSentinel();
  });
});
