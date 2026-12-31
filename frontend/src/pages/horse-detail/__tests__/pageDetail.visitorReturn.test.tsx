/**
 * Coming back to the browser window on another player's horse page (Equoria-ntb0f). The
 * player's own read, which answered 404, is asked again and holds nothing while it runs;
 * the visitor page stays as it was, with what she opened.
 *
 * The real HorseDetailPage and app query client. MSW at the HTTP boundary only.
 */
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { focusManager, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it } from 'vitest';
import authSessionState from '@/lib/authSessionState';
import { createAppQueryClient } from '@/lib/queryClient';
import { server } from '@/test/msw/server';
import { MockAuthProvider } from '@/test/utils';
import HorseDetailPage from '../../HorseDetailPage';

const stallion = {
  id: 99,
  name: 'Moonrise Sonata',
  breed: 'Friesian',
  breedId: 4,
  sex: 'Stallion',
  age: 7,
  dateOfBirth: '2020-03-15',
  healthStatus: 'Excellent',
  disciplineScores: {},
};

const visit = {
  ...stallion,
  owner: { username: 'Alder Hollow' },
  isOwn: false,
  stud: { mode: 'public', fee: 500 },
  forSale: false,
  salePrice: null,
};

const notHers = () =>
  HttpResponse.json({ success: false, message: 'Horse not found' }, { status: 404 });
const fails = () => HttpResponse.json({ success: false }, { status: 500 });
const hers = () => HttpResponse.json({ success: true, data: stallion });

const noMares = 'You have no mares in your stable yet.';

/** The visitor page of horse 99 on Stud / Sale, with the mare picker open. */
async function openPicker() {
  const says = { own: notHers as () => Response | Promise<Response>, ownReads: 0 };
  server.use(
    http.get('*/api/v1/horses', () => HttpResponse.json({ success: true, data: [] })),
    http.get('*/api/v1/horses/99', () => {
      says.ownReads += 1;
      return says.own();
    }),
    http.get('*/api/v1/horses/99/visit', () => HttpResponse.json({ success: true, data: visit }))
  );
  const client = createAppQueryClient();
  client.setDefaultOptions({ queries: { retry: false } });
  render(
    <QueryClientProvider client={client}>
      <MockAuthProvider>
        <MemoryRouter initialEntries={['/horses/99?tab=stud-sale']}>
          <Routes>
            <Route path="/horses/:id" element={<HorseDetailPage />} />
          </Routes>
        </MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
  await userEvent.click(await screen.findByRole('button', { name: /^Breed to Moonrise Sonata/ }));
  expect(await screen.findByText(noMares)).toBeInTheDocument();
  const settled = () => waitFor(() => expect(client.isFetching()).toBe(0));
  await settled();
  return { says, settled };
}

const comesBack = () =>
  act(async () => {
    focusManager.setFocused(false);
    focusManager.setFocused(true);
    await new Promise((drawn) => setTimeout(drawn, 20));
  });

const stillOpen = () => {
  expect(screen.queryByLabelText('Loading horse details')).not.toBeInTheDocument();
  expect(screen.queryByText('Error Loading Horse')).not.toBeInTheDocument();
  expect(screen.getByText(noMares)).toBeInTheDocument();
  expect(screen.getByTestId('horse-owner-line')).toHaveTextContent('Alder Hollow');
};

/** Holds the player's own read until the returned function answers it, each request afresh. */
function holdOwnRead(says: { own: () => Response | Promise<Response> }) {
  let answer: (_make: () => Response) => void = () => {};
  const held = new Promise<() => Response>((done) => (answer = done));
  says.own = () => held.then((make) => make());
  return (make: () => Response) => act(async () => answer(make));
}

afterEach(() => {
  focusManager.setFocused(undefined);
  authSessionState.clear();
});

describe('back to the browser window on another player’s horse page', () => {
  it('keeps the page and the open picker while the own read is asked again, and after its 404', async () => {
    const { says, settled } = await openPicker();
    const answerOwn = holdOwnRead(says);
    const before = says.ownReads;
    await comesBack();
    expect(says.ownReads).toBe(before + 1);
    stillOpen();
    await answerOwn(notHers);
    await settled();
    stillOpen();
  });

  it('keeps them when that read fails, and on the return after it', async () => {
    const { says, settled } = await openPicker();
    says.own = fails;
    await comesBack();
    await settled();
    stillOpen();
    const answerOwn = holdOwnRead(says);
    await comesBack();
    stillOpen();
    await answerOwn(notHers);
    await settled();
    stillOpen();
  });

  it('opens her own page when that read answers the horse', async () => {
    const { says } = await openPicker();
    says.own = hers;
    await comesBack();
    expect(await screen.findByRole('tab', { name: 'Training' })).toBeInTheDocument();
    expect(screen.queryByTestId('horse-owner-line')).not.toBeInTheDocument();
  });
});
