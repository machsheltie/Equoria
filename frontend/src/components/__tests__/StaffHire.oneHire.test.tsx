/**
 * GroomList and RiderList — two presses that arrive before React redraws send one hire
 * (Equoria-4ixyu.2). A groom offer and a groom back for hire block each other. The guard is
 * released when the hire settles, however it ends, and a page left and opened again still
 * shows it running.
 *
 * Real components, real hooks, real apiClient; the HTTP boundary is stubbed by MSW.
 */

import React from 'react';
import { describe, it, expect } from 'vitest';
import { act, fireEvent, render, screen, waitFor, configure } from '@testing-library/react';
import { delay, http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { server } from '@/test/msw/server';
import { openBeforeListening } from '@/test/openBeforeListening';
import { MockAuthProvider } from '@/test/utils';
import GroomList from '../groom/GroomList';
import RiderList from '../rider/RiderList';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const marketplaceUrl = `${base}/api/v1/groom-marketplace`;
const offerHireUrl = `${base}/api/v1/groom-marketplace/hire`;
const groomPoolUrl = `${base}/api/v1/groom-marketplace/free-agents`;
const poolGroomHireUrl = `${base}/api/v1/groom-marketplace/free-agents/hire`;
const riderPoolUrl = `${base}/api/v1/riders/free-agents`;
const riderHireUrl = `${base}/api/v1/riders/free-agents/hire`;

const offer = (marketplaceId: string, firstName: string) => ({
  marketplaceId,
  firstName,
  lastName: 'Fisher',
  starLevel: 'rookie',
  weeklyFee: 100,
  personality: 'gentle',
  experience: 1,
  sessionRate: 15,
  bio: 'Steady hands.',
  availability: true,
});

const staff = (id: number, name: string) => ({
  id,
  firstName: name,
  lastName: 'Vale',
  name,
  personality: 'methodical',
  personalityLabel: 'Methodical',
  starLevel: 'rookie',
  weeklyFee: 100,
  weeklyRate: 100,
  experience: 1,
  sessionRate: 15,
  bio: null,
});

const hired = () =>
  HttpResponse.json(
    { success: true, data: { groom: { id: 900 }, cost: 100, remainingMoney: 4900 } },
    { status: 201 }
  );
const refused = () =>
  HttpResponse.json({ success: false, message: 'RAW-SERVER-TEXT' }, { status: 500 });

/** The first hire of any kind gets `first`, held until `answer`; later ones succeed at once. */
function holdFirst(first: () => Response) {
  let posts = 0;
  let answer: () => void = () => {};
  const answered = new Promise<void>((resolve) => {
    answer = resolve;
  });
  const hire = async () => {
    posts += 1;
    if (posts > 1) return hired();
    await answered;
    return first();
  };
  server.use(
    http.get(marketplaceUrl, () =>
      HttpResponse.json({
        success: true,
        data: {
          grooms: [offer('mktAda', 'Ada'), offer('mktBea', 'Bea')],
          lastRefresh: '2026-10-29T00:00:00Z',
          nextFreeRefresh: '2026-10-30T00:00:00Z',
          refreshCost: 0,
          canRefreshFree: true,
          refreshCount: 0,
        },
      })
    ),
    http.get(groomPoolUrl, () =>
      HttpResponse.json({
        success: true,
        data: { grooms: [staff(76, 'Abel'), staff(77, 'Maeve')], total: 2 },
      })
    ),
    http.get(riderPoolUrl, () =>
      HttpResponse.json({
        success: true,
        data: { riders: [staff(41, 'Cora'), staff(42, 'Dell')], total: 2 },
      })
    ),
    http.post(offerHireUrl, hire),
    http.post(poolGroomHireUrl, hire),
    http.post(riderHireUrl, hire)
  );
  return { posts: () => posts, answer: () => answer() };
}

function newClient() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
}

function open(qc: QueryClient, list: React.ReactElement) {
  return render(tree(qc, list));
}

function tree(qc: QueryClient, list: React.ReactElement) {
  return (
    <QueryClientProvider client={qc}>
      <MockAuthProvider userOverrides={{ money: 50000 }}>{list}</MockAuthProvider>
    </QueryClientProvider>
  );
}

/** Presses every button named, all before React can redraw. */
const pressAtOnce = (...buttons: HTMLElement[]) =>
  act(() => {
    buttons.forEach((button) => fireEvent.click(button));
  });

/** Lets a request that should not have been made reach the server. */
const settle = () => act(() => delay(50));

const offerButton = (name: string) => screen.findByRole('button', { name: `Hire ${name} Fisher` });
const poolButton = (kind: 'groom' | 'rider', id: number) =>
  screen.findByTestId(`returning-${kind}-${id}-hire`);

interface Case {
  kind: string;
  list: () => React.ReactElement;
  pressed: () => Promise<HTMLElement>;
  other: () => Promise<HTMLElement>;
  /** What the status line says when the first press's person has joined. */
  news: string;
}

const cases: Case[] = [
  {
    kind: 'new groom, then another new groom',
    news: 'Ada Fisher has joined your grooms.',
    list: () => <GroomList />,
    pressed: () => offerButton('Ada'),
    other: () => offerButton('Bea'),
  },
  {
    kind: 'new groom, then a groom back for hire',
    news: 'Ada Fisher has joined your grooms.',
    list: () => <GroomList />,
    pressed: () => offerButton('Ada'),
    other: () => poolButton('groom', 77),
  },
  {
    kind: 'groom back for hire, then a new groom',
    news: 'Abel has joined your grooms.',
    list: () => <GroomList />,
    pressed: () => poolButton('groom', 76),
    other: () => offerButton('Bea'),
  },
  {
    kind: 'rider, then another rider',
    news: 'Cora has joined your riders.',
    list: () => <RiderList />,
    pressed: () => poolButton('rider', 41),
    other: () => poolButton('rider', 42),
  },
];

describe.each(cases)('Hiring a $kind (Equoria-4ixyu.2)', ({ list, pressed, other, news }) => {
  it.each(['the same button twice', 'both buttons'])(
    '%s in one tick sends one hire',
    async (which) => {
      const { posts, answer } = holdFirst(hired);
      const qc = newClient();
      open(qc, list());
      const first = await pressed();
      const second = which === 'both buttons' ? await other() : first;
      pressAtOnce(first, second);
      await settle();
      expect(posts()).toBe(1);
      answer();
      // The first press's answer is the one shown.
      expect(await screen.findByText(news)).toBeInTheDocument();
      await waitFor(() => expect(qc.isMutating()).toBe(0));
      expect(posts()).toBe(1);
    }
  );

  // StaffHire.places requires the pressed button to be switched off too. A browser then drops
  // the keyboard; jsdom does not (nor can blur() on a disabled button), so the test does it by
  // hand. The refusal takes it.
  it('switches off the pressed button too, and a refusal takes the keyboard', async () => {
    const { answer } = holdFirst(refused);
    const qc = newClient();
    open(qc, list());
    const button = await pressed();
    const another = await other();
    button.focus();
    pressAtOnce(button);
    await waitFor(() => expect(button).toBeDisabled());
    await waitFor(() => expect(another).toBeDisabled());
    const elsewhere = document.body.appendChild(document.createElement('input'));
    act(() => elsewhere.focus());
    elsewhere.remove();
    expect(document.body).toHaveFocus();

    answer();
    const alert = await screen.findByRole('alert');
    await waitFor(() => expect(document.activeElement).toContainElement(alert));
    expect(document.body).not.toHaveFocus();
    expect(button).toBeEnabled();
  });

  it.each([
    ['success', hired],
    ['a refusal', refused],
    ['a network failure', () => HttpResponse.error()],
  ])('another person can be hired after %s', async (_ending, ending) => {
    const { posts, answer } = holdFirst(ending);
    const qc = newClient();
    open(qc, list());
    pressAtOnce(await pressed());
    await waitFor(() => expect(posts()).toBe(1));
    answer();
    // The cache first: the buttons may not be drawn busy yet.
    await waitFor(() => expect(qc.isMutating()).toBe(0));
    const another = await other();
    await waitFor(() => expect(another).toBeEnabled());

    pressAtOnce(another);
    await waitFor(() => expect(posts()).toBe(2));
  });

  it('a page left and opened again waits for the running hire, then can hire', async () => {
    const { posts, answer } = holdFirst(refused);
    const qc = newClient();
    const page = open(qc, list());
    pressAtOnce(await pressed());
    await waitFor(() => expect(posts()).toBe(1));
    page.unmount();

    open(qc, list());
    const first = await pressed();
    const second = await other();
    expect(first).toBeDisabled();
    expect(second).toBeDisabled();
    pressAtOnce(first, second);
    await settle();
    expect(posts()).toBe(1);

    answer();
    await waitFor(() => expect(qc.isMutating()).toBe(0));
    await waitFor(() => expect(second).toBeEnabled());
    pressAtOnce(second);
    await waitFor(() => expect(posts()).toBe(2));
  });

  it('a hire refused before the returned page listens leaves no button waiting', async () => {
    const { posts, answer } = holdFirst(refused);
    const qc = newClient();
    const page = open(qc, list());
    pressAtOnce(await pressed());
    await waitFor(() => expect(posts()).toBe(1));
    page.unmount();

    let waiting!: HTMLElement;
    await openBeforeListening(tree(qc, list()), async () => {
      // A page not yet shown is hidden from role queries.
      configure({ defaultHidden: true });
      try {
        waiting = await other();
      } finally {
        configure({ defaultHidden: false });
      }
      expect(waiting).toBeDisabled();
      answer();
      await waitFor(() => expect(qc.isMutating()).toBe(0));
    });
    // Asked at once: any later redraw counts again and would hide the fault.
    expect(waiting).toBeEnabled();

    const second = await other();
    await waitFor(() => expect(second).toBeEnabled());
    pressAtOnce(second);
    await waitFor(() => expect(posts()).toBe(2));
  });
});
