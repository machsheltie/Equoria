/**
 * Buy sends the price on the button, and a changed price lands on the button
 * (Equoria-b6zb2). Owner ruling 2026-10-26: no confirm page, no receipt: the
 * price is on the button and one click buys.
 *
 * Real dialog, real hook, real apiClient; MSW stands in for the HTTP boundary
 * only and answers with the backend's real "priceChanged" refusal body.
 */

import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import { ListingDetailDialog } from '../ListingDetailDialog';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

const listing = {
  id: 21,
  horseId: 21,
  name: 'Nimbus',
  breed: 'Arabian',
  age: 5,
  sex: 'Mare',
  salePrice: 1_000,
  seller: 'Someone',
  imageUrl: null,
  stats: {},
} as unknown as React.ComponentProps<typeof ListingDetailDialog>['listing'];

function renderDialog(userBalance: number, onPurchased: (_name: string) => void = () => {}) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <ListingDetailDialog
          listing={listing}
          userBalance={userBalance}
          onClose={() => {}}
          onPurchased={onPurchased}
        />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

const priceChanged = (currentPrice: number) =>
  HttpResponse.json(
    {
      success: false,
      message: 'The price changed',
      code: 'priceChanged',
      data: { currentPrice },
    },
    { status: 409 }
  );

const bought = () =>
  HttpResponse.json({
    success: true,
    data: {
      horseName: 'Nimbus',
      salePrice: 9_000,
      sellerUsername: 'Someone',
      saleId: 1,
      newBalance: 1_000,
    },
  });

describe('ListingDetailDialog — buys at the price on the button (Equoria-b6zb2)', () => {
  it('sends the price shown on the button with the Buy request', async () => {
    const sent: unknown[] = [];
    server.use(
      http.post(`${base}/api/v1/marketplace/buy/:id`, async ({ request }) => {
        sent.push(await request.json());
        return bought();
      })
    );
    const user = userEvent.setup();
    renderDialog(5_000);

    await user.click(screen.getByRole('button', { name: /buy now/i }));

    await screen.findByRole('button', { name: /buy now/i });
    expect(sent).toEqual([{ price: 1_000 }]);
  });

  it('shows the new price on the button after a refusal, then buys at it on the next click', async () => {
    const sent: unknown[] = [];
    server.use(
      http.post(`${base}/api/v1/marketplace/buy/:id`, async ({ request }) => {
        const body = (await request.json()) as { price: number };
        sent.push(body);
        return body.price === 9_000 ? bought() : priceChanged(9_000);
      })
    );
    const user = userEvent.setup();
    const purchased: string[] = [];
    renderDialog(20_000, (name) => purchased.push(name));

    const button = screen.getByRole('button', { name: /buy now/i });
    expect(button).toHaveTextContent('1,000');
    await user.click(button);

    // The refusal is said at the button and the button now carries the new price.
    expect(await screen.findByRole('alert')).toHaveTextContent(/price changed/i);
    const refreshed = screen.getByRole('button', { name: /buy now/i });
    expect(refreshed).toHaveTextContent('9,000');
    expect(refreshed).not.toHaveTextContent('1,000');
    expect(screen.queryByText(/confirm purchase/i)).not.toBeInTheDocument();
    expect(purchased).toEqual([]);

    await user.click(refreshed);
    await screen.findByRole('button', { name: /buy now/i });
    expect(sent).toEqual([{ price: 1_000 }, { price: 9_000 }]);
    expect(purchased).toEqual(['Nimbus']);
  });

  it('disables the button when the new price is more than the balance', async () => {
    server.use(http.post(`${base}/api/v1/marketplace/buy/:id`, () => priceChanged(9_000)));
    const user = userEvent.setup();
    renderDialog(5_000);

    await user.click(screen.getByRole('button', { name: /buy now/i }));

    const refreshed = await screen
      .findByText(/price changed/i, { exact: false })
      .then(() => screen.getByRole('button', { name: /buy now/i }));
    expect(refreshed).toHaveTextContent('9,000');
    expect(refreshed).toBeDisabled();
  });

  it('shows the whole horse (Equoria-3tg70)', () => {
    renderDialog(5_000);
    const picture = screen.getByRole('img', { name: 'Nimbus' });
    expect(picture.closest('.horse-picture')).not.toBeNull();
    expect(picture).not.toHaveClass('object-cover');
  });
});
