/**
 * When Buy in the Marketplace window is off for a horse known to be off sale, and what brings
 * it back (Equoria-s942n): an off-sale answer counts only while it is the newest thing heard.
 *
 * The real search with its window, real hooks and api client (listingWindowHarness).
 */

import { act, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { noteRefusal } from '@/hooks/api/saleNews';
import type { ApiError, MarketplaceSearchHorse } from '@/lib/api-client';
import { server } from '@/test/msw/server';
import {
  buyNow,
  client,
  found,
  hold,
  holds,
  openNimbus,
  press,
  purchased,
  readAgain,
  recolor,
  sell,
  sent,
  setSold,
  settle,
  showsCopper,
  showsPrice,
  stable,
} from './listingWindowHarness';

describe('Buy in the Marketplace window, for a horse that was sold to another player', () => {
  it('stays off once that is known, and keeps the words that say why', async () => {
    await openNimbus();
    setSold(true);
    await press();
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Buy Nimbus' })).toBeNull());
    expect(screen.getByRole('alert')).toHaveTextContent(/no longer for sale/i);
    expect(buyNow()).toBeDisabled();

    await press();
    expect(sent).toHaveLength(1);
  });

  it('comes back when a later read has the horse for sale again', async () => {
    await openNimbus();
    setSold(true);
    await press();
    expect(buyNow()).toBeDisabled();
    setSold(false);
    await readAgain(1_000);
    await showsPrice('1,000');
    await press();
    expect(sent).toHaveLength(2);
    expect(purchased).toHaveBeenCalledWith('Nimbus');
  });

  const allHorses = '/marketplace?forSale=0&atStud=0';

  /**
   * All horses, where a horse off sale keeps its row. Refused at 1,500, and pressed again before
   * the read after that refusal is answered: that one has it off sale. Gives back what lets the
   * second purchase be answered, with `refusal` if there is one. No later read holds the horse.
   */
  async function offSaleReadDuringAPurchase({
    link = allHorses,
    refusal,
    isOwnHorse = false,
  }: { link?: string; refusal?: () => Response; isOwnHorse?: boolean } = {}) {
    await openNimbus(link);
    sell(1_500);
    const answers: (() => void)[] = [];
    server.use(
      http.get(
        '*/api/v1/marketplace/search',
        async () => {
          await new Promise<void>((resolve) => answers.push(resolve));
          return found([{ ...stable, sale: null, ...(isOwnHorse && { isOwnHorse }) }]);
        },
        { once: true }
      ),
      // At its new price the horse is on another page of the search, and a read of it alone fails.
      http.get('*/api/v1/marketplace/search', ({ request }) =>
        new URL(request.url).searchParams.has('horseId')
          ? HttpResponse.json({}, { status: 500 })
          : found([])
      )
    );
    await press();
    await showsPrice('1,500');
    await waitFor(() => expect(answers).toHaveLength(1));

    if (refusal) refuseNext(refusal);
    const answer = hold('buy');
    await press();
    expect(sent).toHaveLength(2);
    const inTheList = () => screen.queryByRole('button', { name: 'Buy Nimbus', hidden: true });
    expect(inTheList()).not.toBeNull();
    answers[0]();
    await waitFor(() => expect(inTheList()).toBeNull());
    return answer;
  }

  /** The next purchase is answered with this, whatever the horse is. */
  const refuseNext = (refusal: () => Response) =>
    server.use(
      http.post('*/api/v1/auth/refresh-token', () => HttpResponse.json({}, { status: 401 })),
      http.post(
        '*/api/v1/marketplace/buy/:id',
        async ({ request }) => {
          sent.push((await request.json()) as { price: number; color: string });
          await holds.buy;
          return refusal();
        },
        { once: true }
      )
    );

  /** A new read of the search, which holds the horse with this sale. */
  async function readsSale(sale: { price: number } | null) {
    server.use(http.get('*/api/v1/marketplace/search', () => found([{ ...stable, sale }])));
    await act(() => client.invalidateQueries({ queryKey: ['marketplace', 'search'] }));
    await settle();
  }

  async function refusedAfterAnOffSaleRead() {
    const answer = await offSaleReadDuringAPurchase();
    sell(3_000);
    answer();
    await settle();
    await showsPrice('3,000');
  }

  const says = (status: number, code?: string, data?: object) => () =>
    HttpResponse.json({ success: false, message: 'server words', code, data }, { status });

  /**
   * Every way the server can fail to sell (buyHorseController.mjs and what stands before it),
   * and whether the answer itself says that the horse is off sale for this player.
   */
  const refusals: [string, () => Response, 'off sale' | 'not off sale'][] = [
    ['another price', says(409, 'priceChanged', { currentPrice: 1_800 }), 'not off sale'],
    ['another color', says(409, 'colorChanged'), 'not off sale'],
    ['not enough EQ', says(400, 'insufficientFunds'), 'not off sale'],
    ['a conflict without a code', says(409), 'not off sale'],
    ['a bad request', says(400), 'not off sale'],
    ['a forbidden request', says(403), 'not off sale'],
    ['a session that is over', says(401), 'not off sale'],
    ['too many requests', says(429), 'not off sale'],
    ['a busy server', says(503), 'not off sale'],
    ['a server fault', says(500), 'not off sale'],
    ['no answer', () => HttpResponse.error(), 'not off sale'],
    ['not for sale', says(400, 'notForSale'), 'off sale'],
    ['already yours', says(400, 'alreadyYours'), 'off sale'],
    ['no such horse', says(404), 'off sale'],
  ];

  it.each(refusals)('after an older off-sale read: %s', async (what, refusal, meaning) => {
    const answer = await offSaleReadDuringAPurchase({ refusal });
    answer();
    await settle();
    const shown = what === 'another price' ? 1_800 : 1_500;
    if (meaning === 'off sale') {
      expect(buyNow()).toBeDisabled();
      await press();
      expect(sent).toHaveLength(2);
      return;
    }
    await showsPrice(shown.toLocaleString('en-US'));
    sell(shown);
    await press();
    expect(sent.map(({ price }) => price)).toEqual([1_000, 1_500, shown]);
    expect(purchased).toHaveBeenCalledWith('Nimbus');
  });

  it.each(refusals)('before a newer off-sale read: %s', async (_what, refusal) => {
    await openNimbus(allHorses);
    sell(1_500);
    await press();
    await showsPrice('1,500');
    refuseNext(refusal);
    await press();
    expect(sent).toHaveLength(2);

    await readsSale(null);
    expect(buyNow()).toBeDisabled();
    await press();
    expect(sent).toHaveLength(2);

    await readsSale({ price: 1_500 });
    await showsPrice('1,500');
  });

  // The five steps of Codex, s942n round 4.
  it('comes back after a refusal for the color, though the read for it fails', async () => {
    const answer = await offSaleReadDuringAPurchase({ link: `${allHorses}&color=Golden+Bay` });
    recolor();
    answer();
    await settle();
    expect(screen.getByRole('alert')).toHaveTextContent(/changed color/i);
    await showsPrice('1,500');

    server.use(
      http.get('*/api/v1/marketplace/search', ({ request }) =>
        found(new URL(request.url).searchParams.has('color') ? [] : [stable])
      )
    );
    await press();
    await showsCopper();
    await showsPrice('1,500');
    await press();
    expect(sent.slice(1)).toEqual([
      { price: 1_500, color: 'Golden Bay' },
      { price: 1_500, color: 'Golden Bay' },
      { price: 1_500, color: 'Copper Bay' },
    ]);
    expect(purchased).toHaveBeenCalledWith('Nimbus');
  });

  it('stays off when the answer is lost but a read has the horse as the player’s own', async () => {
    const answer = await offSaleReadDuringAPurchase({
      refusal: () => HttpResponse.error(),
      isOwnHorse: true,
    });
    answer();
    await settle();
    expect(buyNow()).toBeDisabled();
  });

  describe('when a booking of the horse is refused, which says nothing of the sale', () => {
    /** As the sale ring notes it. */
    const refuseBooking = async () => {
      act(() => {
        noteRefusal(
          client,
          stable.id,
          'stud',
          { statusCode: 409 } as ApiError,
          stable as unknown as MarketplaceSearchHorse
        );
      });
      await settle();
    };

    it('stays off', async () => {
      await openNimbus(allHorses);
      sell(1_500);
      await press();
      await showsPrice('1,500');
      await readsSale(null);
      expect(buyNow()).toBeDisabled();
      await refuseBooking();
      expect(buyNow()).toBeDisabled();
    });

    it('stays on after a purchase that got no answer', async () => {
      const answer = await offSaleReadDuringAPurchase({ refusal: says(503) });
      answer();
      await settle();
      await showsPrice('1,500');
      await refuseBooking();
      await showsPrice('1,500');
    });
  });

  it('comes back when a refusal newer than that read gives its price', async () => {
    await refusedAfterAnOffSaleRead();
    await press();
    expect(sent.map(({ price }) => price)).toEqual([1_000, 1_500, 3_000]);
    expect(purchased).toHaveBeenCalledWith('Nimbus');
  });

  it('stays off when a second refusal, not a read, says so after one that gave a price', async () => {
    await openNimbus();
    sell(2_000);
    const answer = hold('search');
    await press();
    await showsPrice('2,000');
    setSold(true);
    await press();
    expect(sent).toHaveLength(2);
    expect(buyNow()).toBeDisabled();
    answer();
    await settle();
    expect(buyNow()).toBeDisabled();
  });

  it('goes again when a read newer than that refusal has the horse off sale', async () => {
    await refusedAfterAnOffSaleRead();
    server.use(http.get('*/api/v1/marketplace/search', () => found([{ ...stable, sale: null }])));
    await act(() => client.invalidateQueries({ queryKey: ['marketplace', 'search'] }));
    await waitFor(() => expect(buyNow()).toBeDisabled());
    await press();
    expect(sent).toHaveLength(2);
  });
});
