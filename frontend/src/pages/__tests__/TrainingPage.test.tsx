/**
 * The Training Grounds page (Equoria-dcpyc.12; Q-DESK-1215 A): which horse is open, the
 * address, one side at a time on a phone, and what a session leaves on screen. One press
 * pays, so the page must never put another horse under the pointer. Real page, hooks and
 * apiClient; only HTTP and the screen's width are answered.
 */

import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom';
import { Route, Routes, useLocation, useNavigate, type NavigateFunction } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it } from 'vitest';
import { http, HttpResponse } from 'msw';
import { server } from '../../test/msw/server';
import { MemoryRouter, MockAuthProvider } from '../../test/utils';
import type { TrainingGroup, TrainingListHorse } from '@/lib/api/trainingGrounds';
import { base, ok, sheet } from '@/components/training/grounds/__tests__/fixtures';
import TrainingPage from '../TrainingPage';

const names: Record<number, string> = { 1: 'Elegant Beauty', 2: 'Bold Heritage' };
const none = 'Select a name to see that horse’s show entries and discipline levels.';

/** A stable as the server has it now; a test moves a horse by writing its group. */
function serveStable(start: Record<number, TrainingGroup> = { 1: 'ready', 2: 'ready' }) {
  const stable = { groups: { ...start }, sent: [] as unknown[], lists: [] as string[] };
  let answer: (() => void) | undefined;
  const held = { on: false };
  const row = (id: number): TrainingListHorse => ({
    id,
    name: names[id],
    breed: 'Arabian',
    ageYears: 5,
    imageUrl: null,
    reason: null,
    reasonKind: stable.groups[id] === 'ready' ? null : 'trained',
    nextEligibleAt: stable.groups[id] === 'trained' ? '2031-03-04T20:00:00.000Z' : null,
    entered: [],
  });
  const ids = () => Object.keys(stable.groups).map(Number);
  server.use(
    http.get(`${base}/api/v1/training-grounds`, ({ request }) => {
      const query = new URL(request.url).searchParams;
      const group = query.get('group') as TrainingGroup;
      stable.lists.push(group);
      const find = (query.get('find') ?? '').toLowerCase();
      const counts = { ready: 0, trained: 0, noTrainer: 0, ineligible: 0 };
      ids().forEach((id) => (counts[stable.groups[id]] += 1));
      const horses = ids()
        .filter((id) => stable.groups[id] === group && names[id].toLowerCase().includes(find))
        .map(row);
      return ok({ counts, total: horses.length, page: 1, totalPages: 1, horses });
    }),
    http.get(`${base}/api/v1/training-grounds/:horseId`, ({ params }) => {
      const id = Number(params.horseId);
      const group = stable.groups[id];
      return ok(
        sheet({
          horse: { id, name: names[id], breed: 'Arabian', ageYears: 5, imageUrl: null },
          group,
          shows: [],
          nextEligibleAt: group === 'trained' ? '2031-03-04T20:00:00.000Z' : null,
        })
      );
    }),
    http.get(`${base}/api/v1/trainers/assignments`, () =>
      ok([1, 2].map((id) => ({ id, horseId: id, isActive: true, trainerSessionRate: 400 })))
    ),
    http.get(`${base}/api/v1/auth/profile`, () =>
      HttpResponse.json({ status: 'success', data: { user: { id: '1', money: 5000 } } })
    ),
    http.post(`${base}/api/v1/training/train`, async ({ request }) => {
      const body = (await request.json()) as { horseId: number };
      stable.sent.push(body);
      if (held.on) {
        await new Promise<void>((resolve) => {
          answer = resolve;
        });
      }
      stable.groups[body.horseId] = 'trained';
      return HttpResponse.json({ success: true, message: 'server words', updatedScore: 20 });
    })
  );
  return Object.assign(stable, {
    /** Holds every session's answer back until `answer` is called. */
    hold: () => {
      held.on = true;
    },
    answer: async () => {
      await waitFor(() => expect(answer).toBeDefined());
      answer!();
    },
  });
}

const route: { search: string; go?: NavigateFunction; path: string } = { search: '', path: '' };
function Where() {
  const location = useLocation();
  route.search = location.search;
  route.path = location.pathname;
  route.go = useNavigate();
  return null;
}

const wideScreen = window.matchMedia;
function onAPhone() {
  window.matchMedia = ((query: string) => ({
    matches: query === '(max-width: 730px)',
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia;
}
afterEach(() => {
  window.matchMedia = wideScreen;
});

function open(address = '/training') {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const view = render(
    <QueryClientProvider client={client}>
      <MockAuthProvider>
        <MemoryRouter initialEntries={[address]}>
          <Where />
          <Routes>
            <Route path="/training" element={<TrainingPage />} />
            <Route path="*" element={null} />
          </Routes>
        </MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
  return { ...view, client };
}

const sheetName = (name: string) => screen.findByRole('heading', { level: 2, name });
const sheets = () => screen.queryAllByRole('article', { name: 'Selected horse' });
const groupButton = (name: RegExp) => screen.findByRole('button', { name, pressed: true });
const row = async (name: string) =>
  within(await screen.findByRole('list', { name: 'Horses' })).findByRole('button', {
    name: new RegExp(name),
  });
const trainButtons = () => screen.queryAllByRole('button', { name: /^Train / });
const trainIn = (name: string) =>
  screen.findByRole('button', { name: `Train ${name} in Barrel Racing for 400 EQ` });
const address = () => Object.fromEntries(new URLSearchParams(route.search));

describe('which horse is open', () => {
  it('a link to a trained horse shows its next date and nothing to press', async () => {
    serveStable({ 1: 'trained', 2: 'ready' });
    open('/training?horseId=1');
    await sheetName('Elegant Beauty');
    expect(within(sheets()[0]).getByText(/^Ready Tue/)).toBeInTheDocument();
    expect(trainButtons()).toHaveLength(0);
    // The list opens on that horse's group, and the address keeps it.
    expect(await groupButton(/^Trained/)).toBeInTheDocument();
    await waitFor(() => expect(address()).toEqual({ horseId: '1', group: 'trained' }));
  });

  it('an older ?horse= link opens that horse, though its row is in another group', async () => {
    serveStable({ 1: 'ready', 2: 'trained' });
    open('/training?horse=2');
    await sheetName('Bold Heritage');
    await waitFor(() => expect(address()).toEqual({ horseId: '2', group: 'trained' }));
  });

  it('on a computer the first ready horse is open on arrival', async () => {
    serveStable();
    open();
    await sheetName('Elegant Beauty');
    expect(address()).toEqual({ horseId: '1', group: 'ready' });
    expect(await row('Elegant Beauty')).toHaveAttribute('aria-pressed', 'true');
  });

  it('that horse stays when the list is read again with another first', async () => {
    const stable = serveStable();
    open();
    await userEvent.click(await trainIn('Elegant Beauty'));
    expect(await screen.findByText('Elegant Beauty · Barrel Racing · 15 → 15')).toBeVisible();
    await waitFor(() =>
      expect(
        within(screen.getByRole('list', { name: 'Horses' })).getAllByRole('button')
      ).toHaveLength(1)
    );
    expect(await sheetName('Elegant Beauty')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 2, name: 'Bold Heritage' })).toBeNull();
    expect(trainButtons()).toHaveLength(0);
    expect(stable.sent).toEqual([{ horseId: 1, discipline: 'Barrel Racing', price: 400 }]);
  });

  it('a change of group, or a search, leaves no horse open', async () => {
    serveStable({ 1: 'ready', 2: 'trained' });
    open();
    await sheetName('Elegant Beauty');
    await userEvent.click(screen.getByRole('button', { name: /^Trained/ }));
    expect(sheets()).toHaveLength(0);
    expect(screen.getByText(none)).toBeInTheDocument();
    expect(address()).toEqual({ group: 'trained' });

    await userEvent.click(await row('Bold Heritage'));
    await sheetName('Bold Heritage');
    await userEvent.type(screen.getByRole('searchbox'), 'b');
    expect(sheets()).toHaveLength(0);
    expect(screen.getByText(none)).toBeInTheDocument();
    expect(screen.getByRole('searchbox')).toHaveFocus();
  });

  it('a pick puts keyboard focus on that horse’s name and takes the last line away', async () => {
    serveStable();
    open();
    await userEvent.click(await trainIn('Elegant Beauty'));
    await screen.findByText('Elegant Beauty · Barrel Racing · 15 → 15');
    await userEvent.click(await row('Bold Heritage'));
    expect(await sheetName('Bold Heritage')).toHaveFocus();
    expect(screen.queryByText(/· Barrel Racing ·/)).toBeNull();
    expect(address()).toEqual({ horseId: '2', group: 'ready' });
  });

  it('with nothing ready it opens the first group that has horses, on arrival only', async () => {
    const stable = serveStable({ 1: 'noTrainer', 2: 'ineligible' });
    open();
    expect(await groupButton(/^No trainer/)).toBeInTheDocument();
    expect(await row('Elegant Beauty')).toBeInTheDocument();
    expect(sheets()).toHaveLength(0);
    expect(address()).toEqual({ group: 'noTrainer' });
    // Asked for, Ready stays open though it is empty.
    await userEvent.click(screen.getByRole('button', { name: /^Ready/ }));
    expect(await screen.findByText('No horses in Ready.')).toBeInTheDocument();
    expect(await groupButton(/^Ready/)).toBeInTheDocument();
    expect(stable.lists.filter((group) => group === 'noTrainer')).toHaveLength(1);
  });

  it('a group in the address is left as it is, empty or not', async () => {
    serveStable({ 1: 'noTrainer', 2: 'noTrainer' });
    open('/training?group=ready');
    expect(await screen.findByText('No horses in Ready.')).toBeInTheDocument();
    expect(address()).toEqual({ group: 'ready' });
  });

  it('the tour’s mark is on the first Train button', async () => {
    serveStable();
    open();
    const button = await trainIn('Elegant Beauty');
    const marked = document.querySelectorAll('[data-onboarding-target="training-start-button"]');
    expect([...marked]).toEqual([button]);
  });
});

describe('on a phone, one side at a time', () => {
  it('opens on the list, with the tour’s mark on the first horse', async () => {
    onAPhone();
    serveStable();
    open();
    const first = await row('Elegant Beauty');
    expect(sheets()).toHaveLength(0);
    expect(address()).toEqual({});
    const marked = document.querySelectorAll('[data-onboarding-target="training-start-button"]');
    expect([...marked]).toEqual([first]);
  });

  it('a pick shows the horse alone, and going back or Back returns to the list', async () => {
    onAPhone();
    serveStable();
    open();
    await userEvent.click(await row('Elegant Beauty'));
    await sheetName('Elegant Beauty');
    expect(screen.queryByRole('searchbox')).toBeNull();
    // The list and its title are away: the page still says where the player is.
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Training Grounds');
    await act(async () => route.go!(-1));
    expect(sheets()).toHaveLength(0);
    expect(screen.getByRole('searchbox')).toBeInTheDocument();

    await userEvent.click(await row('Bold Heritage'));
    await userEvent.click(await screen.findByRole('button', { name: /Back to horses/ }));
    expect(sheets()).toHaveLength(0);
    expect(address()).toEqual({});
    expect(await groupButton(/^Ready/)).toHaveFocus();
  });

  it('after a session it returns to the list with the line', async () => {
    onAPhone();
    serveStable();
    open();
    await userEvent.click(await row('Elegant Beauty'));
    await userEvent.click(await trainIn('Elegant Beauty'));
    expect(await screen.findByText('Elegant Beauty · Barrel Racing · 15 → 15')).toBeInTheDocument();
    await waitFor(() => expect(sheets()).toHaveLength(0));
    expect(address()).not.toHaveProperty('horseId');
    expect(await groupButton(/^Ready/)).toHaveFocus();
  });

  it('a session that ends after another horse is opened leaves that horse open', async () => {
    onAPhone();
    const stable = serveStable();
    stable.hold();
    open();
    await userEvent.click(await row('Elegant Beauty'));
    await userEvent.click(await trainIn('Elegant Beauty'));
    await userEvent.click(screen.getByRole('button', { name: /Back to horses/ }));
    await userEvent.click(await row('Bold Heritage'));
    await sheetName('Bold Heritage');
    await stable.answer();
    // Written on the list, which is not on screen.
    expect(await screen.findByText('Elegant Beauty · Barrel Racing · 15 → 15')).toBeInTheDocument();
    expect(await sheetName('Bold Heritage')).toBeInTheDocument();
    expect(address()).toEqual({ horseId: '2', group: 'ready' });
  });

  it('a session that ends after the player has left the page sends them nowhere', async () => {
    onAPhone();
    const stable = serveStable();
    stable.hold();
    const { client } = open('/elsewhere-first');
    await act(async () => route.go!('/training'));
    await userEvent.click(await row('Elegant Beauty'));
    await userEvent.click(await trainIn('Elegant Beauty'));
    await act(async () => route.go!('/elsewhere'));
    await stable.answer();
    await waitFor(() => expect(client.isMutating()).toBe(0));
    await waitFor(() => expect(client.isFetching()).toBe(0));
    expect(route.path).toBe('/elsewhere');
  });
});

describe('the address', () => {
  it('ignores what is not a horse or a group', async () => {
    serveStable();
    open('/training?horseId=abc&group=everything');
    await sheetName('Elegant Beauty');
    expect(address()).toEqual({ horseId: '1', group: 'ready' });
    fireEvent.click(await row('Bold Heritage'));
    await sheetName('Bold Heritage');
  });
});
