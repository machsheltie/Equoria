/**
 * Training Center: one press in the popup sends one session (Equoria-4ixyu.8), and the answer
 * closes only the popup it was pressed in.
 *
 * Real TrainingDashboard, popup, hooks and apiClient; only HTTP is answered (MSW).
 */

import React, { StrictMode } from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { delay, http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import { trainingApi } from '@/lib/api-client';
import { trainRefused } from '@/lib/http/actionMessage';
import TrainingDashboard from '../TrainingDashboard';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const userId = '11111111-1111-4111-8111-111111111111';
const nextWeek = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

const row = (id: number, name: string, trained: boolean) => ({
  id,
  horseId: id,
  name,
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

/**
 * Two horses that can train. A horse's session waits for `answer(id)`; another one for a
 * horse whose session was already sent is refused at once, as the server does.
 */
function serveTwoHorses({ firstRefused = false, refusalStatus = 409 } = {}) {
  const sent: number[] = [];
  const done = new Set<number>();
  const answers = new Map<number, () => void>();
  const refusal = () =>
    HttpResponse.json({ success: false, message: 'server words' }, { status: refusalStatus });
  server.use(
    http.get(`${base}/api/v1/training/trainable/${userId}`, () =>
      HttpResponse.json({
        success: true,
        data: [row(1, 'Fit Filly', done.has(1)), row(2, 'Ready Mare', done.has(2))],
      })
    ),
    http.post(`${base}/api/v1/training/train`, async ({ request }) => {
      const { horseId } = (await request.json()) as { horseId: number };
      const isFirst = sent.length === 0;
      const isRepeat = sent.includes(horseId);
      sent.push(horseId);
      if (isRepeat) return refusal();
      await new Promise<void>((resolve) => answers.set(horseId, resolve));
      if (isFirst && firstRefused) return refusal();
      done.add(horseId);
      return HttpResponse.json({
        success: true,
        data: {
          updatedScore: 35,
          nextEligibleDate: nextWeek,
          discipline: 'Barrel Racing',
          horseId,
          message: 'server words',
        },
      });
    })
  );
  return { sent, answer: (id: number) => answers.get(id)?.() };
}

const newClient = () =>
  new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });

function open(
  Wrapper: React.ElementType = React.Fragment,
  { queryClient = newClient(), at = '/training' } = {}
) {
  render(
    <Wrapper>
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={[at]}>
          <TrainingDashboard userId={userId} />
        </MemoryRouter>
      </QueryClientProvider>
    </Wrapper>
  );
  return queryClient;
}

/** Presses every button named, all before React can redraw. */
const pressAtOnce = (...buttons: HTMLElement[]) =>
  act(() => {
    buttons.forEach((button) => fireEvent.click(button));
  });

async function openPopup(id: number, name: string) {
  pressAtOnce(await screen.findByTestId(`train-button-${id}`));
  return within(await screen.findByRole('dialog', { name }));
}

type Popup = Awaited<ReturnType<typeof openPopup>>;
const trainIn = (popup: Popup) =>
  popup.getByRole('button', { name: /start training|train horse|training\.\.\./i });
const closePopup = async (popup: Popup) => {
  pressAtOnce(popup.getByRole('button', { name: 'Close' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
};

/** Lets a request that should not have been made reach the server. */
const settle = () => act(() => delay(50));

describe('Training Center: one press, one session (Equoria-4ixyu.8)', () => {
  it.each([
    ['', React.Fragment],
    [' in strict mode', StrictMode],
  ])('two presses in one tick send one session, then the popup closes%s', async (_how, Wrapper) => {
    const { sent, answer } = serveTwoHorses();
    open(Wrapper);
    const popup = await openPopup(1, 'Fit Filly');
    pressAtOnce(trainIn(popup), trainIn(popup));
    await settle();
    expect(sent).toEqual([1]);
    expect(trainIn(popup)).toBeDisabled();

    answer(1);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(
      within(await screen.findByTestId('section-cooldown')).getByText('Fit Filly')
    ).toBeInTheDocument();
    expect(sent).toEqual([1]);
  });

  it('after a refusal the popup stays, and the next press goes', async () => {
    const { sent, answer } = serveTwoHorses({ firstRefused: true });
    const queryClient = open();
    const popup = await openPopup(1, 'Fit Filly');
    pressAtOnce(trainIn(popup));
    await waitFor(() => expect(sent).toEqual([1]));
    answer(1);
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));
    await waitFor(() => expect(trainIn(popup)).toBeEnabled());

    pressAtOnce(trainIn(popup));
    await waitFor(() => expect(sent).toEqual([1, 1]));
  });

  it('a popup closed and opened again waits for the running session', async () => {
    const { sent, answer } = serveTwoHorses();
    open();
    const first = await openPopup(1, 'Fit Filly');
    pressAtOnce(trainIn(first));
    await waitFor(() => expect(sent).toEqual([1]));
    await closePopup(first);

    const again = await openPopup(1, 'Fit Filly');
    expect(trainIn(again)).toBeDisabled();
    pressAtOnce(trainIn(again));
    await settle();
    expect(sent).toEqual([1]);

    answer(1);
    await waitFor(() => expect(trainIn(again)).toBeEnabled());
  });

  it("the answer for a closed popup leaves another horse's popup open", async () => {
    const { sent, answer } = serveTwoHorses();
    const queryClient = open();
    const first = await openPopup(1, 'Fit Filly');
    pressAtOnce(trainIn(first));
    await waitFor(() => expect(sent).toEqual([1]));
    await closePopup(first);
    await openPopup(2, 'Ready Mare');

    answer(1);
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));
    // The page behind it has moved the trained horse; the popup is still there.
    expect(await screen.findByTestId('section-cooldown')).toHaveTextContent('Fit Filly');
    await settle();
    expect(screen.getByRole('dialog', { name: 'Ready Mare' })).toBeInTheDocument();
  });

  it('another horse can be trained while the first one is', async () => {
    const { sent, answer } = serveTwoHorses();
    open();
    const first = await openPopup(1, 'Fit Filly');
    pressAtOnce(trainIn(first));
    await waitFor(() => expect(sent).toEqual([1]));
    await closePopup(first);

    const second = await openPopup(2, 'Ready Mare');
    expect(trainIn(second)).toBeEnabled();
    pressAtOnce(trainIn(second));
    await waitFor(() => expect(sent).toEqual([1, 2]));
    answer(2);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    answer(1);
    await waitFor(() =>
      expect(screen.getByTestId('section-cooldown')).toHaveTextContent('Fit Filly')
    );
  });

  // The popup can change horses where it stands: a ?horseId= link names a horse the cached
  // list does not hold yet, and the fresh list arrives while another horse's popup is open.
  it.each([
    ['success', false],
    ['refusal', true],
  ])(
    "a popup switched to another horse is not touched by the first horse's %s",
    async (_answer, firstRefused) => {
      const { sent, answer } = serveTwoHorses({ firstRefused, refusalStatus: 400 });
      let listReads = 0;
      let sendFreshList = () => {};
      server.use(
        http.get(`${base}/api/v1/training/trainable/${userId}`, async () => {
          listReads += 1;
          if (listReads === 1) {
            return HttpResponse.json({ success: true, data: [row(1, 'Fit Filly', false)] });
          }
          if (listReads === 2) {
            await new Promise<void>((resolve) => (sendFreshList = resolve));
          }
          return HttpResponse.json({
            success: true,
            data: [row(1, 'Fit Filly', false), row(2, 'Ready Mare', false)],
          });
        })
      );
      const queryClient = newClient();
      // The key and read useTrainableHorses uses.
      const queryKey = ['training', 'trainable-horses', userId];
      await queryClient.prefetchQuery({
        queryKey,
        queryFn: () => trainingApi.getTrainableHorses(userId),
      });
      await queryClient.invalidateQueries({ queryKey });
      open(React.Fragment, { queryClient, at: '/training?horseId=2' });

      const first = await openPopup(1, 'Fit Filly');
      pressAtOnce(trainIn(first));
      await waitFor(() => expect(sent).toEqual([1]));
      await waitFor(() => expect(listReads).toBe(2));
      act(() => sendFreshList());
      const dialog = await screen.findByRole('dialog', { name: 'Ready Mare' });
      const second = within(dialog);
      expect(trainIn(second)).toBeEnabled();
      await waitFor(() => expect(dialog).toContainElement(document.activeElement as HTMLElement));

      answer(1);
      await waitFor(() => expect(queryClient.isMutating()).toBe(0));
      await settle();
      expect(screen.getByRole('dialog', { name: 'Ready Mare' })).toBeInTheDocument();
      expect(screen.queryByText(trainRefused[400] as string)).not.toBeInTheDocument();
      expect(sent).toEqual([1]);
    }
  );
});
