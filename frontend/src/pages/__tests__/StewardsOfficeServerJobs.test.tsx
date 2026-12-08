/**
 * The Steward's Office shows the scheduled jobs and live connections to the
 * Owner alone (Equoria-s6cd0, owner ruling 2026-10-28 q158): only a steward
 * holding server.health.view sees Server Health, and no one else's browser
 * even asks for it.
 *
 * Boundary-level: the real staff hooks over the real apiClient, the HTTP
 * boundary stubbed by MSW. No vi.mock of the api-client module or hooks.
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { MemoryRouter, MockAuthProvider, Routes, Route } from '@/test/utils';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { server } from '@/test/msw/server';
import StewardGate from '@/components/staff/StewardGate';
import StewardsOfficePage from '../StewardsOfficePage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const STAFF = `${base}/api/v1/staff`;

const adminMe = {
  role: 'admin',
  capabilities: ['log.view.own', 'ticket.resolve', 'log.view.all', 'roles.manage'],
  trusted: true,
};
const ownerMe = { role: 'owner', capabilities: ['server.health.view'], trusted: true };

const json = (body: unknown, status = 200) => HttpResponse.json(body as object, { status });

const memoryAndSpeed = {
  commitSha: null,
  uptime: '1 hour',
  memory: {
    totalMb: 300,
    usedMb: 150,
    reservedMb: 200,
    percentUsed: 75,
    outsideMb: 10,
    growing: null,
    watching: true,
    warnings: [],
    openTimers: 2,
  },
  speed: {
    since: '2026-12-08T10:00:00Z',
    requests: 10,
    overOneSecond: 0,
    slowestRoutes: [],
    cachedAnswersPercent: 0,
    averagePackingMs: null,
  },
  report: '# report',
};

/** Stub the office for `me`; count every Server Health read. */
function stubOffice(me: object, serverHealthReads: string[]) {
  const record = (path: string, body: object) => () => {
    serverHealthReads.push(path);
    return json(body);
  };
  server.use(
    http.get(`${STAFF}/me`, () => json(me)),
    http.get(`${STAFF}/log`, () => json({ entries: [], nextCursor: null })),
    http.get(`${STAFF}/log/actors`, () => json({ actors: [] })),
    http.get(`${STAFF}/roles`, () => json({ staff: [] })),
    http.get(`${STAFF}/tickets`, () => json({ tickets: [] })),
    http.get(
      `${STAFF}/server-health`,
      record('server-health', { health: memoryAndSpeed, filing: null })
    ),
    http.get(
      `${STAFF}/server-health/job-status`,
      record('job-status', {
        jobStatus: {
          serviceRunning: true,
          totalJobs: 1,
          jobs: { dailyHorseAging: { running: false, scheduled: true } },
        },
      })
    ),
    http.get(
      `${STAFF}/server-health/job-health`,
      record('job-health', {
        jobHealth: {
          serviceRunning: true,
          now: '2026-12-08T12:00:00Z',
          anyStale: false,
          jobs: {
            dailyHorseAging: {
              lastStartedAt: '2026-12-08T05:00:00Z',
              lastFinishedAt: '2026-12-08T05:00:01Z',
              status: 'success',
              stale: false,
              recentRuns: [],
            },
          },
        },
      })
    ),
    http.get(
      `${STAFF}/server-health/live-connections`,
      record('live-connections', {
        liveConnections: {
          total: 1,
          userCount: 1,
          maxPerUser: 1,
          multiInstance: { multiInstance: false },
        },
      })
    )
  );
}

describe("The Steward's Office: scheduled jobs and live connections are the Owner's alone (q158)", () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
  });

  const renderOffice = () =>
    render(
      <QueryClientProvider client={queryClient}>
        <MockAuthProvider userOverrides={{ id: 'staff-1', username: 'Stacey' } as never}>
          <MemoryRouter initialEntries={['/steward']}>
            <Routes>
              <Route
                path="/steward"
                element={
                  <StewardGate>
                    <StewardsOfficePage />
                  </StewardGate>
                }
              />
            </Routes>
          </MemoryRouter>
        </MockAuthProvider>
      </QueryClientProvider>
    );

  it('an admin without server.health.view sees no Server Health and never asks for it', async () => {
    const reads: string[] = [];
    stubOffice(adminMe, reads);
    renderOffice();

    expect(await screen.findByRole('heading', { name: 'Ledger' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Scheduled jobs' })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Live connections' })).not.toBeInTheDocument();
    expect(reads).toEqual([]);
  });

  it('the Owner sees the scheduled jobs and live connections in Server Health', async () => {
    const reads: string[] = [];
    stubOffice(ownerMe, reads);
    renderOffice();

    const jobs = await screen.findByRole('region', { name: 'Scheduled jobs' });
    expect(
      await within(jobs).findByRole('listitem', { name: 'Horse birthdays' })
    ).toBeInTheDocument();
    const live = screen.getByRole('region', { name: 'Live connections' });
    expect(
      await within(live).findByText(
        '1 live update connection is open, for 1 player. The most any one player has open is 1.'
      )
    ).toBeInTheDocument();
    expect([...reads].sort()).toEqual(
      ['job-health', 'job-status', 'live-connections', 'server-health'].sort()
    );
  });
});
