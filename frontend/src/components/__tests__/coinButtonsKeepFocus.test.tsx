/**
 * A button that spends or takes coins keeps the keyboard's place through its busy
 * state, and one press sends one request (Equoria-r4j5y, slice 5). Real components,
 * hooks and apiClient; MSW only at the HTTP boundary. jsdom leaves the focus on a
 * disabled button, where a browser takes it off, so each case takes it off itself.
 */
import React, { useState } from 'react';
import { describe, it, expect } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay, http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { server } from '@/test/msw/server';
import { MockAuthProvider } from '@/test/utils';
import {
  groom,
  groomPay,
  renderPage as renderStaffPage,
  rider,
  riderPay,
  serveStaff,
  weekEndsAt,
} from '@/pages/__tests__/staffPage.testHelpers';
import HorseMarketplacePage from '@/pages/HorseMarketplacePage';
import TrainingTab from '@/pages/horse-detail/TrainingTab';
import type { Horse } from '@/pages/horse-detail/HorseDetailPageTypes';
import StudStanding from '@/pages/horse-detail/stud/StudStanding';
import BreedingRequests from '@/pages/horse-detail/stud/BreedingRequests';
import ListForSaleModal from '@/pages/horse-detail/ListForSaleModal';
import { ListingDetailDialog } from '@/components/marketplace/ListingDetailDialog';
import ConformationEntryModal from '@/components/competition/ConformationEntryModal';

const api = (path: string) => `*/api/v1/${path}`;
const ok = (data: unknown) => HttpResponse.json({ success: true, data });
const refused = (status = 500, more: object = {}) =>
  HttpResponse.json({ success: false, message: 'server words', ...more }, { status });

/** A request kept waiting until the test answers it, and counting what was sent. */
function held(method: 'post' | 'delete', path: string) {
  let answer: (_response: Response) => void = () => {};
  const answered = new Promise<Response>((resolve) => (answer = resolve));
  const line = { sent: 0, answer: (response: Response) => answer(response) };
  server.use(
    http[method](api(path), async () => {
      line.sent += 1;
      return (await answered).clone();
    })
  );
  return line;
}

const newClient = () =>
  new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });

function show(ui: React.ReactElement) {
  return render(
    <QueryClientProvider client={newClient()}>
      <MockAuthProvider>
        <MemoryRouter>
          {ui}
          <button type="button">Elsewhere</button>
        </MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
}

/** A part of a page that a button opens as a window, closed by the window itself. */
function Opened({
  label,
  window,
}: {
  label: string;
  window: (_close: () => void) => React.JSX.Element;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        {label}
      </button>
      {open && window(() => setOpen(false))}
    </>
  );
}

async function openWindow(label: string, window: (_close: () => void) => React.JSX.Element) {
  show(<Opened label={label} window={window} />);
  await userEvent.click(screen.getByRole('button', { name: label }));
  return () => screen.getByRole('button', { name: label, hidden: true });
}

const elsewhere = () => screen.getByRole('button', { name: 'Elsewhere' });
const closeButton = () => screen.getByRole('button', { name: 'Close' });

interface Place {
  button: HTMLElement;
  line: { sent: number; answer: (_response: Response) => void };
  yes: () => Response;
  no?: () => Response;
  /** Where the keyboard ends after a yes, and after a no. */
  afterYes: () => HTMLElement;
  afterNo: () => HTMLElement;
  /** What the player may move to while it is busy. */
  other?: () => HTMLElement;
  /** What a screen reader is told while it is busy. */
  says: string;
  /** The line arrives with its words, rather than standing empty before the press. */
  arrives?: boolean;
}

// 1. Pay Groom / Pay Rider
const paid = () => ({ weeklyFee: 300, paidThisWeek: true });

async function payPlace(kind: 'groom' | 'rider'): Promise<Place> {
  serveStaff(
    kind === 'groom'
      ? { grooms: [groom(1, 'Alice Thornton')], groomLines: [groomPay(1, { weeklyFee: 300 })] }
      : { riders: [rider], riderLines: [riderPay(5, { weeklyFee: 300 })] }
  );
  const line = held('post', kind === 'groom' ? 'groom-salaries/grooms/1/pay' : 'riders/5/pay');
  renderStaffPage();
  const button = await screen.findByTestId(kind === 'groom' ? 'pay-groom-1' : 'pay-rider-5');
  return {
    button,
    line,
    says: 'Sending the pay…',
    yes: () =>
      ok({
        weekEndsAt,
        money: 700,
        ...(kind === 'groom'
          ? { grooms: [groomPay(1, paid())] }
          : { riders: [riderPay(5, paid())] }),
      }),
    afterYes: () => screen.getByText('Paid this week'),
    afterNo: () => button,
    other: () => screen.getByRole('link', { name: /Open Groom Quarters/ }),
  };
}

// 2. Train
const horse: Horse = {
  id: 1,
  name: 'TestFixture-Comet',
  breed: 'Thoroughbred',
  age: 5,
  gender: 'Mare',
  dateOfBirth: '2021-01-01T00:00:00Z',
  healthStatus: 'Good',
  stats: {
    precision: 50,
    strength: 50,
    speed: 50,
    agility: 50,
    intelligence: 50,
    stamina: 50,
    balance: 50,
    flexibility: 50,
    obedience: 50,
    focus: 50,
  },
  disciplineScores: { Dressage: 10 },
};

function serveTraining(overview: () => unknown[] | Promise<unknown[]> = () => []) {
  server.use(
    http.get(api('trainers/assignments'), () =>
      ok([
        {
          id: 71,
          trainerId: 31,
          horseId: 1,
          horseName: 'TestFixture-Comet',
          trainerName: 'Alice Thornton',
          trainerPersonality: 'patient',
          trainerSessionRate: 200,
          startDate: '2026-10-01T00:00:00Z',
          isActive: true,
        },
      ])
    ),
    http.get(api('training/status/:horseId'), async () => ok(await overview()))
  );
}

/** A week on: a date years away overflows the page's timer for the end of the rest. */
const nextWeek = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

const trained = () =>
  HttpResponse.json({
    success: true,
    message: 'server words',
    updatedScore: 15,
    nextEligibleDate: nextWeek,
  });

async function trainPlace(): Promise<Place> {
  serveTraining();
  const line = held('post', 'training/train');
  show(<TrainingTab horse={horse} />);
  await userEvent.click(await screen.findByRole('button', { name: /select dressage/i }));
  const button = screen.getByTestId('train-button');
  return {
    button,
    line,
    says: 'Sending your horse to train…',
    yes: trained,
    afterYes: () => screen.getByTestId('training-status-line'),
    afterNo: () => button,
  };
}

// 3. Buy now
const nimbus = {
  id: 21,
  name: 'Nimbus',
  breed: 'Arabian',
  age: 5,
  sex: 'Mare',
  color: 'Golden Bay',
  salePrice: 1_000,
  seller: 'Someone',
  imageUrl: '/golden.webp',
  stats: { speed: 1, stamina: 2, agility: 3, precision: 4, strength: 5, intelligence: 6 },
};

async function buyPlace(): Promise<Place> {
  const line = held('post', 'marketplace/buy/21');
  const opener = await openWindow('Open the listing', (close) => (
    <ListingDetailDialog listing={nimbus} userBalance={5_000} onClose={close} onPurchased={close} />
  ));
  const button = await screen.findByRole('button', { name: /buy now/i });
  return {
    button,
    line,
    says: 'Buying the horse…',
    yes: () => ok({ horseName: 'Nimbus', salePrice: 1_000, newBalance: 4_000 }),
    afterYes: opener,
    afterNo: () => button,
    other: closeButton,
  };
}

// 4. Enter a Conformation show
const verdict = (eligible: boolean) => ({
  horseId: 7,
  horseName: 'Starlight',
  eligible,
  errors: eligible ? [] : ['Starlight is already entered.'],
  warnings: [],
  ageClass: 'Mature',
  groomAssigned: true,
});

async function enterPlace(): Promise<Place> {
  server.use(
    http.get(api('competition/conformation/eligibility/7'), () => ok(verdict(true))),
    http.get(api('grooms/user/:userId'), () =>
      ok([{ id: 3, name: 'Mara Quill', personality: 'gentle', starLevel: 2 }])
    )
  );
  const line = held('post', 'competition/conformation/enter');
  const opener = await openWindow('Enter Show', (close) => (
    <ConformationEntryModal
      isOpen
      onClose={close}
      show={{ id: 101, name: 'Moonlit Classic', entryFee: 250 }}
      horse={{ id: 7, name: 'Starlight', sex: 'Mare' }}
    />
  ));
  await screen.findByRole('option', { name: /mara quill/i });
  await userEvent.selectOptions(screen.getByTestId('conformation-groom-select'), '3');
  const button = screen.getByTestId('conformation-entry-submit');
  await waitFor(() => expect(button).toBeEnabled());
  return {
    button,
    line,
    says: 'Sending your entry…',
    yes: () => ok({ entryId: 1, horseId: 7, showId: 101, feePaid: 250 }),
    afterYes: opener,
    afterNo: () => screen.getByRole('alert'),
    other: closeButton,
  };
}

// 5 and 6. Stud standing
function standing() {
  show(
    <StudStanding
      horseId={5}
      horseName="Thunder Orchard"
      ageYears={6}
      studStatus="At Public Stud"
      studFee={500}
    />
  );
}

async function feePlace(): Promise<Place> {
  const line = held('post', 'horses/5/stud-listing');
  standing();
  const field = screen.getByLabelText('Stud fee (EQ)');
  await userEvent.clear(field);
  await userEvent.type(field, '750');
  const button = screen.getByRole('button', { name: 'Save' });
  return {
    button,
    line,
    says: 'Saving the stud standing…',
    yes: () => ok({ studStatus: 'At Public Stud', studFee: 750 }),
    afterYes: () => button,
    afterNo: () => field,
  };
}

async function offStudPlace(): Promise<Place> {
  const line = held('delete', 'horses/5/stud-listing');
  standing();
  const button = screen.getByRole('radio', { name: 'Not at stud' });
  return {
    button,
    line,
    says: 'Saving the stud standing…',
    yes: () => ok({ studStatus: 'Not at Stud', studFee: 0 }),
    afterYes: () => button,
    afterNo: () => button,
  };
}

// 7, 8 and 9. Breeding requests
const request = () => ({
  id: 41,
  status: 'PENDING',
  fee: 500,
  createdAt: new Date().toISOString(),
  resolvedAt: null,
  declineReason: null as string | null,
  sire: { id: 5, name: 'Thunder Orchard' },
  dam: { id: 77, name: 'Wren' },
  counterparty: { username: 'Maple Run' },
});

/** The list as the server has it; `now` is the state the next read finds the request in. */
async function requests(side: 'stallion' | 'mare') {
  const now = { status: 'PENDING' };
  server.use(
    http.get(api('studs/requests'), () => ok({ requests: [{ ...request(), status: now.status }] }))
  );
  show(<BreedingRequests side={side} horseId={5} horseName="Thunder Orchard" />);
  await userEvent.click(screen.getByRole('button', { name: 'Breeding requests' }));
  await screen.findByRole('heading', { level: 4 });
  return now;
}

async function answerPlace(choice: 'approve' | 'reject'): Promise<Place> {
  const line = held('post', `studs/requests/41/${choice}`);
  const now = await requests('stallion');
  const button = screen.getByRole('button', {
    name: choice === 'approve' ? /^Accept Wren/ : 'Reject',
  });
  const said =
    choice === 'approve' ? /^Wren is in foal to Thunder Orchard\./ : /^You declined Wren\./;
  return {
    button,
    line,
    says: 'Sending your answer…',
    arrives: true,
    yes: () => {
      now.status = choice === 'approve' ? 'COMPLETED' : 'DECLINED';
      return ok({ requestId: 41 });
    },
    afterYes: () => screen.getByText(said),
    afterNo: () => button,
  };
}

async function withdrawPlace(): Promise<Place> {
  const line = held('post', 'studs/requests/41/cancel');
  const now = await requests('mare');
  const button = screen.getByRole('button', { name: 'Withdraw request' });
  return {
    button,
    line,
    says: 'Withdrawing your request…',
    yes: () => {
      now.status = 'CANCELLED';
      return ok({ requestId: 41 });
    },
    afterYes: () => screen.getByText('Withdrawn'),
    afterNo: () => button,
  };
}

// 10. List for sale
async function listPlace(): Promise<Place> {
  const line = held('post', 'marketplace/list');
  const opener = await openWindow('List for Sale', (close) => (
    <ListForSaleModal
      isOpen
      onClose={close}
      horseId={5}
      horseName="Thunder Orchard"
      onSuccess={() => {}}
    />
  ));
  const field = await screen.findByLabelText('Price (EQ)');
  await userEvent.type(field, '500');
  const button = screen.getByRole('button', { name: 'Confirm' });
  return {
    button,
    line,
    says: 'Listing your horse…',
    yes: () => ok({}),
    afterYes: opener,
    afterNo: () => field,
    other: closeButton,
  };
}

/** `closes`: a yes takes the whole window away, so nothing in it can hold the keyboard. */
const places: { name: string; open: () => Promise<Place>; closes?: boolean }[] = [
  { name: '1. Pay Groom', open: () => payPlace('groom') },
  { name: '1. Pay Rider', open: () => payPlace('rider') },
  { name: '2. Train', open: trainPlace },
  { name: '3. Buy now', open: buyPlace, closes: true },
  { name: '4. Enter a Conformation show', open: enterPlace, closes: true },
  { name: '5. Save stud fee', open: feePlace },
  { name: '6. Not at stud', open: offStudPlace },
  { name: '7. Accept', open: () => answerPlace('approve') },
  { name: '8. Reject', open: () => answerPlace('reject') },
  { name: '9. Withdraw request', open: withdrawPlace },
  { name: '10. Confirm listing', open: listPlace, closes: true },
];

/** As a browser does with the focus of a button that is disabled. */
function dropFocus() {
  const gone = document.createElement('button');
  document.body.append(gone);
  gone.focus();
  gone.remove();
  expect(document.body).toHaveFocus();
}

/** Press by keyboard, then try again while it is busy. */
async function pressAndInsist({ button, line, says, arrives }: Place, key: '{Enter}' | ' ') {
  const user = userEvent.setup();
  // A live region is heard when its words change, so it stands on the page beforehand.
  const standing = screen.queryAllByRole('status', { hidden: true });
  button.focus();
  await user.keyboard(key);
  await waitFor(() => expect(line.sent).toBe(1));
  await waitFor(() => expect(button).toBeDisabled());
  expect(button).toHaveAttribute('aria-busy', 'true');
  const said = screen.getByText(says);
  expect(said).toHaveAttribute('role', 'status');
  if (!arrives) expect(standing).toContain(said);
  await user.keyboard('{Enter}');
  await user.keyboard(' ');
  fireEvent.click(button);
  dropFocus();
  await user.keyboard('{Enter}');
  expect(line.sent).toBe(1);
}

const rests = (where: () => HTMLElement) => waitFor(() => expect(where()).toHaveFocus());

/** Long enough for an answer to be drawn and for a request on its way to arrive. */
const settle = () => act(() => delay(60));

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
