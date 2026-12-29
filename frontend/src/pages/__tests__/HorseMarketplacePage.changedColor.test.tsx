/**
 * A horse that got another shade after the buyer opened it (Equoria-li9s4.5): the page sends the
 * color it showed, a refusal is one sentence at the button, and the page reads the listing again,
 * so the next click buys the horse as it looks now.
 *
 * Real page, hooks and api client; MSW stands in for the server only.
 */

import React from 'react';
import { beforeEach, describe, expect, it } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import HorseMarketplacePage from '../HorseMarketplacePage';

const goldenBay = '/images/breeds/morgan/goldenbay.webp';
const copperBay = '/images/breeds/morgan/copperbay.webp';
const sentence =
  'This horse has changed color since you opened it, so take another look before you buy.';

const morgan = {
  id: 77,
  name: 'Nimbus',
  breed: 'Morgan',
  age: 5,
  sex: 'Mare',
  color: 'Golden Bay' as string | null,
  owner: { username: 'Someone' },
  imageUrl: goldenBay,
  stats: { speed: 1, stamina: 2, agility: 3, precision: 4, strength: 5, intelligence: 6 },
  revealedTraits: { positive: [], negative: [] },
  sale: { price: 400 } as { price: number } | null,
  stud: null,
};

/** The horse as the server has it, and what the page has sent. */
let stable: typeof morgan;
let sent: unknown[];

beforeEach(() => {
  stable = { ...morgan };
  sent = [];
  server.use(
    http.get('*/api/v1/auth/profile', () =>
      HttpResponse.json({
        status: 'success',
        data: { user: { id: 1, username: 'tester', role: 'user', money: 1_000 } },
      })
    ),
    http.get('*/api/v1/marketplace/search', ({ request }) => {
      const wanted = new URL(request.url).searchParams.get('color');
      const found = stable.sale && (!wanted || wanted === stable.color);
      return HttpResponse.json({
        success: true,
        data: {
          horses: found ? [stable] : [],
          pagination: { page: 1, limit: 20, totalPages: 1, total: found ? 1 : 0 },
        },
      });
    }),
    http.post('*/api/v1/marketplace/buy/:horseId', async ({ request }) => {
      const body = (await request.json()) as { price: number; color?: string | null };
      sent.push(body);
      if (body.color !== stable.color) {
        return HttpResponse.json(
          { success: false, message: 'Server words', code: 'colorChanged' },
          { status: 409 }
        );
      }
      return HttpResponse.json({
        success: true,
        data: {
          horseName: stable.name,
          salePrice: 400,
          sellerUsername: 'Someone',
          saleId: 1,
          newBalance: 600,
        },
      });
    })
  );
});

async function openNimbus(link = '/marketplace') {
  const user = userEvent.setup();
  render(
    <QueryClientProvider
      client={
        new QueryClient({
          defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
        })
      }
    >
      <MemoryRouter initialEntries={[link]}>
        <HorseMarketplacePage />
      </MemoryRouter>
    </QueryClientProvider>
  );
  await user.click(await screen.findByRole('button', { name: 'Buy Nimbus' }));
  await waitFor(() => expect(buyNow()).toBeEnabled());
  return user;
}

const buyNow = () => screen.getByRole('button', { name: /buy now/i });
const dialog = () => within(screen.getByTestId('listing-detail-dialog'));
const pictureInDialog = () =>
  screen.getByTestId('listing-detail-dialog').querySelector('img')?.getAttribute('src');

describe('HorseMarketplacePage: a horse that changed color after it was opened', () => {
  it('sends the color it showed with the price', async () => {
    const user = await openNimbus();
    await user.click(buyNow());
    await waitFor(() => expect(sent).toEqual([{ price: 400, color: 'Golden Bay' }]));
  });

  it('sends null for a horse shown without a color', async () => {
    stable.color = null;
    const user = await openNimbus();
    await user.click(buyNow());
    await waitFor(() => expect(sent).toEqual([{ price: 400, color: null }]));
  });

  // With a color picked in the search, the changed horse is no longer in the list behind.
  it.each([
    ['', '/marketplace'],
    [', also when the search asked for the old color', '/marketplace?color=Golden+Bay'],
  ])('says so, shows it as it is now and sells it on the next click%s', async (_what, link) => {
    const user = await openNimbus(link);
    expect(pictureInDialog()).toContain(goldenBay);
    stable = { ...stable, color: 'Copper Bay', imageUrl: copperBay };
    await user.click(buyNow());

    expect(await dialog().findByRole('alert')).toHaveTextContent(sentence);
    await waitFor(() => expect(pictureInDialog()).toContain(copperBay));
    expect(dialog().getByRole('alert')).toHaveTextContent(sentence);
    expect(sent).toHaveLength(1);

    await user.click(buyNow());
    await waitFor(() =>
      expect(sent).toEqual([
        { price: 400, color: 'Golden Bay' },
        { price: 400, color: 'Copper Bay' },
      ])
    );
    expect(await screen.findByTestId('cinematic-moment-subtitle')).toHaveTextContent(
      'Nimbus is now in your stable!'
    );
  });

  it('reads again on the next press when the first read failed', async () => {
    const user = await openNimbus();
    stable = { ...stable, color: 'Copper Bay', imageUrl: copperBay };
    server.use(
      http.get('*/api/v1/marketplace/search', () => HttpResponse.json({}, { status: 400 }), {
        once: true,
      }),
      http.get('*/api/v1/marketplace/search', () => HttpResponse.json({}, { status: 400 }), {
        once: true,
      })
    );
    await user.click(buyNow());
    expect(await dialog().findByRole('alert')).toHaveTextContent(sentence);
    expect(pictureInDialog()).toContain(goldenBay);

    await user.click(buyNow());
    await waitFor(() => expect(pictureInDialog()).toContain(copperBay));
    expect(sent).toEqual([
      { price: 400, color: 'Golden Bay' },
      { price: 400, color: 'Golden Bay' },
    ]);
  });

  it('keeps the horse open when it is no longer for sale, and still asks for the old color', async () => {
    const user = await openNimbus();
    stable = { ...stable, color: 'Copper Bay', imageUrl: copperBay, sale: null };
    await user.click(buyNow());
    expect(await dialog().findByRole('alert')).toHaveTextContent(sentence);
    await user.click(buyNow());
    await waitFor(() => expect(sent).toHaveLength(2));
    expect(sent[1]).toEqual({ price: 400, color: 'Golden Bay' });
  });
});
