/**
 * StaffPage: one press, one payment (Equoria-4ixyu.9).
 *
 * Two presses that arrive before React redraws pay one groom or rider once. A different
 * groom or rider can still be paid meanwhile, and each one being paid keeps showing it,
 * also on a page opened again.
 *
 * Real page, real hooks, real apiClient; the HTTP boundary is stubbed by MSW, which
 * answers a repeat the way the server does: this week is already paid.
 */

import { beforeEach, describe, expect, it } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { delay, http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { MockAuthProvider } from '@/test/utils';
import { server } from '@/test/msw/server';
import { openBeforeListening } from '@/test/openBeforeListening';
import StaffPage from '../StaffPage';
import {
  base,
  weekEndsAt,
  groom,
  groomPay,
  rider,
  riderPay,
  serveStaff,
} from './staffPage.testHelpers';

const newClient = () =>
  new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });

const tree = (qc: QueryClient) => (
  <QueryClientProvider client={qc}>
    <MockAuthProvider>
      <MemoryRouter>
        <StaffPage />
      </MemoryRouter>
    </MockAuthProvider>
  </QueryClientProvider>
);

/** Presses every button named, all before React can redraw. */
const pressAtOnce = (...buttons: HTMLElement[]) =>
  act(() => {
    buttons.forEach((button) => fireEvent.click(button));
  });

/** Lets a request that should not have been made reach the server. */
const settle = () => act(() => delay(50));

const refusal = (status: number, code: string) => () =>
  HttpResponse.json({ success: false, message: 'no', code, data: { code } }, { status });
const unreachable = () => HttpResponse.error();

const staff = {
  groom: {
    first: 1,
    second: 2,
    path: `${base}/api/v1/groom-salaries/grooms/:id/pay`,
    status: `${base}/api/v1/groom-salaries/pay-status`,
    list: 'grooms',
    line: groomPay,
  },
  rider: {
    first: 5,
    second: 6,
    path: `${base}/api/v1/riders/:id/pay`,
    status: `${base}/api/v1/riders/pay-status`,
    list: 'riders',
    line: riderPay,
  },
} as const;

describe.each(['groom', 'rider'] as const)('StaffPage: one press pays one %s once', (kind) => {
  const { first, second, path, status, list, line } = staff[kind];
  const paid = new Set<number>();
  const sent: { id: number; price: number }[] = [];
  let answer: () => void = () => {};

  const payState = () => ({
    success: true,
    data: {
      weekEndsAt,
      money: 1000 - paid.size * 300,
      [list]: [first, second].map((id) => line(id, { weeklyFee: 300, paidThisWeek: paid.has(id) })),
    },
  });

  /** Holds the first press of each until `answer`; `ending` replaces a payment that works. */
  const holdFirst = (ending?: () => Response) => {
    const answered = new Promise<void>((resolve) => {
      answer = resolve;
    });
    server.use(
      http.post(path, async ({ params, request }) => {
        const id = Number(params.id);
        const { price } = (await request.json()) as { price: number };
        const repeat = sent.some((press) => press.id === id);
        sent.push({ id, price });
        if (repeat && !ending) return refusal(409, 'alreadyPaid')();
        if (!repeat) await answered;
        if (!repeat && ending) return ending();
        paid.add(id);
        return HttpResponse.json(payState());
      })
    );
  };

  const buttonOf = (id: number) => screen.findByTestId(`pay-${kind}-${id}`);
  const row = (id: number) => within(screen.getByTestId(`staff-${kind}-${id}`));
  const finished = (qc: QueryClient) => waitFor(() => expect(qc.isMutating()).toBe(0));

  beforeEach(() => {
    paid.clear();
    sent.length = 0;
    serveStaff({
      grooms: [groom(1, 'Alice Thornton'), groom(2, 'Ben Ash')],
      riders: [rider, { ...rider, id: 6, name: 'Nora Vale', firstName: 'Nora', lastName: 'Vale' }],
    });
    server.use(http.get(status, () => HttpResponse.json(payState())));
  });

  it('two presses in one tick send one payment, with no refusal shown', async () => {
    holdFirst();
    const qc = newClient();
    render(tree(qc));
    const button = await buttonOf(first);
    pressAtOnce(button, button);
    await settle();
    answer();
    await finished(qc);

    expect(sent).toEqual([{ id: first, price: 300 }]);
    expect(await row(first).findByText(/Paid this week/)).toBeInTheDocument();
    expect(row(first).queryByRole('alert')).not.toBeInTheDocument();
  });

  it('two different ones in one tick are both paid, and both look busy meanwhile', async () => {
    holdFirst();
    const qc = newClient();
    render(tree(qc));
    const one = await buttonOf(first);
    const other = await buttonOf(second);
    pressAtOnce(one, other);

    await waitFor(() => expect(other).toHaveAttribute('aria-busy', 'true'));
    expect(one).toHaveAttribute('aria-busy', 'true');
    pressAtOnce(one, other);
    await settle();
    expect(sent.map((press) => press.id).sort()).toEqual([first, second]);

    answer();
    await finished(qc);
    expect(await row(first).findByText(/Paid this week/)).toBeInTheDocument();
    expect(await row(second).findByText(/Paid this week/)).toBeInTheDocument();
  });

  it('a page left and opened again shows only that one busy, and then paid', async () => {
    holdFirst();
    const qc = newClient();
    const page = render(tree(qc));
    pressAtOnce(await buttonOf(first));
    await waitFor(() => expect(sent).toHaveLength(1));
    page.unmount();

    render(tree(qc));
    const button = await buttonOf(first);
    expect(button).toHaveAttribute('aria-busy', 'true');
    expect(await buttonOf(second)).not.toHaveAttribute('aria-busy');
    pressAtOnce(button);
    await settle();
    expect(sent).toHaveLength(1);

    answer();
    await finished(qc);
    expect(await row(first).findByText(/Paid this week/)).toBeInTheDocument();
    expect(await buttonOf(first)).not.toHaveAttribute('aria-busy');
  });

  it('a payment refused before the returned page listens leaves no button waiting', async () => {
    holdFirst(unreachable);
    const qc = newClient();
    const page = render(tree(qc));
    pressAtOnce(await buttonOf(first));
    await waitFor(() => expect(sent).toHaveLength(1));
    page.unmount();

    let waiting!: HTMLElement;
    await openBeforeListening(tree(qc), async () => {
      waiting = await buttonOf(first);
      expect(waiting).toHaveAttribute('aria-busy', 'true');
      answer();
      await finished(qc);
    });
    // Asked at once: any later redraw counts again and would hide the fault.
    expect(waiting).not.toHaveAttribute('aria-busy');
    // The words of a refusal stay with the page it was pressed on.
    expect(row(first).queryByRole('alert')).not.toBeInTheDocument();
  });

  it.each([
    ['a refusal', refusal(400, 'insufficientFunds')],
    ['a network failure', unreachable],
  ])('the same one can be paid again after %s', async (_ending, ending) => {
    holdFirst(ending);
    const qc = newClient();
    render(tree(qc));
    pressAtOnce(await buttonOf(first));
    answer();
    await finished(qc);
    expect(await row(first).findByRole('alert')).toBeInTheDocument();

    const button = await buttonOf(first);
    await waitFor(() => expect(button).not.toHaveAttribute('aria-busy'));
    pressAtOnce(button);
    await waitFor(() => expect(sent).toHaveLength(2));
    expect(await row(first).findByText(/Paid this week/)).toBeInTheDocument();
  });

  it.each([
    ['is paid', undefined, /Paid this week/],
    ['is refused too', 'alreadyPaid', /Already paid for this week\./],
  ])(
    'a refusal answered after a second press stays on its own row, while the second %s',
    async (_outcome, secondRefusal, secondResult) => {
      const answered = new Promise<void>((resolve) => {
        answer = resolve;
      });
      server.use(
        http.post(path, async ({ params, request }) => {
          const id = Number(params.id);
          const { price } = (await request.json()) as { price: number };
          sent.push({ id, price });
          if (id === first) {
            await answered;
            return refusal(400, 'insufficientFunds')();
          }
          if (secondRefusal) return refusal(409, secondRefusal)();
          paid.add(id);
          return HttpResponse.json(payState());
        })
      );
      const qc = newClient();
      render(tree(qc));
      pressAtOnce(await buttonOf(first));
      pressAtOnce(await buttonOf(second));
      expect(await row(second).findByText(secondResult)).toBeInTheDocument();
      answer();
      await finished(qc);

      expect(
        await row(first).findByText("Your balance doesn't cover this pay.")
      ).toBeInTheDocument();
      expect(row(second).getByText(secondResult)).toBeInTheDocument();
      expect(row(second).queryByText("Your balance doesn't cover this pay.")).toBeNull();
      expect(sent).toEqual([
        { id: first, price: 300 },
        { id: second, price: 300 },
      ]);
    }
  );
});
