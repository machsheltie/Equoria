/**
 * A small stable with staff, behind the network (MSW), for the hire and assign tests
 * (Equoria-hxt2t, Equoria-k47sw, Equoria-zygxz). The real hooks, api-client, pages and
 * router run. Hires and assignments change what the next read answers, as the server does,
 * and a test can change `state` under the page.
 */

import React from 'react';
import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Link, Route, Routes, useLocation } from 'react-router';
import { server } from './msw/server';
import { MockAuthProvider } from './utils';
import GroomsPage from '@/pages/GroomsPage';
import RidersPage from '@/pages/RidersPage';
import TrainersPage from '@/pages/TrainersPage';
import TrainerPage from '@/pages/TrainerPage';
import { Breadcrumb } from '@/components/layout/Breadcrumb';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const at = (path: string) => `${base}/api/v1/${path}`;

export const ok = (data: unknown, status = 200) =>
  HttpResponse.json({ success: true, data }, { status });
export const refuse = (status: number, code?: string) =>
  HttpResponse.json({ success: false, message: 'RAW-SERVER-TEXT', code }, { status });

/** A promise the test lets go of when it chooses. */
export function gate() {
  let open = () => {};
  const wait = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { wait, open };
}

export const horse = (id: number, name: string) => ({
  id,
  name,
  breed: { id: 1, name: 'Thoroughbred' },
  age: 5,
});
/** The id is the name's place in the list, so names sort as the ids do. */
export const offer = (firstName: string, starLevel = 'rookie') => ({
  marketplaceId: `offer${firstName}`,
  firstName,
  lastName: 'Reed',
  personality: 'patient',
  experience: 3,
  sessionRate: 100,
  starLevel,
  weeklyFee: 100,
  bio: 'Steady hands.',
  availability: true,
});
export const poolGroom = (id: number, name: string) => ({
  id,
  name,
  personality: 'gentle',
  personalityLabel: 'Gentle',
  starLevel: 'rookie',
  bio: null,
  experience: 3,
  sessionRate: 20,
  weeklyFee: 200,
});
export const poolRider = (id: number, name: string) => ({
  id,
  name,
  personality: 'methodical',
  personalityLabel: 'Methodical',
  starLevel: 'rookie',
  weeklyRate: 100,
  bio: null,
});
export const ownGroom = (id: number, name: string) => ({
  id,
  name,
  personality: 'gentle',
  starLevel: 'rookie',
  experience: 3,
  ageYears: 24,
  sessionRate: 20,
  weeklyFee: 100,
  isActive: true,
  availableSlots: 4,
  currentAssignments: 0,
  maxAssignments: 4,
});
const ownPerson = (id: number, name: string) => {
  const [firstName, lastName] = name.split(' ');
  return { id, name, firstName, lastName, starLevel: 'rookie', careerWeeks: 3, retired: false };
};
export const ownRider = (id: number, name: string) => ({
  ...ownPerson(id, name),
  personality: 'methodical',
  weeklyRate: 100,
  totalWins: 0,
  totalCompetitions: 0,
  prestige: 0,
  isActive: true,
  assignedHorseId: null,
  hiredDate: '2026-12-01T00:00:00Z',
});
export const ownTrainer = (id: number, name: string) => ({
  ...ownPerson(id, name),
  personality: 'patient',
  sessionRate: 100,
});

type Read = 'horses' | 'grooms' | 'groomAssignments' | 'groomOffers' | 'groomPool';
type StaffRead = 'riders' | 'riderAssignments' | 'riderPool';
type TrainerRead = 'trainers' | 'trainerAssignments' | 'trainerOffers';

export function serveStable() {
  const state = {
    horses: [horse(9, 'Comet'), horse(12, 'Juniper')],
    grooms: [] as ReturnType<typeof ownGroom>[],
    groomAssignments: [] as { groomId: number; foalId: number }[],
    groomOffers: [offer('Ada'), offer('Bea'), offer('Cal')],
    groomPool: [] as ReturnType<typeof poolGroom>[],
    riders: [] as ReturnType<typeof ownRider>[],
    riderAssignments: [] as { riderId: number; horseId: number }[],
    riderPool: [poolRider(1, 'Zoe Vale'), poolRider(2, 'Abel Vale')],
    trainers: [] as ReturnType<typeof ownTrainer>[],
    trainerAssignments: [] as { trainerId: number; trainerName: string; horseId: number }[],
    trainerOffers: [offer('Ada'), offer('Bea'), offer('Cal')],
    /** The status a read answers with instead of its list. */
    failing: {} as Partial<Record<Read | StaffRead | TrainerRead, number>>,
    /** A read waits for this first. */
    held: {} as Partial<Record<Read | StaffRead | TrainerRead, Promise<void>>>,
    /** How often each list was read. */
    reads: {} as Partial<Record<Read | StaffRead | TrainerRead, number>>,
    /** The next hire or assignment is refused so. */
    refusal: null as { status: number; code?: string } | null,
    /** A hire or assignment waits for this first. */
    answer: null as Promise<void> | null,
    /** Every hire and assignment asked for. */
    asked: [] as unknown[],
  };
  let nextId = 70;
  const horseName = (id: number) => state.horses.find((h) => h.id === id)?.name ?? 'Gone';
  const row = (index: number, horseId: number) => ({
    id: 500 + index,
    horseId,
    horseName: horseName(horseId),
    isActive: true,
    startDate: '2026-12-01T12:00:00Z',
  });
  const read = (path: string, name: keyof typeof state.reads, body: () => unknown) =>
    http.get(at(path), async () => {
      state.reads[name] = (state.reads[name] ?? 0) + 1;
      await state.held[name];
      const status = state.failing[name];
      return status ? refuse(status) : ok(body());
    });
  const write = (path: string, act: (_body: Record<string, never>) => unknown) =>
    http.post(at(path), async ({ request }) => {
      const body = (await request.json()) as Record<string, never>;
      state.asked.push(body);
      await state.answer;
      if (state.refusal) return refuse(state.refusal.status, state.refusal.code);
      return ok(act(body), 201);
    });
  const market = (people: object) => ({
    ...people,
    lastRefresh: '2026-12-20T00:00:00Z',
    nextFreeRefresh: '2026-12-30T00:00:00Z',
    refreshCost: 50,
    canRefreshFree: false,
    refreshCount: 1,
    maxHorsesPerGroom: 4,
  });

  server.use(
    read('horses', 'horses', () => state.horses),
    read('grooms/user/:userId', 'grooms', () => state.grooms),
    read('groom-assignments', 'groomAssignments', () => ({
      assignments: state.groomAssignments.map((a, i) => ({
        ...row(i, a.foalId),
        ...a,
        foal: { id: a.foalId, name: horseName(a.foalId) },
      })),
    })),
    read('groom-marketplace', 'groomOffers', () => market({ grooms: state.groomOffers })),
    read('groom-marketplace/free-agents', 'groomPool', () => ({
      grooms: state.groomPool,
      total: state.groomPool.length,
    })),
    write('groom-marketplace/hire', ({ marketplaceId }) => {
      const hired = state.groomOffers.find((g) => g.marketplaceId === marketplaceId)!;
      state.groomOffers = state.groomOffers.filter((g) => g !== hired);
      const groom = ownGroom((nextId += 1), `${hired.firstName} ${hired.lastName}`);
      state.grooms = [...state.grooms, groom];
      return { groom, cost: 100, remainingMoney: 4900 };
    }),
    write('groom-marketplace/free-agents/hire', ({ groomId }) => {
      const hired = state.groomPool.find((g) => g.id === groomId)!;
      state.groomPool = state.groomPool.filter((g) => g !== hired);
      const groom = ownGroom(hired.id, hired.name);
      state.grooms = [...state.grooms, groom];
      return { groom, cost: 200, remainingMoney: 4800 };
    }),
    write('groom-marketplace/refresh', () => market({ grooms: state.groomOffers })),
    write('groom-assignments', ({ groomId, horseId }) => {
      state.groomAssignments = [
        ...state.groomAssignments.filter((a) => a.foalId !== horseId),
        { groomId, foalId: horseId },
      ];
      return {};
    }),

    read('riders/user/:userId', 'riders', () => state.riders),
    read('riders/assignments', 'riderAssignments', () =>
      state.riderAssignments.map((a, i) => ({ ...row(i, a.horseId), ...a }))
    ),
    read('riders/free-agents', 'riderPool', () => ({
      riders: state.riderPool,
      total: state.riderPool.length,
    })),
    write('riders/free-agents/hire', ({ riderId }) => {
      const hired = state.riderPool.find((r) => r.id === riderId)!;
      state.riderPool = state.riderPool.filter((r) => r !== hired);
      state.riders = [...state.riders, ownRider(hired.id, hired.name)];
      return { rider: hired, cost: 100, remainingMoney: 4900 };
    }),
    write('riders/assignments', ({ riderId, horseId }) => {
      state.riderAssignments = [
        ...state.riderAssignments.filter((a) => a.horseId !== horseId),
        { riderId, horseId },
      ];
      return {};
    }),

    read('trainers/user/:userId', 'trainers', () => state.trainers),
    read('trainers/assignments', 'trainerAssignments', () =>
      state.trainerAssignments.map((a, i) => ({ ...row(i, a.horseId), ...a }))
    ),
    read('trainers/marketplace', 'trainerOffers', () => market({ trainers: state.trainerOffers })),
    write('trainers/marketplace/hire', ({ marketplaceId, horseId }) => {
      const hired = state.trainerOffers.find((t) => t.marketplaceId === marketplaceId)!;
      state.trainerOffers = state.trainerOffers.filter((t) => t !== hired);
      const trainer = ownTrainer((nextId += 1), `${hired.firstName} ${hired.lastName}`);
      state.trainers = [...state.trainers, trainer];
      giveTrainer(trainer.id, horseId);
      return { trainer, cost: 0 };
    }),
    write('trainers/marketplace/refresh', () => market({ trainers: state.trainerOffers })),
    write('trainers/assignments', ({ trainerId, horseId }) => {
      giveTrainer(trainerId, horseId);
      return {};
    })
  );
  function giveTrainer(trainerId: number, horseId: number) {
    const trainerName = state.trainers.find((t) => t.id === trainerId)?.name ?? '';
    state.trainerAssignments = [
      ...state.trainerAssignments.filter((a) => a.horseId !== horseId),
      { trainerId, trainerName, horseId },
    ];
  }
  return state;
}

export type StableState = ReturnType<typeof serveStable>;

/** Where the player is, in the address. */
const Where: React.FC = () => {
  const { pathname, search } = useLocation();
  return <p data-testid="where">{pathname + search}</p>;
};

/** The staff pages at their real addresses, opened at `url` with real browser history. */
export function visit(url: string, { topTrail = false } = {}) {
  window.history.replaceState(null, '', url);
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const page = render(
    <QueryClientProvider client={qc}>
      <MockAuthProvider>
        <BrowserRouter>
          <Where />
          {topTrail && <Breadcrumb />}
          <Routes>
            <Route path="/grooms" element={<GroomsPage />} />
            <Route path="/riders" element={<RidersPage />} />
            <Route path="/trainers" element={<TrainersPage />} />
            <Route path="/trainers/offers/:marketplaceId" element={<TrainerPage />} />
            <Route path="/trainers/:trainerId" element={<TrainerPage />} />
            <Route path="/horses/:id" element={<Link to="/stable">A horse&apos;s page</Link>} />
          </Routes>
        </BrowserRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
  return { user: userEvent.setup(), qc, ...page };
}
