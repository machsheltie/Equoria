/**
 * The yard with its real hook and API client; only the HTTP answers are made up
 * (Equoria-7ho8q.5).
 */
import { render, screen } from '@testing-library/react';
import { http, HttpResponse, type JsonBodyType } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { server } from '@/test/msw/server';
import { useStableYard } from '@/hooks/useStableYard';
import type { StableHomeOpening } from '@/lib/api/stableHome';
import { StableYard, type StableYardProps } from '../StableYard';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const now = new Date().toISOString();

export function opening(
  id: number,
  name: string,
  extra: Partial<StableHomeOpening> = {}
): StableHomeOpening {
  return {
    id,
    name,
    sex: 'Mare',
    age: 6,
    breed: 'Friesian',
    imageUrl: null,
    rank: null,
    points: null,
    ...extra,
  };
}

export const standouts = [
  opening(11, 'Emberdawn', { rank: 1, points: 1058 }),
  opening(12, 'Windhaven', { rank: 2, points: 41 }),
  opening(13, 'Nightfall', { rank: 3, points: 1 }),
];
export const residents = [
  opening(11, 'Emberdawn'),
  opening(12, 'Windhaven', { sex: 'Stallion', age: 1, breed: null }),
  opening(13, 'Nightfall', { sex: null, breed: 'Hanoverian' }),
];

export function rosterHorse(id: number, name: string, needsCare = false) {
  return {
    id,
    name,
    sex: 'Mare',
    ageYears: 6,
    age: 6,
    healthStatus: 'Good',
    displayedHealth: 'Good',
    breed: { id: 1, name: 'Thoroughbred' },
    lastFedDate: needsCare ? null : now,
    lastShod: now,
    lastGroomed: now,
    lastVettedDate: now,
  };
}

/** Five horses: two need care, three can train, four mares can be bred. */
export const roster = ['Aster', 'Birch', 'Cedar', 'Dune', 'Elm'].map((name, i) =>
  rosterHorse(i + 1, name, i < 2)
);

export type ReadName = 'stableHome' | 'horses' | 'training' | 'profile';
const paths: Record<ReadName, string> = {
  stableHome: 'stable-home',
  horses: 'horses',
  training: 'training/trainable/:userId',
  profile: 'auth/profile',
};

export function answer(name: ReadName, reply: () => Response | Promise<Response>) {
  server.use(http.get(`${base}/api/v1/${paths[name]}`, reply));
}

export const failing = () =>
  HttpResponse.json({ message: 'breedProfiles missing' }, { status: 500 });

export function serveYard({
  openings = standouts,
  horses = roster,
  canTrain = [1, 2, 3],
  breedable = [1, 2, 3, 4],
}: {
  openings?: StableHomeOpening[];
  horses?: ReturnType<typeof rosterHorse>[];
  canTrain?: number[];
  breedable?: number[];
} = {}) {
  const ok = (data: JsonBodyType) => () => HttpResponse.json({ success: true, data });
  answer('stableHome', ok({ openings, breedableMareIds: breedable }));
  answer('horses', () =>
    HttpResponse.json({
      success: true,
      data: horses,
      pageInfo: { hasMore: false, nextCursor: null },
    })
  );
  answer(
    'training',
    ok(horses.map(({ id, name }) => ({ id, name, canTrain: canTrain.includes(id) })))
  );
}

export function newClient() {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } });
}

export function Yard(props: Omit<StableYardProps, 'yard'>) {
  return <StableYard yard={useStableYard()} {...props} />;
}

export function renderYard(props: Omit<StableYardProps, 'yard'> = {}) {
  const client = newClient();
  const view = render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <Yard {...props} />
      </MemoryRouter>
    </QueryClientProvider>
  );
  return { client, ...view };
}

export const stall = (place: 1 | 2 | 3) => screen.getByTestId(`yard-opening-${place}`);
export const isLit = (place: 1 | 2 | 3) =>
  stall(place).querySelector('.yard-honors__opening--lit') !== null;
export const slate = () => screen.getByRole('region', { name: 'Stable Rounds' });
export const tryAgain = () => screen.queryAllByRole('button', { name: 'Try Again' });
export const roundsLabels = ['Requires Care', 'Can Train', 'Breedable Mares'] as const;
export const line = (label: string, count: string) =>
  screen.getByRole('link', { name: `${label}, ${count}` });
