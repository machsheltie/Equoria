/**
 * The whole horse page for its own tests (Equoria-mz0at.15): the real page, hooks,
 * sign-in and API client, with only the server's answers given. A read no test has
 * answered is refused, and its section says so.
 */
import { act, render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  MemoryRouter,
  Route,
  Routes,
  useLocation,
  useNavigate,
  type InitialEntry,
} from 'react-router';
import { AuthProvider } from '@/contexts/AuthContext';
import type { CareStatus } from '@/lib/api/groomCare';
import { server } from '@/test/msw/server';
import HorsePage from '../HorsePage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

export const daysOld = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();

const stats = {
  precision: 31,
  strength: 32,
  speed: 33,
  agility: 34,
  intelligence: 36,
  stamina: 37,
  balance: 38,
  flexibility: 40,
  obedience: 41,
  focus: 42,
};

/** A horse of the player's own, as the detail read sends it. */
export const thunder = {
  id: 7,
  name: 'Thunder',
  breed: { id: 3, name: 'American Saddlebred' },
  imageUrl: '/images/breeds/american_saddlebred/goldenbay.webp',
  phenotype: { colorName: 'Golden Bay' },
  sex: 'Stallion',
  age: 5,
  ageYears: 5,
  dateOfBirth: daysOld(37),
  displayedHealth: 'Good',
  feedHealth: 'Good',
  temperament: 'Spirited',
  bondScore: 40,
  equippedFeedType: 'basic',
  sireId: 50,
  ...stats,
};
export const willow = { ...thunder, id: 8, name: 'Willow', sex: 'Mare', sireId: 51 };

/** Another player's horse, as a visitor reads it. */
export const sonata = {
  id: 99,
  name: 'Moonrise Sonata',
  breed: 'Friesian',
  breedId: 4,
  sex: 'Stallion',
  age: 7,
  colorName: 'Black',
  shade: 'dark',
  imageUrl: null,
  stats,
  temperament: 'Willing',
  dateOfBirth: daysOld(52),
  revealedTraits: { positive: [], negative: [] },
  traitDiscovery: { positive: [], negative: [], dormant: [], hiddenCount: 2 },
  showRecord: { wins: 2, secondPlaces: 1, thirdPlaces: 1, winnings: 1300, points: 2350 },
  careTeam: { trainer: null, groom: null, rider: null },
  displayedHealth: 'Good',
  feedHealth: 'Good',
  bondScore: 40,
  disciplineScores: {},
  conformation: null,
  gaitScores: null,
  currentTitle: null,
  titlePoints: 0,
  breedingValueBoost: 0,
  offspring: [],
  sire: { id: 50, name: 'Midnight Ledger' },
  dam: null,
  owner: { username: 'Alder Hollow' },
  isOwn: false,
  stud: null,
  forSale: false,
  salePrice: null,
};

const care: CareStatus = {
  horseId: 7,
  horseName: 'Thunder',
  bond: 40,
  lastGroomedAt: null,
  groomedToday: false,
  canGroomToday: true,
  refusal: null,
  groom: { id: 7, name: 'Hazel Brook' },
  foal: null,
};

export const refuse =
  (status: number, message = 'No') =>
  () =>
    HttpResponse.json({ success: false, message }, { status });
export const never = () => new Promise<Response>(() => {});

/** An answer that comes when the test says so. */
export function later() {
  let resolve: (response: Response) => void = () => {};
  const answer = new Promise<Response>((done) => (resolve = done));
  return {
    answer: () => answer,
    come: (data: unknown) => act(async () => resolve(Response.json({ success: true, data }))),
  };
}

type Answer = object | null | (() => Response | Promise<Response>);
let answers: Record<string, Answer> = {};
/** Every address asked for, in order. */
export const asked: string[] = [];

/**
 * What the server says from now on, by the end of the address; anything left out
 * keeps its last answer.
 */
export const nowSays = (some: Record<string, Answer>) => {
  answers = { ...answers, ...some };
};

const player = (id: string) => ({
  id,
  username: id,
  email: `${id}@example.com`,
  emailVerified: true,
  completedOnboarding: true,
  money: 5000,
  role: 'user',
});
/** Somebody else signs in, in another tab of the same browser. */
export const signsIn = (id: string) => nowSays({ '/auth/profile': { user: player(id) } });

export function serve(some: Record<string, Answer> = {}) {
  asked.length = 0;
  answers = {
    '/auth/profile': { user: player('playerA') },
    '/horses/7': thunder,
    '/horses/8': willow,
    '/horses/50': { ...thunder, id: 50, name: 'Midnight Ledger', sireId: null },
    '/horses/99/visit': sonata,
    '/grooms/care/7': care,
    '/grooms/care/8': { ...care, horseId: 8, horseName: 'Willow' },
    '/trainers/assignments': [],
    '/riders/user/playerA': [],
    ...some,
  };
  server.use(
    http.all(`${base}/api/*`, ({ request }) => {
      const path = new URL(request.url).pathname.replace(/^\/api(\/v1)?/, '');
      asked.push(`${request.method} ${path}`);
      const own = answers[`${request.method} ${path}`];
      const answer = own === undefined && request.method === 'GET' ? answers[path] : own;
      if (typeof answer === 'function') return answer();
      if (path.endsWith('/csrf-token')) return HttpResponse.json({ csrfToken: 'token' });
      if (answer === undefined) return refuse(404, 'Horse not found')();
      return HttpResponse.json({ success: true, data: answer });
    })
  );
}

export const seen: { address: string; state: unknown; queries: QueryClient } = {
  address: '',
  state: null,
  queries: new QueryClient(),
};
let goTo: ReturnType<typeof useNavigate>;

function Around() {
  const { pathname, search, hash, state } = useLocation();
  seen.address = pathname + search + hash;
  seen.state = state;
  goTo = useNavigate();
  return null;
}

export function open(...entries: InitialEntry[]) {
  const queries = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  seen.queries = queries;
  return render(
    <QueryClientProvider client={queries}>
      <MemoryRouter initialEntries={entries.length ? entries : ['/horses/7']}>
        <AuthProvider>
          <Around />
          <Routes>
            <Route path="/horses/:id" element={<HorsePage />} />
            <Route path="*" element={<p>Elsewhere</p>} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

export const go = (to: number | string) =>
  act(async () => void (typeof to === 'number' ? goTo(to) : goTo(to)));
/** Every read is asked again, as when the player comes back to the browser tab; the page
    has drawn the answers when it is over. */
export const readAgain = (...key: unknown[]) =>
  act(async () => {
    await seen.queries.invalidateQueries(key.length ? { queryKey: key } : {});
    await new Promise((drawn) => setTimeout(drawn, 20));
  });

export const nameOnPlate = (name: string) => screen.findByRole('heading', { level: 1, name });
export const tab = (name: string) => screen.getByRole('tab', { name });
export const openTab = () => screen.getByRole('tab', { selected: true });
export const button = (name: string) => screen.getByRole('button', { name });
export const stall = () => document.querySelector<HTMLElement>('.horse-stall')!;
export const board = () => document.querySelector<HTMLElement>('.stall-board');
