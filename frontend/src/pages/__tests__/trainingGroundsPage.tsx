/**
 * The Training Grounds page over a small stable, for its tests (Equoria-dcpyc.12). Real page,
 * hooks and apiClient; only HTTP and the screen's width are answered.
 */

import { Fragment, type ElementType } from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import { Route, Routes, useLocation, useNavigate, type NavigateFunction } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, expect } from 'vitest';
import { http, HttpResponse } from 'msw';
import { server } from '../../test/msw/server';
import { MemoryRouter, MockAuthProvider } from '../../test/utils';
import type { TrainingGroup, TrainingListHorse } from '@/lib/api/trainingGrounds';
import { base, ok, pressOnceSeen, sheet } from '@/components/training/grounds/__tests__/fixtures';
import TrainingPage from '../TrainingPage';

const names: Record<number, string> = { 1: 'Elegant Beauty', 2: 'Bold Heritage' };
export const none = 'Select a name to see that horse’s show entries and discipline levels.';

const reasonKinds = {
  ready: null,
  trained: 'trained',
  noTrainer: 'noTrainer',
  ineligible: 'retired',
} as const;

/** A stable as the server has it now; a test moves a horse by writing its group. */
export function serveStable(start: Record<number, TrainingGroup> = { 1: 'ready', 2: 'ready' }) {
  const stable = { groups: { ...start }, sent: [] as unknown[], lists: [] as string[] };
  const answers = new Map<number, () => void>();
  const held = { on: false };
  /** What the server does wrong: reads that fail, and the next session's answer. */
  const wrong = { reads: false, session: null as (() => Response) | null };
  const unavailable = () =>
    HttpResponse.json({ message: 'Unavailable', status: 'error' }, { status: 503 });
  const row = (id: number): TrainingListHorse => ({
    id,
    name: names[id],
    breed: 'Arabian',
    ageYears: 5,
    imageUrl: null,
    reason: stable.groups[id] === 'ineligible' ? 'Retired' : null,
    reasonKind: reasonKinds[stable.groups[id]],
    nextEligibleAt: stable.groups[id] === 'trained' ? '2031-03-04T20:00:00.000Z' : null,
    entered: [],
  });
  const ids = () => Object.keys(stable.groups).map(Number);
  server.use(
    http.get(`${base}/api/v1/training-grounds`, ({ request }) => {
      const query = new URL(request.url).searchParams;
      const group = query.get('group') as TrainingGroup;
      stable.lists.push(group);
      if (wrong.reads) return unavailable();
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
      if (wrong.reads) return unavailable();
      return ok(
        sheet({
          horse: { id, name: names[id], breed: 'Arabian', ageYears: 5, imageUrl: null },
          group,
          reason: group === 'ineligible' ? 'Retired' : null,
          reasonKind: reasonKinds[group],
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
          answers.set(body.horseId, resolve);
        });
      }
      const refusal = wrong.session?.();
      wrong.session = null;
      if (refusal) return refusal;
      stable.groups[body.horseId] = 'trained';
      return HttpResponse.json({ success: true, message: 'server words', updatedScore: 20 });
    })
  );
  return Object.assign(stable, {
    /** Holds every session's answer back until `answer` is called. */
    hold: () => {
      held.on = true;
    },
    answer: async (id = 1) => {
      await waitFor(() => expect(answers.has(id)).toBe(true));
      answers.get(id)!();
    },
    /** The next session is answered with this, and trains nothing. */
    refuseNext: (answer: () => Response) => {
      wrong.session = answer;
    },
    /** The next session counts, but `answer` is what comes back, and no read works until `back`. */
    goDownAtNext: (answer: () => Response) => {
      wrong.session = () => {
        stable.groups[(stable.sent.at(-1) as { horseId: number }).horseId] = 'trained';
        wrong.reads = true;
        return answer();
      };
    },
    back: () => {
      wrong.reads = false;
    },
  });
}

export const route: { search: string; go?: NavigateFunction; path: string } = {
  search: '',
  path: '',
};
function Where() {
  const location = useLocation();
  route.search = location.search;
  route.path = location.pathname;
  route.go = useNavigate();
  return null;
}

const wideScreen = window.matchMedia;
export function onAPhone() {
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

export const newClient = () =>
  new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });

export function open(address = '/training', client = newClient(), Wrapper: ElementType = Fragment) {
  const view = render(
    <Wrapper>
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
    </Wrapper>
  );
  return { ...view, client };
}

export const sheetName = (name: string) => screen.findByRole('heading', { level: 2, name });
export const sheets = () => screen.queryAllByRole('article', { name: 'Selected horse' });
export const groupButton = (name: RegExp) => screen.findByRole('button', { name, pressed: true });
export const row = async (name: string) =>
  within(await screen.findByRole('list', { name: 'Horses' })).findByRole('button', {
    name: new RegExp(name),
  });
export const trainButtons = () => screen.queryAllByRole('button', { name: /^Train / });
export const trainIn = (name: string) =>
  screen.findByRole('button', { name: `Train ${name} in Barrel Racing for 400 EQ` });
export const pressTrain = (name: string) => pressOnceSeen(() => trainIn(name));
export const address = () => Object.fromEntries(new URLSearchParams(route.search));
