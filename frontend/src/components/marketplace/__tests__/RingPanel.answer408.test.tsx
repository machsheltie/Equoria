/**
 * A 408 to a press in the ring (Equoria-7tlt5): the Vet's and the Farrier's hooks take it for a
 * lost answer in their own requests only. The ring's purchase and stud booking still mark the
 * balance, the horses and the marketplace out of date.
 *
 * The real ring and its hooks, with the server's answers at the HTTP boundary.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import { MockAuthProvider } from '@/test/utils';
import { RingPanel } from '../RingPanel';
import { saleHorse } from './saleCatalogHarness';

const clients: QueryClient[] = [];
afterEach(() => {
  clients.splice(0).forEach((client) => client.clear());
});

const stallion = saleHorse({
  name: 'Midnight Sovereign',
  sex: 'Stallion',
  stud: { mode: 'public', fee: 500 },
});
const mare = {
  id: 11,
  name: 'Wren',
  sex: 'Mare',
  ageYears: 5,
  breed: { id: 5, name: 'American Saddlebred' },
  inFoal: false,
  breedingCooldownEndsAt: null,
  pendingStudRequest: null,
  displayedHealth: 'Good',
};
const marked = [['profile'], ['horses', 'probe'], ['marketplace', 'probe']];
const gaveUp = () => new HttpResponse(null, { status: 408 });

function openRing() {
  server.use(
    http.get('*/api/v1/horses', () => HttpResponse.json({ success: true, data: [mare] })),
    http.post('*/api/v1/marketplace/buy/:horseId', gaveUp),
    http.post('*/api/v1/studs/:sireId/bookings', gaveUp)
  );
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  clients.push(client);
  render(
    <QueryClientProvider client={client}>
      <MockAuthProvider userOverrides={{ money: 10_000 }}>
        <MemoryRouter>
          <RingPanel horse={stallion} isStarred={false} onStar={() => {}} onPurchased={() => {}} />
        </MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
  for (const key of marked) client.setQueryData(key, {});
  return client;
}

const expectMarked = (client: QueryClient) =>
  waitFor(() => {
    for (const key of marked) expect(client.getQueryState(key)?.isInvalidated).toBe(true);
  });

describe('the ring after a 408', () => {
  it('marks the balance, horses and marketplace out of date after Buy', async () => {
    const client = openRing();

    await userEvent.click(screen.getByRole('button', { name: /^Buy for/ }));

    await expectMarked(client);
  });

  it('marks them after a stud booking', async () => {
    const client = openRing();

    await userEvent.click(screen.getByRole('button', { name: /^Breed · / }));
    fireEvent.change(await screen.findByLabelText('Choose one of your mares'), {
      target: { value: '11' },
    });

    await expectMarked(client);
  });
});
