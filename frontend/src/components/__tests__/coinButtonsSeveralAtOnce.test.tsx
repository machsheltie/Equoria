/**
 * Coin buttons when more than one thing is on its way (Equoria-r4j5y, slice 5): two rows pressed
 * before either is answered, a page read again after the answer, and a page left meanwhile.
 */
import React, { useState } from 'react';
import { describe, it, expect, vi } from 'vitest';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http } from 'msw';
import { server } from '@/test/msw/server';
import {
  groom,
  groomPay,
  renderPage as renderStaffPage,
  serveStaff,
  weekEndsAt,
} from '@/pages/__tests__/staffPage.testHelpers';
import StudStanding from '@/pages/horse-detail/stud/StudStanding';
import BreedingRequests from '@/pages/horse-detail/stud/BreedingRequests';
import ListForSaleModal from '@/pages/horse-detail/ListForSaleModal';
import {
  api,
  ok,
  refused,
  held,
  show,
  elsewhere,
  payPlace,
  serveTraining,
  trained,
  trainPlace,
  request,
  withdrawPlace,
  dropFocus,
  rests,
  settle,
} from './coinButtonPlaces.testHelpers';

/** One press by keyboard, with the focus dropped as a browser does once the button is off. */
async function pressOnce(button: HTMLElement) {
  button.focus();
  await userEvent.setup().keyboard('{Enter}');
  await waitFor(() => expect(button).toBeDisabled());
  dropFocus();
}

/** Two rows of one list, each with its own button and its own place for the keyboard. */
interface Two {
  lines: { sent: number; answer: (_response: Response) => void }[];
  buttons: HTMLElement[];
  yes: (_at: number) => Response;
  afterYes: (_at: number) => HTMLElement;
}

async function twoGrooms(): Promise<Two> {
  const isPaid = [false, false];
  const pay = () => ({
    weekEndsAt,
    money: 1_000,
    grooms: isPaid.map((paidThisWeek, at) => groomPay(at + 1, { weeklyFee: 300, paidThisWeek })),
  });
  serveStaff({ grooms: [groom(1, 'Alice Thornton'), groom(2, 'Bram Hollis')] });
  server.use(http.get(api('groom-salaries/pay-status'), () => ok(pay())));
  const lines = [1, 2].map((id) => held('post', `groom-salaries/grooms/${id}/pay`));
  renderStaffPage();
  const buttons = [await screen.findByTestId('pay-groom-1'), screen.getByTestId('pay-groom-2')];
  return {
    lines,
    buttons,
    yes: (at) => {
      isPaid[at] = true;
      return ok(pay());
    },
    afterYes: (at) =>
      within(screen.getByTestId(`staff-groom-${at + 1}`)).getByText('Paid this week'),
  };
}

async function twoRequests(): Promise<Two> {
  const mares = ['Wren', 'Bramble'];
  const status = ['PENDING', 'PENDING'];
  server.use(
    http.get(api('studs/requests'), () =>
      ok({
        requests: mares.map((name, at) => ({
          ...request(),
          id: 41 + at,
          status: status[at],
          dam: { id: 77 + at, name },
        })),
      })
    )
  );
  const lines = [41, 42].map((id) => held('post', `studs/requests/${id}/approve`));
  show(<BreedingRequests side="stallion" horseId={5} horseName="Thunder Orchard" />);
  await userEvent.click(screen.getByRole('button', { name: 'Breeding requests' }));
  const buttons = [
    await screen.findByRole('button', { name: /^Accept Wren/ }),
    screen.getByRole('button', { name: /^Accept Bramble/ }),
  ];
  return {
    lines,
    buttons,
    yes: (at) => {
      status[at] = 'COMPLETED';
      return ok({ requestId: 41 + at });
    },
    afterYes: (at) => screen.getByText(new RegExp(`^${mares[at]} is in foal`)),
  };
}

describe.each([
  ['Pay Groom', twoGrooms],
  ['Accept', twoRequests],
])('%s pressed on two rows before either is answered', (_name, open) => {
  const over = (button: HTMLElement) =>
    waitFor(() => expect(button.isConnected && button.hasAttribute('aria-busy')).toBe(false));

  it.each(['accepted', 'refused'])(
    'the first press is %s first: the keyboard waits for the second',
    async (first) => {
      const { lines, buttons, yes, afterYes } = await open();
      await pressOnce(buttons[0]);
      await pressOnce(buttons[1]);
      lines[0].answer(first === 'accepted' ? yes(0) : refused());
      await over(buttons[0]);
      await settle();
      expect(document.body).toHaveFocus();
      lines[1].answer(yes(1));
      await rests(() => afterYes(1));
      expect(lines.map(({ sent }) => sent)).toEqual([1, 1]);
    }
  );

  it.each(['accepted', 'refused'])(
    'the first press is %s last: the keyboard stays with the second',
    async (first) => {
      const { lines, buttons, yes, afterYes } = await open();
      await pressOnce(buttons[0]);
      await pressOnce(buttons[1]);
      lines[1].answer(yes(1));
      await rests(() => afterYes(1));
      lines[0].answer(first === 'accepted' ? yes(0) : refused());
      await over(buttons[0]);
      await settle();
      expect(afterYes(1)).toHaveFocus();
    }
  );

  it('the second press is refused: the keyboard comes back to the second button', async () => {
    const { lines, buttons, yes } = await open();
    await pressOnce(buttons[0]);
    await pressOnce(buttons[1]);
    lines[1].answer(refused());
    await rests(() => buttons[1]);
    lines[0].answer(yes(0));
    await over(buttons[0]);
    await settle();
    expect(buttons[1]).toHaveFocus();
  });
});

it('a player who pressed another button since is not pulled back, wherever it left them', async () => {
  const place = await trainPlace();
  await pressOnce(place.button);
  await userEvent.click(elsewhere());
  dropFocus();
  place.line.answer(refused());
  await waitFor(() => expect(place.button).toBeEnabled());
  await settle();
  expect(document.body).toHaveFocus();
});

describe('a re-read after the answer', () => {
  const never = () => new Promise<never>(() => {});

  /** Runs with the clock in the test's hands. */
  async function withClock(run: () => Promise<void>) {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      await run();
    } finally {
      vi.useRealTimers();
    }
  }
  const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

  it('Pay Groom: one that never ends is waited for 20 seconds', async () => {
    const place = await payPlace('groom');
    await pressOnce(place.button);
    const asked = vi.fn();
    server.use(
      http.get(api('groom-salaries/pay-status'), () => {
        asked();
        return never();
      })
    );
    await withClock(async () => {
      place.line.answer(refused());
      await waitFor(() => expect(asked).toHaveBeenCalled());
      await waitFor(() => expect(place.button).toBeEnabled());
      await pass(1_000);
      expect(document.body).toHaveFocus();
      await pass(20_000);
      expect(place.button).toHaveFocus();
    });
  });

  it('Train: one that never ends is waited for 20 seconds', async () => {
    const place = await trainPlace();
    await pressOnce(place.button);
    serveTraining(never);
    await withClock(async () => {
      place.line.answer(trained());
      await waitFor(() => expect(place.button).not.toBeInTheDocument());
      await pass(21_000);
      expect(screen.getByTestId('training-status-line')).toHaveFocus();
    });
  });

  it('Train: one that fails rests on Try Again, not on an empty line', async () => {
    const place = await trainPlace();
    await pressOnce(place.button);
    server.use(http.get(api('training/status/:horseId'), () => refused()));
    place.line.answer(trained());
    await rests(() => screen.getByRole('button', { name: 'Try Again' }));
    const again = screen.getByRole('button', { name: 'Try Again' });
    expect(fireEvent.keyDown(again, { key: 'Enter', repeat: true })).toBe(false);
  });

  it('Withdraw: busy until the list is read, so a second Enter withdraws nothing', async () => {
    const place = await withdrawPlace();
    await pressOnce(place.button);
    let read = () => {};
    const isRead = new Promise<void>((resolve) => (read = resolve));
    const asked = vi.fn();
    server.use(
      http.get(api('studs/requests'), async () => {
        asked();
        await isRead;
        return ok({ requests: [{ ...request(), status: 'CANCELLED' }] });
      })
    );
    place.line.answer(ok({ requestId: 41 }));
    await waitFor(() => expect(asked).toHaveBeenCalled());
    await settle();
    expect(place.button).toBeDisabled();
    expect(place.button).toHaveAttribute('aria-busy', 'true');
    read();
    await rests(place.afterYes);
    expect(place.line.sent).toBe(1);
  });

  it('Withdraw: a read that fails leaves it withdrawn all the same', async () => {
    const place = await withdrawPlace();
    await pressOnce(place.button);
    server.use(http.get(api('studs/requests'), () => refused()));
    place.line.answer(ok({ requestId: 41 }));
    await rests(place.afterYes);
    expect(place.button).not.toBeInTheDocument();
  });

  it('Withdraw: a read that never ends is waited for 20 seconds', async () => {
    const place = await withdrawPlace();
    await pressOnce(place.button);
    server.use(http.get(api('studs/requests'), never));
    await withClock(async () => {
      place.line.answer(ok({ requestId: 41 }));
      await pass(1_000);
      expect(place.button).toBeDisabled();
      await pass(20_000);
      await rests(place.afterYes);
    });
  });
});

/** Pages one after another in one visit, as when a player leaves while an answer is awaited. */
function Pages({ pages }: { pages: React.JSX.Element[] }) {
  const [at, setAt] = useState(0);
  return (
    <>
      <React.Fragment key={at}>{pages[at]}</React.Fragment>
      <button type="button" onClick={() => setAt((page) => page + 1)}>
        Turn the page
      </button>
    </>
  );
}
const turnPage = () =>
  fireEvent.click(screen.getByRole('button', { name: 'Turn the page', hidden: true }));

describe('the page left while an answer is awaited', () => {
  const listing = (horseId: number) => (
    <ListForSaleModal
      isOpen
      onClose={() => {}}
      horseId={horseId}
      horseName={`Horse ${horseId}`}
      onSuccess={() => {}}
    />
  );
  const pressConfirm = async () => {
    await userEvent.type(await screen.findByLabelText('Price (EQ)'), '500');
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
  };

  it('another horse can be listed meanwhile', async () => {
    const line = held('post', 'marketplace/list');
    show(<Pages pages={[listing(5), listing(6)]} />);
    await pressConfirm();
    await waitFor(() => expect(line.sent).toBe(1));
    turnPage();
    await pressConfirm();
    await waitFor(() => expect(line.sent).toBe(2));
  });

  it('the same horse shows that her listing is on its way', async () => {
    const line = held('post', 'marketplace/list');
    show(<Pages pages={[listing(5), listing(5)]} />);
    await pressConfirm();
    await waitFor(() => expect(line.sent).toBe(1));
    turnPage();
    const button = await screen.findByRole('button', { name: 'Listing…' });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('aria-busy', 'true');
    line.answer(refused());
    expect(await screen.findByRole('button', { name: 'Confirm' })).not.toHaveAttribute('aria-busy');
  });

  it('the same stallion shows that his stud standing is on its way', async () => {
    const stallion = (
      <StudStanding
        horseId={5}
        horseName="Thunder Orchard"
        ageYears={6}
        studStatus="At Public Stud"
        studFee={500}
      />
    );
    const line = held('delete', 'horses/5/stud-listing');
    show(<Pages pages={[stallion, stallion]} />);
    fireEvent.click(screen.getByRole('radio', { name: 'Not at stud' }));
    await waitFor(() => expect(line.sent).toBe(1));
    turnPage();
    const radio = screen.getByRole('radio', { name: 'Not at stud' });
    expect(radio).toBeDisabled();
    expect(radio).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled();
    line.answer(refused());
    await waitFor(() => expect(radio).toBeEnabled());
  });
});
