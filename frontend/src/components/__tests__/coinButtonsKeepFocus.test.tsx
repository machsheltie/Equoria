/**
 * A button that spends or takes coins keeps the keyboard's place through its busy
 * state, and one press sends one request (Equoria-r4j5y, slice 5). Real components,
 * hooks and apiClient; MSW only at the HTTP boundary. jsdom leaves the focus on a
 * disabled button, where a browser takes it off, so each case takes it off itself.
 */
import React from 'react';
import { describe, it, expect } from 'vitest';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay, http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import { groomPay, weekEndsAt } from '@/pages/__tests__/staffPage.testHelpers';
import HorseMarketplacePage from '@/pages/HorseMarketplacePage';
import {
  api,
  ok,
  refused,
  held,
  show,
  elsewhere,
  paid,
  payPlace,
  serveTraining,
  nextWeek,
  trained,
  trainPlace,
  nimbus,
  buyPlace,
  verdict,
  enterPlace,
  request,
  answerPlace,
  withdrawPlace,
  places,
  dropFocus,
  pressAndInsist,
  rests,
  settle,
} from './coinButtonPlaces.testHelpers';

describe.each(places)('$name', ({ open, closes }) => {
  it('Enter sends once, and after a yes the keyboard has its place', async () => {
    const place = await open();
    await pressAndInsist(place, '{Enter}');
    place.line.answer(place.yes());
    await rests(place.afterYes);
    await settle();
    expect(place.afterYes()).toHaveFocus();
    expect(place.line.sent).toBe(1);
  });

  it('Space sends once, and after a no the keyboard has its place', async () => {
    const place = await open();
    await pressAndInsist(place, ' ');
    place.line.answer(place.no?.() ?? refused());
    await rests(place.afterNo);
    // A held Enter must not press it again once the answer is back.
    expect(fireEvent.keyDown(place.button, { key: 'Enter', repeat: true })).toBe(false);
    await settle();
    expect(place.line.sent).toBe(1);
  });

  it('two clicks in one moment send one request', async () => {
    const place = await open();
    act(() => {
      place.button.click();
      place.button.click();
    });
    await waitFor(() => expect(place.line.sent).toBeGreaterThan(0));
    await settle();
    expect(place.line.sent).toBe(1);
    place.line.answer(place.yes());
  });

  it.each(closes ? ['no'] : ['yes', 'no'])(
    'a player who moved on is not pulled back after a %s',
    async (answer) => {
      const place = await open();
      await pressAndInsist(place, '{Enter}');
      const other = (place.other ?? elsewhere)();
      other.focus();
      place.line.answer(answer === 'yes' ? place.yes() : (place.no?.() ?? refused()));
      // An answer may take the button away, and a button that has gone keeps what it said.
      await waitFor(() =>
        expect(place.button.isConnected && place.button.hasAttribute('aria-busy')).toBe(false)
      );
      if (answer === 'yes') await waitFor(() => expect(place.afterYes()).toBeInTheDocument());
      await waitFor(() => expect(screen.queryByText(place.says)).not.toBeInTheDocument());
      await settle();
      expect(other).toHaveFocus();
    }
  );
});

describe('when the answer leaves nothing to press', () => {
  it('Pay Groom: paid elsewhere, the keyboard rests on "Paid this week"', async () => {
    const place = await payPlace('groom');
    await pressAndInsist(place, '{Enter}');
    server.use(
      http.get(api('groom-salaries/pay-status'), async () => {
        await delay(30);
        return ok({ weekEndsAt, money: 1_000, grooms: [groomPay(1, paid())] });
      })
    );
    place.line.answer(refused(409));
    await rests(() => screen.getByText('Paid this week'));
    expect(place.button).toBeDisabled();
  });

  it('Buy now: a price beyond the balance leaves the keyboard on the refusal', async () => {
    const place = await buyPlace();
    await pressAndInsist(place, '{Enter}');
    place.line.answer(refused(409, { code: 'priceChanged', data: { currentPrice: 9_000 } }));
    await rests(() => screen.getByRole('alert').parentElement as HTMLElement);
    expect(place.button).toBeDisabled();
  });

  it('Enter a show: an entry the re-read no longer allows rests on the refusal', async () => {
    const place = await enterPlace();
    await pressAndInsist(place, '{Enter}');
    server.use(http.get(api('competition/conformation/eligibility/7'), () => ok(verdict(false))));
    place.line.answer(refused(409));
    await screen.findByText('Starlight is already entered.');
    await rests(() => screen.getByRole('alert'));
    expect(place.button).toBeDisabled();
  });

  it('Train: the keyboard arrives on the status line once the rest is read', async () => {
    let read = () => {};
    const cooled = new Promise<void>((resolve) => (read = resolve));
    const place = await trainPlace();
    serveTraining(async () => {
      await cooled;
      return [{ discipline: 'Dressage', nextEligibleDate: nextWeek }];
    });
    await pressAndInsist(place, '{Enter}');
    place.line.answer(trained());
    await waitFor(() => expect(place.button).not.toBeInTheDocument());
    await settle();
    read();
    await rests(() => screen.getByTestId('training-status-line'));
    expect(screen.getByTestId('training-status-line')).toHaveTextContent('Next training available');
  });

  it.each([
    ['7. Accept', () => answerPlace('approve'), 'approve'],
    ['8. Reject', () => answerPlace('reject'), 'reject'],
  ])('%s: a request already ended rests on the refusal', async (_name, open) => {
    const place = await open();
    await pressAndInsist(place, '{Enter}');
    server.use(
      http.get(api('studs/requests'), async () => {
        await delay(30);
        return ok({ requests: [{ ...request(), status: 'CANCELLED' }] });
      })
    );
    place.line.answer(refused(409));
    await waitFor(() => expect(place.button).not.toBeInTheDocument());
    await rests(() => screen.getByRole('alert').parentElement as HTMLElement);
  });

  it('9. Withdraw: a request already ended rests on its status line', async () => {
    const place = await withdrawPlace();
    await pressAndInsist(place, '{Enter}');
    server.use(
      http.get(api('studs/requests'), async () => {
        await delay(30);
        return ok({ requests: [{ ...request(), status: 'COMPLETED' }] });
      })
    );
    place.line.answer(refused(409));
    await waitFor(() => expect(place.button).not.toBeInTheDocument());
    await rests(() => screen.getByText('Accepted, in foal'));
  });
});

describe('Buy now on the Marketplace page', () => {
  it('after the purchase the keyboard is on the celebration', async () => {
    server.use(
      http.get(api('marketplace/search'), () =>
        ok({
          horses: [
            {
              ...nimbus,
              owner: { username: 'Someone' },
              sale: { price: 1_000 },
              stud: null,
              revealedTraits: { positive: [], negative: [] },
            },
          ],
          pagination: { page: 1, limit: 20, totalPages: 1, total: 1 },
        })
      ),
      http.get(api('auth/profile'), () =>
        HttpResponse.json({
          status: 'success',
          data: { user: { id: 1, username: 'tester', role: 'user', money: 5_000 } },
        })
      )
    );
    const line = held('post', 'marketplace/buy/21');
    show(<HorseMarketplacePage />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Buy Nimbus' }));
    const button = await screen.findByRole('button', { name: /buy now/i });
    await waitFor(() => expect(button).toBeEnabled());
    button.focus();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(line.sent).toBe(1));
    await waitFor(() => expect(button).toBeDisabled());
    dropFocus();
    line.answer(ok({ horseName: 'Nimbus', salePrice: 1_000, newBalance: 4_000 }));
    const celebration = await screen.findByTestId('cinematic-moment-overlay');
    expect(within(celebration).getByRole('status')).toHaveTextContent('Nimbus');
    await waitFor(() => expect(celebration.contains(document.activeElement)).toBe(true));
  });
});
