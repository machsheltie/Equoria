/**
 * The whole stable page for its own tests (Equoria-7ho8q.6.13): the real page, hooks
 * and API client, with only the server's answers given.
 */
import { act, render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  Link,
  MemoryRouter,
  Route,
  Routes,
  useLocation,
  useNavigate,
  type InitialEntry,
} from 'react-router';
import { vi } from 'vitest';
import { useLogout, useProfile } from '@/hooks/useAuth';
import { readRosterPlace, rosterReturnState } from '@/lib/rosterPlace';
import { server } from '@/test/msw/server';
import StablePage from '../StablePage';
import StableRedirect from '../StableRedirect';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const dayMs = 86_400_000;

export const daysAgo = (days: number) => new Date(Date.now() - days * dayMs).toISOString();

export function horse(id: number, name: string, fields: Record<string, unknown> = {}) {
  const today = daysAgo(0);
  return {
    id,
    name,
    sex: 'Mare',
    ageYears: 6,
    breed: { id: 1, name: 'Morgan' },
    displayedHealth: 'Good',
    feedHealth: 'Good',
    vetHealth: 'Good',
    lastFedDate: today,
    lastGroomed: today,
    lastShod: today,
    lastVettedDate: today,
    ...fields,
  };
}

/** Two need care (Birch, Dune), two can train (Aster, Dune), one is retired (Cedar). */
export const fiveHorses = () => [
  horse(1, 'Aster'),
  horse(2, 'Birch', { sex: 'Filly', ageYears: 2, lastFedDate: daysAgo(2) }),
  horse(3, 'Cedar', { ageYears: 22 }),
  horse(4, 'Dune', { sex: 'Stallion', ageYears: 8, lastShod: null }),
  horse(5, 'Elm', { ageYears: 5 }),
];

export const player = (id: string, fields: Record<string, unknown> = {}) => ({
  id,
  username: id,
  email: `${id}@example.com`,
  emailVerified: true,
  completedOnboarding: true,
  stableName: 'Starlight Meadows',
  level: 18,
  ...fields,
});

type Answer<Data> = Data | (() => Response | Promise<Response>);

export interface Answers {
  horses: Answer<object[]>;
  trainable: Answer<object[]>;
  barns: Answer<{ slots: number; horses: object[]; barns: object[] }>;
  stableHome: Answer<{ enteredShows: object[]; breedableMareIds: number[] }>;
  assignments: Answer<object[]>;
  user: Answer<object>;
  actions: Answer<object[]>;
}

export const fails = () => HttpResponse.json({ message: 'No' }, { status: 500 });
export const never = () => new Promise<Response>(() => {});

/** An answer that comes when the test says so. */
export function later() {
  let resolve: (response: Response) => void = () => {};
  const answer = new Promise<Response>((done) => (resolve = done));
  return {
    answer: () => answer,
    come: (data: unknown) =>
      act(async () =>
        resolve(Response.json({ success: true, data, pageInfo: { hasMore: false } }))
      ),
    fail: () => act(async () => resolve(fails())),
  };
}

const usual = (): Answers => ({
  horses: fiveHorses(),
  trainable: [1, 2, 4, 5].map((id) => ({
    id,
    age: id === 2 ? 2 : 6,
    canTrain: [1, 4].includes(id),
  })),
  barns: { slots: 0, horses: [], barns: [] },
  stableHome: { enteredShows: [], breedableMareIds: [] },
  assignments: [],
  user: player('playerA'),
  actions: [],
});

let answers = usual();

/** What the server says from now on; anything left out keeps its last answer. */
export const nowSays = (some: Partial<Answers>) => {
  answers = { ...answers, ...some };
};

const say = (key: keyof Answers, wrap: (data: unknown) => object) => () => {
  const answer = answers[key];
  return typeof answer === 'function' ? answer() : HttpResponse.json(wrap(answer));
};

export function serve(some: Partial<Answers> = {}) {
  answers = { ...usual(), ...some };
  const data = (answer: unknown) => ({ success: true, data: answer });
  server.use(
    http.get(
      `${base}/api/v1/horses`,
      say('horses', (horses) => ({ ...data(horses), pageInfo: { hasMore: false } }))
    ),
    http.get(`${base}/api/v1/training/trainable/:userId`, say('trainable', data)),
    http.get(`${base}/api/v1/custom-barns`, say('barns', data)),
    http.get(
      `${base}/api/v1/stable-home`,
      say('stableHome', (home) => data({ openings: [], ...(home as object) }))
    ),
    http.get(
      `${base}/api/v1/riders/assignments`,
      say('assignments', (rows) => rows as object)
    ),
    http.get(
      `${base}/api/v1/auth/profile`,
      say('user', (user) => data({ user }))
    ),
    http.get(
      `${base}/api/v1/next-actions`,
      say('actions', (actions) => data({ actions }))
    ),
    http.post(`${base}/api/v1/auth/logout`, () =>
      HttpResponse.json({ success: true, data: { message: 'Logged out' } })
    )
  );
}

/** A real width for the page's own media questions; jsdom has no layout. */
export function screenIs(width: number) {
  vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => {
    const size = (kind: string) => {
      const found = new RegExp(`${kind}-width:\\s*([\\d.]+)(px|em)`).exec(query);
      return found && Number(found[1]) * (found[2] === 'em' ? 16 : 1);
    };
    const least = size('min');
    const most = size('max');
    return {
      matches: (!!least || !!most) && (!least || width >= least) && (!most || width <= most),
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    };
  });
}

export const seen: { address: string; hash: string; queries: QueryClient } = {
  address: '',
  hash: '',
  queries: new QueryClient(),
};
let goTo: ReturnType<typeof useNavigate>;

function Around() {
  const location = useLocation();
  seen.address = location.pathname + location.search;
  seen.hash = location.hash;
  goTo = useNavigate();
  const logout = useLogout();
  useProfile(); // the game knows who is signed in on every page
  return (
    <>
      <Link to="/">Menu Stable</Link>
      <button type="button" onClick={() => logout.mutate()}>
        Log Out
      </button>
    </>
  );
}

const HorsePage = () => (
  <Link to={`/?${readRosterPlace()?.search ?? ''}`} state={rosterReturnState()}>
    Back to Horse List
  </Link>
);

/** How often a failed read is tried again by itself; a test that sets it puts it back. */
export const tries = { again: 0 };

export function open(...entries: InitialEntry[]) {
  const queries = new QueryClient({
    defaultOptions: { queries: { retry: tries.again, retryDelay: 0 } },
  });
  seen.queries = queries;
  return render(
    <QueryClientProvider client={queries}>
      <MemoryRouter initialEntries={entries.length ? entries : ['/']}>
        <Around />
        <Routes>
          <Route path="/" element={<StablePage />} />
          <Route path="/stable" element={<StableRedirect />} />
          <Route path="/login" element={<p>Sign in</p>} />
          <Route path="/horses/:id" element={<HorsePage />} />
          <Route path="*" element={<p>Elsewhere</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

export const go = (to: number | string) =>
  act(async () => void (typeof to === 'number' ? goTo(to) : goTo(to)));

export const cards = () =>
  screen
    .queryAllByTestId('horse-card')
    .map((card) => card.querySelector('.stable-card__name')?.textContent);
export const card = (name: string) => screen.getByRole('link', { name: new RegExp(`^${name}, `) });
export const tab = (name: string) => screen.getByRole('tab', { name });
export const openTab = () => screen.getByRole('tab', { selected: true });
export const panel = () => screen.getByRole('tabpanel');
/** The name plate's words, without those only a screen reader gets. */
export function plate() {
  const words = document.querySelector('.stable-plate')!.cloneNode(true) as HTMLElement;
  words.querySelectorAll('.stable-plate__spoken').forEach((spoken) => spoken.remove());
  return words.textContent;
}
export const beside = () =>
  screen.queryByRole('complementary', { name: "Tonight's Care", hidden: true });
export const sheet = () => screen.queryByRole('dialog', { name: "Tonight's Care" });
