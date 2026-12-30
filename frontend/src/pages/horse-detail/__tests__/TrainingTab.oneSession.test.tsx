/**
 * The horse page's Training tab: one press on Train sends one session (Equoria-4ixyu.8).
 * Two presses that arrive before React redraws, or a page left and opened again while the
 * session runs, send nothing more. Another horse is free meanwhile.
 *
 * Real tab, hooks and apiClient; only HTTP is answered (MSW).
 */

import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { delay, http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router';
import { server } from '@/test/msw/server';
import { openBeforeListening } from '@/test/openBeforeListening';
import TrainingTab from '../TrainingTab';
import type { Horse } from '../HorseDetailPageTypes';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

const horse = (id: number, name: string): Horse => ({
  id,
  name,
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
});
const comet = horse(1, 'TestFixture-Comet');
const juniper = horse(2, 'TestFixture-Juniper');

const assignment = (horseId: number) => ({
  id: 70 + horseId,
  trainerId: 31,
  horseId,
  horseName: 'TestFixture',
  trainerName: 'Alice Thornton',
  trainerPersonality: 'patient',
  trainerSessionRate: 200,
  startDate: '2026-10-01T00:00:00Z',
  isActive: true,
});

const trained = () =>
  HttpResponse.json({
    success: true,
    message: 'server words',
    updatedScore: 15,
    nextEligibleDate: '2031-03-09T05:00:00.000Z',
  });
const refused = () =>
  HttpResponse.json({ success: false, message: 'server words' }, { status: 409 });
const priceChanged = () =>
  HttpResponse.json(
    {
      success: false,
      message: 'server words',
      data: { code: 'priceChanged', currentPrice: 500 },
    },
    { status: 409 }
  );

beforeEach(() => {
  server.use(
    http.get(`${base}/api/v1/trainers/assignments`, () =>
      HttpResponse.json({ success: true, data: [assignment(1), assignment(2)] })
    ),
    http.get(`${base}/api/v1/training/status/:horseId`, () =>
      HttpResponse.json({ success: true, data: [] })
    )
  );
});

/** The first session gets `first`, held until `answer`; any later one is refused at once. */
function holdFirst(first: () => Response) {
  const sent: { horseId: number; price: number | null }[] = [];
  let answer: () => void = () => {};
  const answered = new Promise<void>((resolve) => {
    answer = resolve;
  });
  server.use(
    http.post(`${base}/api/v1/training/train`, async ({ request }) => {
      const body = (await request.json()) as { horseId: number; price: number | null };
      sent.push({ horseId: body.horseId, price: body.price });
      if (sent.length > 1) return refused();
      await answered;
      return first();
    })
  );
  return { sent, answer: () => answer() };
}

const newClient = () =>
  new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });

const tab = (qc: QueryClient, shown: Horse = comet) => (
  <QueryClientProvider client={qc}>
    <MemoryRouter>
      <TrainingTab horse={shown} />
    </MemoryRouter>
  </QueryClientProvider>
);

/** Presses every button named, all before React can redraw. */
const pressAtOnce = (...buttons: HTMLElement[]) =>
  act(() => {
    buttons.forEach((button) => fireEvent.click(button));
  });

const dressage = () =>
  screen.findByRole('button', { name: /select dressage discipline/i, hidden: true });

async function trainButton(fee = 200) {
  const button = await screen.findByTestId('train-button');
  await waitFor(() => expect(button).toHaveTextContent(String(fee)));
  await waitFor(() => expect(button).toBeEnabled());
  return button;
}

/** Picks Dressage, and gives the Train button once it shows the fee. */
async function ready() {
  await waitFor(async () => expect(await dressage()).toBeEnabled());
  pressAtOnce(await dressage());
  return trainButton();
}

/** Lets a request that should not have been made reach the server. */
const settle = () => act(() => delay(50));

describe('Training tab: one press, one session (Equoria-4ixyu.8)', () => {
  it('two presses in one tick send one session, and no refusal shows over it', async () => {
    const { sent, answer } = holdFirst(trained);
    render(tab(newClient()));
    const button = await ready();
    pressAtOnce(button, button);
    await settle();
    expect(sent).toEqual([{ horseId: 1, price: 200 }]);
    expect(screen.queryByTestId('training-error')).not.toBeInTheDocument();

    answer();
    await waitFor(() => expect(screen.queryByTestId('train-button')).not.toBeInTheDocument());
    expect(screen.queryByTestId('training-error')).not.toBeInTheDocument();
    expect(sent).toHaveLength(1);
  });

  it.each([
    ['a refusal', refused],
    ['a network failure', () => HttpResponse.error()],
  ])('the discipline stays picked after %s, and the next press goes', async (_ending, first) => {
    const { sent, answer } = holdFirst(first);
    render(tab(newClient()));
    pressAtOnce(await ready());
    await waitFor(() => expect(sent).toHaveLength(1));
    answer();
    expect(await screen.findByTestId('training-error')).toBeInTheDocument();

    pressAtOnce(await trainButton());
    await waitFor(() => expect(sent).toHaveLength(2));
  });

  it('after a refused fee the next press goes with the new fee', async () => {
    const { sent, answer } = holdFirst(priceChanged);
    render(tab(newClient()));
    const button = await ready();
    // The trainer read again names the new fee too.
    server.use(
      http.get(`${base}/api/v1/trainers/assignments`, () =>
        HttpResponse.json({
          success: true,
          data: [{ ...assignment(1), trainerSessionRate: 500 }],
        })
      )
    );
    pressAtOnce(button);
    await waitFor(() => expect(sent).toHaveLength(1));
    answer();

    pressAtOnce(await trainButton(500));
    await waitFor(() =>
      expect(sent).toEqual([
        { horseId: 1, price: 200 },
        { horseId: 1, price: 500 },
      ])
    );
  });

  it('a page left and opened again waits for the running session', async () => {
    const { sent, answer } = holdFirst(refused);
    const qc = newClient();
    const page = render(tab(qc));
    pressAtOnce(await ready());
    await waitFor(() => expect(sent).toHaveLength(1));
    page.unmount();

    render(tab(qc));
    expect(await dressage()).toBeDisabled();

    answer();
    await waitFor(() => expect(qc.isMutating()).toBe(0));
    pressAtOnce(await ready());
    await waitFor(() => expect(sent).toHaveLength(2));
  });

  it('a session refused before the returned page listens leaves nothing waiting', async () => {
    const { sent, answer } = holdFirst(refused);
    const qc = newClient();
    const page = render(tab(qc));
    pressAtOnce(await ready());
    await waitFor(() => expect(sent).toHaveLength(1));
    page.unmount();

    let waiting!: HTMLElement;
    await openBeforeListening(tab(qc), async () => {
      waiting = await dressage();
      expect(waiting).toBeDisabled();
      answer();
      await waitFor(() => expect(qc.isMutating()).toBe(0));
    });
    // Asked at once: any later redraw counts again and would hide the fault.
    expect(waiting).toBeEnabled();
  });

  it.each([
    ['trained', trained],
    ['refused', refused],
  ])(
    'another horse can be trained meanwhile; the first one %s changes nothing on its page',
    async (_ending, first) => {
      const { sent, answer } = holdFirst(first);
      const qc = newClient();
      const page = render(tab(qc, comet));
      pressAtOnce(await ready());
      await waitFor(() => expect(sent).toHaveLength(1));

      page.rerender(tab(qc, juniper));
      // Nothing is picked for this horse yet, so no button can take its coins.
      expect(screen.queryByTestId('train-button')).not.toBeInTheDocument();
      await ready();

      answer();
      await waitFor(() => expect(qc.isMutating()).toBe(0));
      await settle();
      expect(screen.queryByTestId('training-error')).not.toBeInTheDocument();
      pressAtOnce(await trainButton());
      await waitFor(() => expect(sent.map(({ horseId }) => horseId)).toEqual([1, 2]));
    }
  );
});
