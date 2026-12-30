/**
 * TrainerPage — a candidate is hired once however often "Assign Trainer" is pressed while the
 * hire runs: twice before a redraw, from a dialog opened again, or from a page left and
 * opened again (Equoria-4ixyu.3).
 *
 * Real page, router and hooks; only the network is stubbed by MSW.
 */

import { describe, it, expect } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { delay, http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { server } from '@/test/msw/server';
import { MockAuthProvider } from '@/test/utils';
import TrainerPage from '../TrainerPage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

const offer = {
  marketplaceId: 'mk-1',
  firstName: 'Ada',
  lastName: 'Vane',
  starLevel: 'expert',
  personality: 'focused',
  speciality: 'Dressage',
  sessionRate: 100,
  bio: 'Patient with nervous horses.',
  availability: true,
};

/** The first hire is held until `answer`, then refused; later ones succeed at once. */
function holdFirstHire() {
  let posts = 0;
  let answer: () => void = () => {};
  const answered = new Promise<void>((resolve) => {
    answer = resolve;
  });
  server.use(
    http.get(`${base}/api/v1/trainers/marketplace`, () =>
      HttpResponse.json({
        success: true,
        data: {
          trainers: [offer],
          lastRefresh: '2026-10-01T00:00:00Z',
          nextFreeRefresh: '2026-10-08T00:00:00Z',
          refreshCost: 50,
          canRefreshFree: false,
        },
      })
    ),
    http.get(`${base}/api/v1/trainers/assignments`, () =>
      HttpResponse.json({ success: true, data: [] })
    ),
    http.get(`${base}/api/v1/horses`, () =>
      HttpResponse.json({
        success: true,
        data: [{ id: 7, name: 'Thunder', breed: { id: 1, name: 'Thoroughbred' }, age: 5 }],
      })
    ),
    http.post(`${base}/api/v1/trainers/marketplace/hire`, async () => {
      posts += 1;
      if (posts > 1) {
        return HttpResponse.json(
          { success: true, data: { trainer: { id: 900 }, cost: 0 } },
          { status: 201 }
        );
      }
      await answered;
      return HttpResponse.json({ success: false, message: 'RAW-SERVER-TEXT' }, { status: 500 });
    })
  );
  return { posts: () => posts, answer: () => answer() };
}

function newClient() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
}

function open(qc: QueryClient) {
  return render(
    <QueryClientProvider client={qc}>
      <MockAuthProvider>
        <MemoryRouter initialEntries={['/trainers/offers/mk-1?horseId=7']}>
          <Routes>
            <Route path="/trainers/offers/:marketplaceId" element={<TrainerPage />} />
          </Routes>
        </MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
}

async function openDialog(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByTestId('assign-trainer-button'));
  return screen.findByTestId('confirm-assign-button');
}

/** Lets a request that should not have been made reach the server. */
const settle = () => act(() => delay(50));

const pressAtOnce = (...buttons: HTMLElement[]) =>
  act(() => {
    buttons.forEach((button) => fireEvent.click(button));
  });

describe('TrainerPage and one hire at a time (Equoria-4ixyu.3)', () => {
  it('two presses in one tick send one hire, and another follows a refusal', async () => {
    const { posts, answer } = holdFirstHire();
    const qc = newClient();
    const user = userEvent.setup();
    open(qc);
    const confirm = await openDialog(user);
    await waitFor(() => expect(confirm).toBeEnabled());
    pressAtOnce(confirm, confirm);
    await settle();
    expect(posts()).toBe(1);

    answer();
    await screen.findByRole('alert');
    await waitFor(() => expect(confirm).toBeEnabled());
    pressAtOnce(confirm);
    await waitFor(() => expect(posts()).toBe(2));
  });

  it.each(['the dialog closed', 'the page left'])(
    'after %s and opened again the button waits for the running hire, then can hire',
    async (how) => {
      const { posts, answer } = holdFirstHire();
      const qc = newClient();
      const user = userEvent.setup();
      const page = open(qc);
      const confirm = await openDialog(user);
      await waitFor(() => expect(confirm).toBeEnabled());
      pressAtOnce(confirm);
      await waitFor(() => expect(posts()).toBe(1));

      if (how === 'the page left') {
        page.unmount();
        open(qc);
      } else {
        await user.click(screen.getByRole('button', { name: 'Cancel' }));
      }
      const again = await openDialog(user);
      expect(again).toHaveTextContent('Assigning...');
      expect(again).toBeDisabled();
      pressAtOnce(again);
      await settle();
      expect(posts()).toBe(1);

      answer();
      await waitFor(() => expect(qc.isMutating()).toBe(0));
      await waitFor(() => expect(again).toBeEnabled());
      pressAtOnce(again);
      await waitFor(() => expect(posts()).toBe(2));
    }
  );
});
