/**
 * Opening another player's horse page afresh (Equoria-ntb0f). The visitor page is held only
 * while the page that drew it stays open: a visit still in the cache from an earlier opening
 * must not be drawn while the player's own read is under way or has failed, since the horse
 * may be theirs by now.
 *
 * The real HorseDetailPage, purchase hook and app query client. MSW at the HTTP boundary only.
 */
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes, useNavigate, type NavigateFunction } from 'react-router';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it } from 'vitest';
import { useBuyHorse } from '@/hooks/api/useMarketplace';
import authSessionState from '@/lib/authSessionState';
import { createAppQueryClient } from '@/lib/queryClient';
import { server } from '@/test/msw/server';
import { MockAuthProvider } from '@/test/utils';
import HorseDetailPage from '../../HorseDetailPage';

const horse = (id: number, name: string) => ({
  id,
  name,
  breed: 'Friesian',
  breedId: 4,
  sex: 'Stallion',
  age: 7,
  dateOfBirth: '2020-03-15',
  healthStatus: 'Excellent',
  disciplineScores: {},
});

const visit = (id: number, name: string, username: string) => ({
  ...horse(id, name),
  owner: { username },
  isOwn: false,
  stud: { mode: 'public', fee: 500 },
  forSale: true,
  salePrice: 500,
});

const notHers = () =>
  HttpResponse.json({ success: false, message: 'Horse not found' }, { status: 404 });
const fails = () => HttpResponse.json({ success: false }, { status: 500 });
const hers = () => HttpResponse.json({ success: true, data: horse(99, 'Moonrise Sonata') });

/** Stands where the player can buy horse 99, away from its page. */
const Catalog = () => {
  const buy = useBuyHorse();
  return (
    <button type="button" onClick={() => buy.mutate({ horseId: 99, price: 500, color: null })}>
      {buy.isSuccess ? 'Bought' : 'Buy 99'}
    </button>
  );
};

let go: NavigateFunction;
const TakeNavigate = () => {
  go = useNavigate();
  return null;
};

const ownerLine = () => screen.queryByTestId('horse-owner-line');
const loading = () => screen.queryByLabelText('Loading horse details');

/** The app on the visitor page of horse 99, settled. */
async function openVisitorPage() {
  const says = { own: notHers as () => Response | Promise<Response> };
  server.use(
    http.get('*/api/v1/horses', () => HttpResponse.json({ success: true, data: [] })),
    http.get('*/api/v1/horses/99', () => says.own()),
    http.get('*/api/v1/horses/99/visit', () =>
      HttpResponse.json({ success: true, data: visit(99, 'Moonrise Sonata', 'Alder Hollow') })
    ),
    http.get('*/api/v1/horses/100', notHers),
    http.get('*/api/v1/horses/100/visit', () =>
      HttpResponse.json({ success: true, data: visit(100, 'Harbor Bell', 'Birch Run') })
    ),
    http.post('*/api/v1/marketplace/buy/99', () =>
      HttpResponse.json({ success: true, data: { newBalance: 100 } })
    )
  );
  const client = createAppQueryClient();
  client.setDefaultOptions({ queries: { retry: false } });
  render(
    <QueryClientProvider client={client}>
      <MockAuthProvider>
        <MemoryRouter initialEntries={['/horses/99']}>
          <TakeNavigate />
          <Routes>
            <Route path="/horses/:id" element={<HorseDetailPage />} />
            <Route path="/catalog" element={<Catalog />} />
          </Routes>
        </MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
  await waitFor(() => expect(ownerLine()).toHaveTextContent('Alder Hollow'));
  const settled = () => waitFor(() => expect(client.isFetching()).toBe(0));
  await settled();
  const goTo = (path: string) => act(async () => void (await go(path)));
  return { says, settled, goTo };
}

/** Leaves the page of horse 99 and buys it. */
async function leaveAndBuy(goTo: (_path: string) => Promise<void>) {
  await goTo('/catalog');
  await userEvent.click(screen.getByRole('button', { name: 'Buy 99' }));
  expect(await screen.findByRole('button', { name: 'Bought' })).toBeInTheDocument();
}

/** Holds the player's own read until the returned function answers it, each request afresh. */
function holdOwnRead(says: { own: () => Response | Promise<Response> }) {
  let answer: (_make: () => Response) => void = () => {};
  const held = new Promise<() => Response>((done) => (answer = done));
  says.own = () => held.then((make) => make());
  return (make: () => Response) => act(async () => answer(make));
}

afterEach(() => {
  authSessionState.clear();
});

describe('opening the page of a horse seen before as another player’s', () => {
  it('waits for the own read of a horse bought since, then opens it as the player’s own', async () => {
    const { says, goTo } = await openVisitorPage();
    await leaveAndBuy(goTo);
    const answerOwn = holdOwnRead(says);
    await goTo('/horses/99');
    expect(loading()).toBeInTheDocument();
    expect(ownerLine()).not.toBeInTheDocument();
    await answerOwn(hers);
    expect(await screen.findByRole('tab', { name: 'Training' })).toBeInTheDocument();
    expect(ownerLine()).not.toBeInTheDocument();
  });

  it('shows the error with Retry when that own read fails, and Retry opens the horse', async () => {
    const { says, settled, goTo } = await openVisitorPage();
    await leaveAndBuy(goTo);
    says.own = fails;
    await goTo('/horses/99');
    await settled();
    expect(screen.getByText('Error Loading Horse')).toBeInTheDocument();
    expect(ownerLine()).not.toBeInTheDocument();
    says.own = hers;
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('tab', { name: 'Training' })).toBeInTheDocument();
  });

  it('does not carry the held visit to another horse and back on the same page', async () => {
    const { says, settled, goTo } = await openVisitorPage();
    await goTo('/horses/100');
    await waitFor(() => expect(ownerLine()).toHaveTextContent('Birch Run'));
    await settled();
    const answerOwn = holdOwnRead(says);
    await goTo('/horses/99');
    expect(loading()).toBeInTheDocument();
    expect(ownerLine()).not.toBeInTheDocument();
    await answerOwn(notHers);
    await waitFor(() => expect(ownerLine()).toHaveTextContent('Alder Hollow'));
  });
});
