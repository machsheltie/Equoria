/**
 * StaffPage (Equoria-rdg0d, owner q69): the hired grooms, riders and trainers,
 * with each groom's and rider's real pay state and the leaving warning. Real providers and
 * the real API client against MSW handlers shaped like the backend responses.
 *
 * Owner rulings 2026-10-28 ("payday is handled by players. They click 'pay groom, pay
 * rider'.") and 2026-10-29 (q268, Equoria-hc96y): each groom and rider row carries a Pay
 * button with the fee on it; one click pays and the row updates in place. Old contract:
 * the game took pay automatically every Monday and the rows only reported paid/unpaid.
 *
 * Equoria-6ylxn.2 (old contract: a press sent no amount): a press also sends `price`, the
 * amount on its button. A `priceChanged` refusal says so and shows the amount now.
 */

import { describe, expect, it } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay, http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import StaffPage from '../StaffPage';
import { MockAuthProvider } from '@/test/utils';
import { server } from '@/test/msw/server';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const weekEndsAt = '2031-03-09T05:00:00.000Z';

function renderPage() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <MockAuthProvider>
        <MemoryRouter>
          <StaffPage />
        </MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
}

const groom = (id: number, name: string) => ({
  id,
  name,
  starLevel: 'intermediate',
  personality: 'gentle',
  experience: 3,
  sessionRate: 15,
  isActive: true,
});

interface Line {
  weeklyFee: number;
  owed?: number;
  owedDue?: number;
  amountDue?: number;
  paidThisWeek?: boolean;
  canAfford?: boolean;
  feeUnpaid?: boolean;
  lastDayToPay?: string;
}

const payLine = ({
  weeklyFee,
  owed = 0,
  owedDue,
  amountDue,
  paidThisWeek = false,
  canAfford = true,
  feeUnpaid = false,
  lastDayToPay,
}: Line) => ({
  weeklyFee,
  owed,
  owedDue: owedDue ?? (paidThisWeek ? 0 : owed),
  amountDue: amountDue ?? weeklyFee + (paidThisWeek ? 0 : owed),
  paidThisWeek,
  canAfford,
  feeUnpaid,
  lastDayToPay,
});

const groomPay = (groomId: number, line: Line) => ({ groomId, ...payLine(line) });
const riderPay = (riderId: number, line: Line) => ({ riderId, ...payLine(line) });

const rider = {
  id: 5,
  name: 'Mara Quill',
  firstName: 'Mara',
  lastName: 'Quill',
  skillLevel: 'rookie',
  weeklyRate: 200,
};

const trainer = {
  id: 7,
  name: 'Tomas Reed',
  firstName: 'Tomas',
  lastName: 'Reed',
  starLevel: 'novice',
  speciality: 'dressage',
  sessionRate: 150,
};

function serveStaff({
  grooms = [] as unknown[],
  groomLines = [] as unknown[],
  riders = [] as unknown[],
  riderLines = [] as unknown[],
  trainers = [] as unknown[],
} = {}) {
  server.use(
    http.get(`${base}/api/v1/grooms/user/:userId`, () =>
      HttpResponse.json({ success: true, grooms })
    ),
    http.get(`${base}/api/v1/groom-salaries/pay-status`, () =>
      HttpResponse.json({ success: true, data: { weekEndsAt, money: 1000, grooms: groomLines } })
    ),
    http.get(`${base}/api/v1/riders/pay-status`, () =>
      HttpResponse.json({ success: true, data: { weekEndsAt, money: 1000, riders: riderLines } })
    ),
    http.get(`${base}/api/v1/riders/user/:userId`, () => HttpResponse.json(riders)),
    http.get(`${base}/api/v1/trainers/user/:userId`, () => HttpResponse.json(trainers))
  );
}

describe('StaffPage', () => {
  it('says when the groom and rider pay week ends (Q-DESK-1077 A)', async () => {
    serveStaff();
    renderPage();

    expect(
      await screen.findByText(
        'The pay week for grooms and riders ends Saturday night at midnight (Eastern).'
      )
    ).toBeInTheDocument();
  });

  it('shows a paid groom as paid, with the fee still on its disabled Pay Groom button', async () => {
    serveStaff({
      grooms: [groom(1, 'Alice Thornton')],
      groomLines: [groomPay(1, { weeklyFee: 300, paidThisWeek: true })],
    });
    renderPage();

    const row = await screen.findByTestId('staff-groom-1');
    expect(within(row).getByText('Alice Thornton')).toBeInTheDocument();
    expect(within(row).getByText(/Paid this week/)).toBeInTheDocument();
    expect(within(row).getByText(/300 EQ a week/)).toBeInTheDocument();
    expect(within(row).getByTestId('staff-level')).toHaveTextContent('Intermediate');
    const button = within(row).getByTestId('pay-groom-1');
    expect(button).toHaveTextContent('Pay Groom · 300 EQ');
    expect(button).toBeDisabled();
    expect(screen.queryByTestId('staff-leaving-warning')).not.toBeInTheDocument();
  });

  it('one click on Pay Groom pays and the row updates in place, with no receipt', async () => {
    let posted = 0;
    serveStaff({
      grooms: [groom(1, 'Alice Thornton')],
      groomLines: [groomPay(1, { weeklyFee: 300 })],
    });
    server.use(
      http.post(`${base}/api/v1/groom-salaries/grooms/:groomId/pay`, ({ params }) => {
        posted += 1;
        expect(params.groomId).toBe('1');
        return HttpResponse.json({
          success: true,
          data: {
            weekEndsAt,
            money: 700,
            grooms: [groomPay(1, { weeklyFee: 300, paidThisWeek: true })],
            paid: { groomId: 1, amount: 300 },
          },
        });
      })
    );
    renderPage();

    const button = await screen.findByTestId('pay-groom-1');
    expect(button).toHaveTextContent('Pay Groom · 300 EQ');
    expect(button).toBeEnabled();
    await userEvent.click(button);

    const row = screen.getByTestId('staff-groom-1');
    expect(await within(row).findByText(/Paid this week/)).toBeInTheDocument();
    expect(within(row).getByTestId('pay-groom-1')).toBeDisabled();
    expect(posted).toBe(1);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByText(/balance|receipt/i)).not.toBeInTheDocument();
  });

  it('short of coins: the button stays disabled with the fee shown', async () => {
    serveStaff({
      grooms: [groom(1, 'Alice Thornton')],
      groomLines: [groomPay(1, { weeklyFee: 300, canAfford: false })],
    });
    renderPage();

    const row = await screen.findByTestId('staff-groom-1');
    const button = within(row).getByTestId('pay-groom-1');
    expect(button).toHaveTextContent('Pay Groom · 300 EQ');
    expect(button).toBeDisabled();
    expect(within(row).getByText('Not enough EQ')).toBeInTheDocument();
  });

  it('a refused press names the reason in words, never the code', async () => {
    serveStaff({
      grooms: [groom(1, 'Alice Thornton')],
      groomLines: [groomPay(1, { weeklyFee: 300 })],
    });
    server.use(
      http.post(`${base}/api/v1/groom-salaries/grooms/:groomId/pay`, () =>
        HttpResponse.json(
          { success: false, code: 'insufficientFunds', message: 'x' },
          { status: 400 }
        )
      )
    );
    renderPage();

    await userEvent.click(await screen.findByTestId('pay-groom-1'));

    const row = screen.getByTestId('staff-groom-1');
    expect(
      await within(row).findByText("Your balance doesn't cover this pay.")
    ).toBeInTheDocument();
    expect(screen.queryByText(/insufficientFunds/)).not.toBeInTheDocument();
  });

  // Old contract (2026-10-27, q133): the warnings named an automatic Monday-morning payday.
  // Owner ruling 2026-10-29 (q268): the week ends Sunday midnight; a groom left unpaid then
  // cannot work until paid, and leaves if this week ends unpaid too.
  it('warns about an unpaid groom: not working until paid, and leaves if this week ends unpaid', async () => {
    serveStaff({
      grooms: [groom(1, 'Alice Thornton'), groom(2, 'Ben Marsh')],
      groomLines: [
        groomPay(1, { weeklyFee: 300, paidThisWeek: true }),
        groomPay(2, { weeklyFee: 100, owed: 100, feeUnpaid: true }),
      ],
    });
    renderPage();

    const warning = await screen.findByTestId('staff-leaving-warning');
    expect(warning).toHaveTextContent('Ben Marsh');
    expect(warning).not.toHaveTextContent('Alice Thornton');
    expect(warning).toHaveTextContent(/cannot work until paid/i);
    expect(warning).toHaveTextContent(/this week ends unpaid too/i);
    expect(warning).not.toHaveTextContent(/Monday|payday/i);

    const unpaidRow = screen.getByTestId('staff-groom-2');
    expect(within(unpaidRow).getByText(/Not paid/)).toBeInTheDocument();
    expect(within(unpaidRow).getByTestId('pay-groom-2')).toHaveTextContent('Pay Groom · 200 EQ');
    expect(within(unpaidRow).getByText(/Includes 100 EQ owed/)).toBeInTheDocument();
    expect(within(unpaidRow).getByText(/leaves if this week ends unpaid/)).toBeInTheDocument();
  });

  // Equoria-c7zy5, owner rulings Q-DESK-1017 B and Q-DESK-1075 A: with this week paid and an
  // older week owed, the groom cannot work but does not leave this Sunday.
  it('only an older week left to pay: no leaving warning, and the row says why it cannot work', async () => {
    serveStaff({
      grooms: [groom(1, 'Alice Thornton'), groom(2, 'Ben Marsh')],
      groomLines: [
        groomPay(1, { weeklyFee: 300, owed: 300, owedDue: 300, amountDue: 300, feeUnpaid: true }),
        groomPay(2, { weeklyFee: 100, owed: 100, feeUnpaid: true }),
      ],
    });
    renderPage();

    const row = await screen.findByTestId('staff-groom-1');
    expect(
      await within(row).findByText('Alice Thornton cannot work until the older pay is paid.')
    ).toBeInTheDocument();
    expect(within(row).queryByText(/leaves if/)).not.toBeInTheDocument();
    expect(within(row).getByTestId('pay-groom-1')).toHaveTextContent('Pay Groom · 300 EQ');
    expect(within(row).getByTestId('pay-groom-1')).toBeEnabled();
    const warning = screen.getByTestId('staff-leaving-warning');
    expect(warning).toHaveTextContent('Ben Marsh');
    expect(warning).not.toHaveTextContent('Alice Thornton');
  });

  it('older weeks the button does not take are named, with what they mean', async () => {
    serveStaff({
      grooms: [groom(1, 'Alice Thornton')],
      groomLines: [
        groomPay(1, { weeklyFee: 100, owed: 200, owedDue: 0, amountDue: 100, feeUnpaid: true }),
      ],
    });
    renderPage();

    const row = await screen.findByTestId('staff-groom-1');
    expect(
      await within(row).findByText(
        '200 EQ for older weeks is still owed. Alice Thornton cannot work until it is paid.'
      )
    ).toBeInTheDocument();
    expect(within(row).getByText(/leaves if this week ends unpaid/)).toBeInTheDocument();
  });

  // Old contract (Equoria-rdg0d): riders had no weekly pay. Owner ruling 2026-10-27 (q111):
  // riders are paid weekly like grooms; 2026-10-28/29: by the player's Pay Rider button.
  // Trainers are still paid per training session.
  it('lists riders with Pay Rider and trainers with their per-session charge and no pay claim', async () => {
    serveStaff({
      riders: [rider],
      riderLines: [riderPay(5, { weeklyFee: 200 })],
      trainers: [trainer],
    });
    renderPage();

    const riderRow = await screen.findByTestId('staff-rider-5');
    expect(within(riderRow).getByText('Mara Quill')).toBeInTheDocument();
    expect(within(riderRow).getByText(/200 EQ a week/)).toBeInTheDocument();
    expect(within(riderRow).getByTestId('pay-rider-5')).toHaveTextContent('Pay Rider · 200 EQ');
    expect(within(riderRow).getByTestId('pay-rider-5')).toBeEnabled();
    expect(screen.queryByTestId('staff-leaving-warning')).not.toBeInTheDocument();

    const trainerRow = await screen.findByTestId('staff-trainer-7');
    expect(within(trainerRow).getByText(/150 EQ a session/)).toBeInTheDocument();
    expect(within(trainerRow).queryByText(/paid/i)).not.toBeInTheDocument();
    expect(within(trainerRow).queryByRole('button', { name: /pay/i })).not.toBeInTheDocument();
    // A novice trainer's speciality stays unknown (owner q100).
    expect(within(trainerRow).queryByText(/dressage/i)).not.toBeInTheDocument();
  });

  it('one click on Pay Rider pays the rider and the row updates in place', async () => {
    serveStaff({ riders: [rider], riderLines: [riderPay(5, { weeklyFee: 200 })] });
    server.use(
      http.post(`${base}/api/v1/riders/:riderId/pay`, () =>
        HttpResponse.json({
          success: true,
          data: {
            weekEndsAt,
            money: 800,
            riders: [riderPay(5, { weeklyFee: 200, paidThisWeek: true })],
            paid: { riderId: 5, amount: 200 },
          },
        })
      )
    );
    renderPage();

    await userEvent.click(await screen.findByTestId('pay-rider-5'));

    const row = screen.getByTestId('staff-rider-5');
    expect(await within(row).findByText(/Paid this week/)).toBeInTheDocument();
    expect(within(row).getByTestId('pay-rider-5')).toBeDisabled();
  });

  // Owner ruling Q-DESK-1156 A (Equoria-y4oni): told late, they have all of the next week to pay.
  it('told late: names the later Saturday, never the end of this week', async () => {
    const joss = { id: 6, name: 'Joss Hale', firstName: 'Joss', lastName: 'Hale' };
    const late = { weeklyFee: 100, owed: 100, feeUnpaid: true, lastDayToPay: '2031-03-15' };
    serveStaff({
      grooms: [groom(1, 'Alice Thornton'), groom(2, 'Ben Marsh')],
      groomLines: [groomPay(1, { ...late, lastDayToPay: '2031-03-08' }), groomPay(2, late)],
      riders: [{ ...rider, ...joss, feeUnpaidSince: '2031-02-23T05:00:00.000Z' }],
      riderLines: [riderPay(6, late)],
    });
    renderPage();

    const later = 'leaves your stable if still unpaid after Saturday, March 15.';
    const warning = await screen.findByTestId('staff-leaving-warning');
    await waitFor(() =>
      expect(warning).toHaveTextContent(`Joss Hale cannot ride until paid, and ${later}`)
    );
    expect(warning).toHaveTextContent(`Ben Marsh cannot work until paid, and ${later}`);
    expect(warning).toHaveTextContent('Alice Thornton was not paid last week');
    expect(warning).toHaveTextContent(
      'This groom leaves your stable if this week ends unpaid too.'
    );
    for (const row of ['staff-groom-2', 'staff-rider-6']) {
      expect(screen.getByTestId(row)).toHaveTextContent(
        /(Ben Marsh|Joss) leaves if still unpaid after Saturday, March 15\./
      );
    }
    expect(screen.getByTestId('staff-groom-1')).toHaveTextContent(
      'Alice Thornton leaves if this week ends unpaid as well.'
    );
  });

  it('a last day that has passed: names it, never the end of this week', async () => {
    const unpaid = { weeklyFee: 100, owed: 100, feeUnpaid: true };
    serveStaff({
      grooms: [groom(1, 'Alice Thornton')],
      groomLines: [groomPay(1, { ...unpaid, lastDayToPay: '2031-03-01' })],
    });
    renderPage();

    const warning = await screen.findByTestId('staff-leaving-warning');
    expect(warning).toHaveTextContent(
      'Alice Thornton cannot work until paid, and leaves your stable if still unpaid after Saturday, March 1.'
    );
    expect(warning).not.toHaveTextContent('this week ends unpaid');
    expect(screen.getByTestId('staff-groom-1')).toHaveTextContent(
      'Alice Thornton leaves if still unpaid after Saturday, March 1.'
    );
  });

  it.each([
    ['loads', () => delay('infinite'), 'Checking pay…'],
    ['fails', () => HttpResponse.json({ success: false }, { status: 500 }), null],
  ])(
    'while the rider pay read %s: no week is named for an unpaid rider',
    async (_how, answer, side) => {
      serveStaff({
        grooms: [groom(1, 'Alice Thornton')],
        groomLines: [groomPay(1, { weeklyFee: 100, owed: 100, feeUnpaid: true })],
        riders: [{ ...rider, feeUnpaidSince: '2031-02-23T05:00:00.000Z' }],
      });
      server.use(http.get(`${base}/api/v1/riders/pay-status`, answer));
      renderPage();

      const row = await screen.findByTestId('staff-rider-5');
      expect(await within(row).findByText(side ?? 'Pay status unavailable')).toBeInTheDocument();
      expect(row).not.toHaveTextContent('leaves if');
      const warning = await screen.findByTestId('staff-leaving-warning');
      expect(warning).toHaveTextContent('Alice Thornton');
      expect(warning).not.toHaveTextContent('Mara Quill');
    }
  );

  it('this week paid and older weeks owed: the groom row names the last day for the older pay', async () => {
    serveStaff({
      grooms: [groom(1, 'Alice Thornton')],
      groomLines: [
        groomPay(1, {
          weeklyFee: 300,
          owed: 300,
          owedDue: 300,
          amountDue: 300,
          feeUnpaid: true,
          lastDayToPay: '2031-03-15',
        }),
      ],
    });
    renderPage();

    const row = await screen.findByTestId('staff-groom-1');
    expect(
      await within(row).findByText('Alice Thornton cannot work until the older pay is paid.')
    ).toBeInTheDocument();
    expect(
      within(row).getByText('Alice Thornton leaves if still unpaid after Saturday, March 15.')
    ).toBeInTheDocument();
  });

  it('warns about an unpaid rider: not riding until paid, and leaves if this week ends unpaid', async () => {
    serveStaff({
      riders: [
        rider,
        {
          ...rider,
          id: 6,
          name: 'Joss Hale',
          firstName: 'Joss',
          lastName: 'Hale',
          feeUnpaidSince: '2031-03-02T05:00:00.000Z',
        },
      ],
      riderLines: [
        riderPay(5, { weeklyFee: 200, paidThisWeek: true }),
        riderPay(6, { weeklyFee: 200, owed: 200, feeUnpaid: true }),
      ],
    });
    renderPage();

    const warning = await screen.findByTestId('staff-leaving-warning');
    expect(warning).toHaveTextContent('Joss Hale');
    expect(warning).not.toHaveTextContent('Mara Quill');
    expect(warning).toHaveTextContent(/cannot ride until paid/i);
    expect(warning).toHaveTextContent(/this week ends unpaid too/i);
    expect(warning).not.toHaveTextContent(/Monday|payday/i);

    const unpaidRow = screen.getByTestId('staff-rider-6');
    expect(within(unpaidRow).getByText(/Not paid/)).toBeInTheDocument();
    expect(within(unpaidRow).getByTestId('pay-rider-6')).toHaveTextContent('Pay Rider · 400 EQ');
    expect(within(unpaidRow).getByText(/Joss leaves if this week ends unpaid/)).toBeInTheDocument();
    expect(
      within(screen.getByTestId('staff-rider-5')).getByText(/Paid this week/)
    ).toBeInTheDocument();
  });

  // Equoria-83utn: with this week paid and two weeks still owed, the total is the debt
  // alone, so the page must not take the weekly fee off it again.
  it('this week paid and two weeks owed: the owed line and the button agree', async () => {
    serveStaff({
      riders: [rider],
      riderLines: [riderPay(5, { weeklyFee: 200, owed: 400, owedDue: 400, amountDue: 400 })],
    });
    renderPage();

    const row = await screen.findByTestId('staff-rider-5');
    expect(within(row).getByTestId('pay-rider-5')).toHaveTextContent('Pay Rider · 400 EQ');
    expect(within(row).getByText('Includes 400 EQ owed from earlier weeks')).toBeInTheDocument();
  });

  it('shows no owed line when the server says none of the total is debt', async () => {
    serveStaff({
      grooms: [groom(1, 'Alice Thornton')],
      groomLines: [groomPay(1, { weeklyFee: 300, owed: 300, owedDue: 0, amountDue: 300 })],
    });
    renderPage();

    const row = await screen.findByTestId('staff-groom-1');
    expect(within(row).queryByText(/owed from earlier weeks/)).not.toBeInTheDocument();
  });

  it('says so when there is no staff at all', async () => {
    serveStaff();
    renderPage();
    expect(await screen.findByText('No grooms yet')).toBeInTheDocument();
    expect(screen.getByText('No riders yet')).toBeInTheDocument();
    expect(screen.getByText('No trainers yet')).toBeInTheDocument();
  });

  it('shows an error with Try Again for a failed roster without blanking the others', async () => {
    serveStaff({ trainers: [trainer] });
    server.use(
      http.get(`${base}/api/v1/riders/user/:userId`, () =>
        HttpResponse.json({ success: false, message: 'boom' }, { status: 500 })
      )
    );
    renderPage();

    expect(await screen.findByTestId('staff-trainer-7')).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: /try again/i })).toBeInTheDocument();
    expect(screen.queryByText(/boom/)).not.toBeInTheDocument();
  });

  // Equoria-q4pb8: a skill level the label map has not been taught reads as an authored
  // word, never as the stored value with its first letter raised.
  it('never shows a stored skill level raw', async () => {
    serveStaff({ riders: [{ ...rider, skillLevel: 'seasonedPro' }] });
    renderPage();

    const riderRow = await screen.findByTestId('staff-rider-5');
    expect(within(riderRow).getByText('Unrated')).toBeInTheDocument();
    expect(within(riderRow).queryByText(/seasonedPro/i)).not.toBeInTheDocument();
  });
});

describe('StaffPage when the amount moved since the page loaded (Equoria-6ylxn.2)', () => {
  const words = 'The price changed. The button shows the new price.';

  const staff = {
    groom: {
      row: 'staff-groom-1',
      button: 'pay-groom-1',
      label: 'Pay Groom',
      statusUrl: `${base}/api/v1/groom-salaries/pay-status`,
      payUrl: `${base}/api/v1/groom-salaries/grooms/1/pay`,
      data: (money: number, line: Line) => ({ weekEndsAt, money, grooms: [groomPay(1, line)] }),
      serve: (line: Line) =>
        serveStaff({ grooms: [groom(1, 'Alice Thornton')], groomLines: [groomPay(1, line)] }),
    },
    rider: {
      row: 'staff-rider-5',
      button: 'pay-rider-5',
      label: 'Pay Rider',
      statusUrl: `${base}/api/v1/riders/pay-status`,
      payUrl: `${base}/api/v1/riders/5/pay`,
      data: (money: number, line: Line) => ({ weekEndsAt, money, riders: [riderPay(5, line)] }),
      serve: (line: Line) => serveStaff({ riders: [rider], riderLines: [riderPay(5, line)] }),
    },
  };
  type Kind = keyof typeof staff;
  const kinds: Kind[] = ['groom', 'rider'];

  const before: Line = { weeklyFee: 100, owed: 100, feeUnpaid: true }; // the button shows 200
  const now: Line = { weeklyFee: 200, owed: 100, feeUnpaid: true }; // it gained a star: 300

  /** Refuses any amount but 300, as the server does; records what each press sent. */
  function refuseUnlessShown(kind: Kind) {
    const sent: unknown[] = [];
    server.use(
      http.post(staff[kind].payUrl, async ({ request }) => {
        const body = (await request.json()) as { price?: unknown };
        sent.push(body);
        return body.price === 300
          ? HttpResponse.json({
              success: true,
              data: staff[kind].data(700, { weeklyFee: 200, paidThisWeek: true }),
            })
          : HttpResponse.json(
              {
                success: false,
                message: 'server words',
                data: { code: 'priceChanged', currentPrice: 300 },
              },
              { status: 409 }
            );
      })
    );
    return sent;
  }

  /** The pay re-read after the refusal answers `how`; the page's first read is the old state. */
  function secondPayRead(kind: Kind, how: () => Promise<Response> | Response) {
    const reads = { count: 0 };
    server.use(
      http.get(staff[kind].statusUrl, () => {
        reads.count += 1;
        return reads.count === 1
          ? HttpResponse.json({ success: true, data: staff[kind].data(1000, before) })
          : how();
      })
    );
    return reads;
  }

  async function pressOld(kind: Kind) {
    renderPage();
    const button = await screen.findByTestId(staff[kind].button);
    expect(button).toHaveTextContent(`${staff[kind].label} · 200 EQ`);
    await userEvent.click(button);
    return screen.getByTestId(staff[kind].row);
  }

  /** The new amount, with no words left that explain the old one. */
  function expectOnlyTheNewAmount(kind: Kind, row: HTMLElement) {
    const button = within(row).getByTestId(staff[kind].button);
    expect(button).toHaveTextContent(`${staff[kind].label} · 300 EQ`);
    expect(button).toBeEnabled();
    expect(within(row).queryByText(/EQ a week/)).not.toBeInTheDocument();
    expect(within(row).queryByText(/owed from earlier weeks/)).not.toBeInTheDocument();
  }

  it.each(kinds)(
    '%s: says the price changed, shows it, and the next press sends it',
    async (kind) => {
      staff[kind].serve(before);
      const reads = secondPayRead(kind, () =>
        HttpResponse.json({ success: true, data: staff[kind].data(1000, now) })
      );
      const sent = refuseUnlessShown(kind);
      const row = await pressOld(kind);

      expect(await within(row).findByText(words)).toBeInTheDocument();
      expect(await within(row).findByText('200 EQ a week')).toBeInTheDocument();
      expect(within(row).getByText('Includes 100 EQ owed from earlier weeks')).toBeInTheDocument();
      expect(reads.count).toBe(2);
      const button = within(row).getByTestId(staff[kind].button);
      expect(button).toHaveTextContent(`${staff[kind].label} · 300 EQ`);

      await userEvent.click(button);
      expect(await within(row).findByText(/Paid this week/)).toBeInTheDocument();
      expect(within(row).queryByText(words)).not.toBeInTheDocument();
      expect(sent).toEqual([{ price: 200 }, { price: 300 }]);
    }
  );

  it.each(kinds)(
    '%s: a re-read that never answers leaves the new amount alone on a button that works',
    async (kind) => {
      staff[kind].serve(before);
      const reads = secondPayRead(kind, async () => {
        await delay('infinite');
        return HttpResponse.json({ success: true, data: staff[kind].data(1000, now) });
      });
      const sent = refuseUnlessShown(kind);
      const row = await pressOld(kind);

      expect(await within(row).findByText(words)).toBeInTheDocument();
      await waitFor(() => expect(reads.count).toBe(2));
      expectOnlyTheNewAmount(kind, row);

      await userEvent.click(within(row).getByTestId(staff[kind].button));
      expect(await within(row).findByText(/Paid this week/)).toBeInTheDocument();
      expect(sent).toEqual([{ price: 200 }, { price: 300 }]);
    }
  );

  it.each(kinds)('%s: a re-read that fails keeps the row and the new amount', async (kind) => {
    staff[kind].serve(before);
    secondPayRead(kind, () =>
      HttpResponse.json({ success: false, message: 'down' }, { status: 500 })
    );
    refuseUnlessShown(kind);
    await pressOld(kind);

    expect(await screen.findByText('Pay status unavailable')).toBeInTheDocument();
    const row = screen.getByTestId(staff[kind].row);
    expect(within(row).getByText(words)).toBeInTheDocument();
    expectOnlyTheNewAmount(kind, row);
  });

  it.each(kinds)(
    '%s: a re-read asked before the pay, answering after it, does not put the old state back',
    async (kind) => {
      staff[kind].serve(before);
      let answerLate = () => {};
      const held = new Promise<void>((resolve) => {
        answerLate = resolve;
      });
      const paid = {
        success: true,
        data: staff[kind].data(700, { weeklyFee: 200, paidThisWeek: true }),
      };
      const reads = secondPayRead(kind, async () => {
        if (reads.count > 2) return HttpResponse.json(paid);
        await held;
        return HttpResponse.json({ success: true, data: staff[kind].data(1000, now) });
      });
      refuseUnlessShown(kind);
      const row = await pressOld(kind);
      await within(row).findByText(words);
      await waitFor(() => expect(reads.count).toBe(2));

      await userEvent.click(within(row).getByTestId(staff[kind].button));
      expect(await within(row).findByText(/Paid this week/)).toBeInTheDocument();
      answerLate();
      await new Promise((resolve) => setTimeout(resolve, 60));

      expect(within(row).getByText(/Paid this week/)).toBeInTheDocument();
      expect(within(row).getByTestId(staff[kind].button)).toBeDisabled();
    }
  );

  it.each(kinds)('%s: the stars are read again, and a failed read keeps the row', async (kind) => {
    staff[kind].serve(before);
    const listUrl = `${base}/api/v1/${kind}s/user/:userId`;
    let lists = 0;
    server.use(
      http.get(listUrl, () => {
        lists += 1;
        if (lists > 1) return HttpResponse.json({ success: false }, { status: 500 });
        return HttpResponse.json(
          kind === 'groom' ? { success: true, grooms: [groom(1, 'Alice Thornton')] } : [rider]
        );
      })
    );
    refuseUnlessShown(kind);
    const row = await pressOld(kind);

    expect(await within(row).findByText(words)).toBeInTheDocument();
    await waitFor(() => expect(lists).toBe(2));
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(screen.getByTestId(staff[kind].button)).toBeInTheDocument();
  });

  it('already paid elsewhere still says so, not that the price changed', async () => {
    staff.groom.serve(before);
    server.use(
      http.post(staff.groom.payUrl, () =>
        HttpResponse.json({ success: false, code: 'alreadyPaid', message: 'x' }, { status: 409 })
      )
    );
    const row = await pressOld('groom');
    expect(await within(row).findByText('Already paid for this week.')).toBeInTheDocument();
    expect(within(row).queryByText(words)).not.toBeInTheDocument();
  });

  // Equoria-6ylxn.3: the amount a refusal named may happen to equal the older weeks. That is
  // not "only older pay is left", so a groom about to leave stays in the warning.
  it('a groom about to leave stays in the warning while the pay is read again', async () => {
    staff.groom.serve(before);
    const reads = secondPayRead('groom', async () => {
      await delay('infinite');
      return HttpResponse.json({ success: true, data: staff.groom.data(1000, now) });
    });
    server.use(
      http.post(staff.groom.payUrl, () =>
        HttpResponse.json(
          { success: false, message: 'x', data: { code: 'priceChanged', currentPrice: 100 } },
          { status: 409 }
        )
      )
    );
    renderPage();
    expect(await screen.findByTestId('staff-leaving-warning')).toHaveTextContent('Alice Thornton');
    await userEvent.click(screen.getByTestId('pay-groom-1'));

    expect(await screen.findByText(words)).toBeInTheDocument();
    await waitFor(() => expect(reads.count).toBe(2));
    expect(screen.getByTestId('pay-groom-1')).toHaveTextContent('Pay Groom · 100 EQ');
    expect(screen.getByTestId('staff-leaving-warning')).toHaveTextContent('Alice Thornton');
  });
});
