/**
 * Training Center: after a session the popup closes and the horse's row moves
 * on the page (owner ruling q173, 2026-10-28: success is the page itself
 * changing, no popups, no log).
 *
 * Old contract: a successful train turned the session popup into a "Training
 * Complete" results view (TrainingResultsDisplay, removed) that stayed open
 * until Close. Ruling: the popup closes, and the horse leaves "Ready to Train"
 * for the cooldown list from the server's own answer.
 *
 * The real TrainingDashboard, TrainingSessionModal, hooks and apiClient run;
 * only the network boundary is stubbed (MSW).
 */

import React from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, it, expect } from 'vitest';
import { server } from '@/test/msw/server';
import TrainingDashboard from '../TrainingDashboard';
import { actionMessageFor, trainRefused, trainRefusalCodes } from '@/lib/http/actionMessage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const userId = '11111111-1111-4111-8111-111111111111';
const nextWeek = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

const filly = (trained: boolean) => ({
  id: 1,
  horseId: 1,
  name: 'Fit Filly',
  age: 6,
  ageYears: 6,
  breed: 'Thoroughbred',
  sex: 'Mare',
  trainableDisciplines: ['Dressage'],
  bestDisciplines: [],
  nextEligibleAt: trained ? nextWeek : null,
  canTrain: !trained,
  ineligibleReason: null,
});

describe('Training Center after a session (q173)', () => {
  it('closes the popup and moves the horse out of Ready to Train', async () => {
    let trained = false;
    server.use(
      http.get(`${base}/api/v1/training/trainable/${userId}`, () =>
        HttpResponse.json({ success: true, data: [filly(trained)] })
      ),
      http.post(`${base}/api/v1/training/train`, () => {
        trained = true;
        return HttpResponse.json({
          success: true,
          data: {
            updatedScore: 35,
            nextEligibleDate: nextWeek,
            discipline: 'Barrel Racing',
            horseId: 1,
            message: 'Training completed successfully',
          },
        });
      })
    );
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    const user = userEvent.setup();
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <TrainingDashboard userId={userId} />
        </MemoryRouter>
      </QueryClientProvider>
    );

    const ready = await screen.findByTestId('section-ready');
    expect(within(ready).getByText('Fit Filly')).toBeInTheDocument();
    await user.click(screen.getByTestId('train-button-1'));

    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: /start training|train horse/i }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.queryByText(/training complete/i)).not.toBeInTheDocument();
    const cooldown = await screen.findByTestId('section-cooldown');
    expect(within(cooldown).getByText('Fit Filly')).toBeInTheDocument();
    expect(screen.queryByTestId('section-ready')).not.toBeInTheDocument();
  });
});

it('shows the refusal for the selected horse without suggesting another horse', async () => {
  server.use(
    http.get(`${base}/api/v1/training/trainable/${userId}`, () =>
      HttpResponse.json({
        success: true,
        data: [filly(false), { ...filly(false), id: 2, horseId: 2, name: 'Ready Mare' }],
      })
    ),
    http.post(`${base}/api/v1/training/check-eligibility`, () =>
      HttpResponse.json({
        success: true,
        data: { eligible: false, reason: 'This horse has already trained this week.' },
      })
    )
  );
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <TrainingDashboard userId={userId} />
      </MemoryRouter>
    </QueryClientProvider>
  );

  const ready = await screen.findByTestId('section-ready');
  expect(within(ready).getByText('Ready Mare')).toBeInTheDocument();
  await user.click(within(ready).getByTestId('train-button-1'));

  const dialog = within(await screen.findByRole('dialog', { name: 'Fit Filly' }));
  expect(await dialog.findByText('This horse has already trained this week.')).toBeVisible();
  expect(dialog.queryByRole('button', { name: 'Ready Mare' })).not.toBeInTheDocument();
});

/**
 * A press the server never answered properly (Equoria-sqgjl): the list is not read
 * again at once, because that read fails too and the error page would take the
 * popup and its message away. It is read once the popup is closed, or on the next visit.
 */
describe('Training Center when the server is down (Equoria-sqgjl)', () => {
  const failures = [
    {
      what: 'a 503',
      statusCode: 503,
      readStatus: 503,
      reply: () => HttpResponse.json({ message: 'Unavailable', status: 'error' }, { status: 503 }),
    },
    { what: 'no answer', statusCode: 0, readStatus: 503, reply: () => HttpResponse.error() },
    // Too many requests (Equoria-ez4t9): the next read is limited too.
    {
      what: 'a 429',
      statusCode: 429,
      readStatus: 429,
      reply: () => HttpResponse.json({ message: 'Slow', status: 'error' }, { status: 429 }),
    },
  ];

  /** The press takes, its answer does not arrive, and the list cannot be read until `back`. */
  function serverGoesDown({ reply, readStatus }: (typeof failures)[number]) {
    const state = { down: false, listReads: 0, back: () => void (state.down = false) };
    let trained = false;
    server.use(
      http.get(`${base}/api/v1/training/trainable/${userId}`, () => {
        state.listReads += 1;
        return state.down
          ? HttpResponse.json({ message: 'Unavailable', status: 'error' }, { status: readStatus })
          : HttpResponse.json({ success: true, data: [filly(trained)] });
      }),
      http.post(`${base}/api/v1/training/train`, () => {
        trained = true;
        state.down = true;
        return reply();
      })
    );
    return state;
  }

  async function pressTrain(queryClient: QueryClient) {
    const user = userEvent.setup();
    const view = render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <TrainingDashboard userId={userId} />
        </MemoryRouter>
      </QueryClientProvider>
    );
    await user.click(await screen.findByTestId('train-button-1'));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: /start training|train horse/i }));
    return view;
  }

  const client = () =>
    new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });

  it.each(failures)('keeps the popup and its message after $what', async (failure) => {
    const down = serverGoesDown(failure);
    const queryClient = client();
    await pressTrain(queryClient);

    const message = actionMessageFor(
      { statusCode: failure.statusCode },
      trainRefused,
      trainRefusalCodes
    );
    expect(await screen.findByText(message)).toBeVisible();
    await waitFor(() => expect(queryClient.isFetching()).toBe(0));

    expect(screen.queryByTestId('error-state')).not.toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText(message)).toBeVisible();
    expect(down.listReads).toBe(1);
  });

  it.each(failures)('reads the list once the popup is closed after $what', async (failure) => {
    const down = serverGoesDown(failure);
    const queryClient = client();
    await pressTrain(queryClient);
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));
    await waitFor(() => expect(queryClient.isFetching()).toBe(0));
    expect(down.listReads).toBe(1);
    down.back();

    await userEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Close' })
    );

    const cooldown = await screen.findByTestId('section-cooldown');
    expect(within(cooldown).getByText('Fit Filly')).toBeInTheDocument();
    expect(screen.queryByTestId('error-state')).not.toBeInTheDocument();
  });

  it.each(failures)('reads the list on the next visit after $what', async (failure) => {
    const down = serverGoesDown(failure);
    const queryClient = client();
    const view = await pressTrain(queryClient);
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));
    await waitFor(() => expect(queryClient.isFetching()).toBe(0));
    view.unmount();
    down.back();

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <TrainingDashboard userId={userId} />
        </MemoryRouter>
      </QueryClientProvider>
    );

    const cooldown = await screen.findByTestId('section-cooldown');
    expect(within(cooldown).getByText('Fit Filly')).toBeInTheDocument();
  });
});
