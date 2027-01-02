/**
 * The scheduled jobs and live connections in the Owner's Server Health
 * (Equoria-s6cd0, owner ruling 2026-10-28 q158). They moved there from the admin
 * tools; the panel must show them, in plain words, with nothing secret.
 *
 * The real staff hooks over the real apiClient; MSW stubs the HTTP boundary.
 */

import { describe, it, expect, vi } from 'vitest';
import { render, screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { server } from '@/test/msw/server';
import StaffServerHealth from '../StaffServerHealth';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const HEALTH = `${base}/api/v1/staff/server-health`;

const memoryAndSpeed = {
  commitSha: null,
  uptime: '2 hours, 5 minutes',
  memory: {
    totalMb: 310.5,
    usedMb: 180.2,
    reservedMb: 220,
    percentUsed: 82,
    outsideMb: 12,
    growing: false,
    watching: true,
    warnings: [],
    openTimers: 4,
  },
  speed: {
    since: '2026-12-07T10:00:00Z',
    requests: 1200,
    overOneSecond: 3,
    slowestRoutes: [],
    cachedAnswersPercent: 40,
    averagePackingMs: 2,
  },
  report: '# Equoria: server memory and speed',
};

const jobStatus = {
  serviceRunning: true,
  totalJobs: 3,
  jobs: {
    nightlyShowExecution: { running: false, scheduled: true },
    foaling: { running: true, scheduled: true },
    emailOutboxDelivery: { running: false, scheduled: false },
  },
};

const jobHealth = {
  serviceRunning: true,
  now: '2026-12-08T12:00:00.000Z',
  anyStale: true,
  jobs: {
    nightlyShowExecution: {
      lastStartedAt: '2026-12-08T08:00:00.000Z',
      lastFinishedAt: '2026-12-08T08:00:30.000Z',
      status: 'success',
      summary: { showsRun: 4 },
      error: null,
      stalenessMs: 108000000,
      stale: false,
      lockHeld: false,
      lastLockAcquired: true,
      recentRuns: [
        {
          id: 41,
          startedAt: '2026-12-08T08:00:00.000Z',
          finishedAt: '2026-12-08T08:00:30.000Z',
          status: 'success',
          errorsCount: 0,
          errorMessage: null,
          summary: { showsRun: 4 },
        },
        {
          id: 40,
          startedAt: '2026-12-07T08:00:00.000Z',
          finishedAt: '2026-12-07T08:00:01.000Z',
          status: 'skipped-held',
          errorsCount: null,
          errorMessage: null,
          summary: null,
        },
      ],
    },
    foaling: {
      lastStartedAt: '2026-12-08T05:00:00.000Z',
      lastFinishedAt: '2026-12-08T05:00:02.000Z',
      status: 'error',
      summary: null,
      error: 'connect refused secretToken=abc123',
      stalenessMs: 108000000,
      stale: true,
      lockHeld: false,
      lastLockAcquired: true,
      recentRuns: [
        {
          id: 39,
          startedAt: '2026-12-08T05:00:00.000Z',
          finishedAt: '2026-12-08T05:00:02.000Z',
          status: 'error',
          errorsCount: 2,
          errorMessage: 'password=hunter2 failed',
          summary: null,
        },
      ],
    },
    emailOutboxDelivery: {
      lastStartedAt: null,
      lastFinishedAt: null,
      status: 'never-run',
      summary: null,
      error: null,
      stalenessMs: 1800000,
      stale: true,
      lockHeld: null,
      lastLockAcquired: null,
      recentRuns: [],
    },
  },
};

const liveConnections = {
  total: 5,
  userCount: 3,
  maxPerUser: 2,
  multiInstance: {
    multiInstance: false,
    reasons: [],
    details: { clusterEnabled: false, workerCount: 1, railwayReplicaId: 'replicaSecretId' },
  },
};

interface Stubs {
  status?: () => Response;
  health?: () => Response;
  live?: () => Response;
}

function stubAll(stubs: Stubs = {}) {
  server.use(
    http.get(HEALTH, () => HttpResponse.json({ health: memoryAndSpeed, filing: null })),
    http.get(`${HEALTH}/job-status`, stubs.status ?? (() => HttpResponse.json({ jobStatus }))),
    http.get(`${HEALTH}/job-health`, stubs.health ?? (() => HttpResponse.json({ jobHealth }))),
    http.get(
      `${HEALTH}/live-connections`,
      stubs.live ?? (() => HttpResponse.json({ liveConnections }))
    )
  );
}

function renderPanel(onCheckinRequired: () => void = () => undefined) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <StaffServerHealth onCheckinRequired={onCheckinRequired} />
    </QueryClientProvider>
  );
}

const serverError = () =>
  HttpResponse.json({ success: false, message: 'Something broke' }, { status: 500 });

describe('StaffServerHealth: scheduled jobs and live connections (q158)', () => {
  it('shows each scheduled job by name, its state, its last run, whether it is overdue and its recent runs', async () => {
    stubAll();
    const { container } = renderPanel();

    const jobs = await screen.findByRole('region', { name: 'Scheduled jobs' });
    expect(
      await within(jobs).findByText('The job scheduler is running, with 3 jobs.')
    ).toBeInTheDocument();
    expect(
      within(jobs).getByText('Some jobs are overdue: they have not finished in time.')
    ).toBeInTheDocument();

    const shows = within(jobs).getByRole('listitem', { name: 'Nightly shows' });
    expect(within(shows).getByText('Waiting for its next time.')).toBeInTheDocument();
    expect(within(shows).getByText(/^Last finished .+: it finished\.$/)).toBeInTheDocument();
    expect(within(shows).queryByText(/overdue/i)).not.toBeInTheDocument();
    expect(within(shows).getByText(/: finished$/)).toBeInTheDocument();
    expect(
      within(shows).getByText(/: skipped, because the nightly jobs were on hold$/)
    ).toBeInTheDocument();

    const foals = within(jobs).getByRole('listitem', { name: 'Foals being born' });
    expect(within(foals).getByText('Running now.')).toBeInTheDocument();
    expect(within(foals).getByText(/^Last finished .+: it failed\.$/)).toBeInTheDocument();
    expect(within(foals).getByText('Overdue.')).toBeInTheDocument();
    expect(within(foals).getByText(/: failed, with 2 errors$/)).toBeInTheDocument();

    const email = within(jobs).getByRole('listitem', { name: 'Sending staff ticket emails' });
    expect(within(email).getByText('Not scheduled.')).toBeInTheDocument();
    expect(
      within(email).getByText('It has not run since the server last started.')
    ).toBeInTheDocument();
    expect(within(email).getByText('Overdue.')).toBeInTheDocument();
    expect(within(email).getByText('No runs on record.')).toBeInTheDocument();

    const live = screen.getByRole('region', { name: 'Live connections' });
    expect(
      await within(live).findByText(
        '5 live update connections are open, for 3 players. The most any one player has open is 2.'
      )
    ).toBeInTheDocument();
    expect(
      within(live).getByText(
        'One copy of the server is running, so live updates reach every player.'
      )
    ).toBeInTheDocument();

    // Code names stay out where a name exists; error text, summaries and server
    // details never reach the page.
    const text = container.textContent ?? '';
    for (const hidden of [
      'nightlyShowExecution',
      'emailOutboxDelivery',
      'skipped-held',
      'never-run',
      'secretToken',
      'hunter2',
      'showsRun',
      'replicaSecretId',
    ]) {
      expect(text).not.toContain(hidden);
    }
  });

  it('says plainly when the scheduler is stopped, no jobs are registered and no one is connected', async () => {
    stubAll({
      status: () =>
        HttpResponse.json({ jobStatus: { serviceRunning: false, totalJobs: 0, jobs: {} } }),
      health: () =>
        HttpResponse.json({
          jobHealth: { serviceRunning: false, now: jobHealth.now, anyStale: false, jobs: {} },
        }),
      live: () =>
        HttpResponse.json({
          liveConnections: {
            total: 0,
            userCount: 0,
            maxPerUser: 0,
            multiInstance: { multiInstance: true, reasons: ['x'], details: {} },
          },
        }),
    });
    renderPanel();

    const jobs = await screen.findByRole('region', { name: 'Scheduled jobs' });
    expect(await within(jobs).findByText('The job scheduler is not running.')).toBeInTheDocument();
    expect(within(jobs).getByText('No scheduled jobs are registered.')).toBeInTheDocument();
    expect(within(jobs).queryByRole('listitem')).not.toBeInTheDocument();

    const live = screen.getByRole('region', { name: 'Live connections' });
    expect(
      await within(live).findByText('No live update connections are open.')
    ).toBeInTheDocument();
    expect(
      within(live).getByText(
        'More than one copy of the server is running: live updates can reach some players late.'
      )
    ).toBeInTheDocument();
  });

  it('says when the server was too busy to start a job on time (Equoria-k8gaf)', async () => {
    const foaling = jobHealth.jobs.foaling;
    const [lastRun] = foaling.recentRuns;
    const late = { ...lastRun, id: 42, status: 'skipped-late', errorsCount: null };
    stubAll({
      health: () =>
        HttpResponse.json({
          jobHealth: {
            ...jobHealth,
            jobs: { ...jobHealth.jobs, foaling: { ...foaling, recentRuns: [late] } },
          },
        }),
    });
    const { container } = renderPanel();

    const foals = await screen.findByRole('listitem', { name: 'Foals being born' });
    expect(
      within(foals).getByText(/: skipped, because the server was too busy to start it on time$/)
    ).toBeInTheDocument();
    expect(container.textContent).not.toContain('skipped-late');
  });

  it('shows an unnamed job by its own name rather than hiding it', async () => {
    stubAll({
      status: () =>
        HttpResponse.json({
          jobStatus: {
            serviceRunning: true,
            totalJobs: 1,
            jobs: { brandNewJob: { running: false, scheduled: true } },
          },
        }),
      health: () =>
        HttpResponse.json({
          jobHealth: {
            serviceRunning: true,
            now: jobHealth.now,
            anyStale: false,
            jobs: { brandNewJob: { ...jobHealth.jobs.nightlyShowExecution, recentRuns: [] } },
          },
        }),
    });
    renderPanel();

    const jobs = await screen.findByRole('region', { name: 'Scheduled jobs' });
    expect(
      await within(jobs).findByRole('listitem', { name: 'A job with no name yet (brandNewJob)' })
    ).toBeInTheDocument();
    expect(within(jobs).getByText('Every job has finished in time.')).toBeInTheDocument();
  });

  it('names the owed weekly rewards job in words, not by its code (Equoria-k0vt8)', async () => {
    stubAll({
      status: () =>
        HttpResponse.json({
          jobStatus: {
            serviceRunning: true,
            totalJobs: 1,
            jobs: { owedWeeklyRewards: { running: false, scheduled: true } },
          },
        }),
      health: () =>
        HttpResponse.json({
          jobHealth: {
            serviceRunning: true,
            now: jobHealth.now,
            anyStale: false,
            jobs: { owedWeeklyRewards: { ...jobHealth.jobs.nightlyShowExecution, recentRuns: [] } },
          },
        }),
    });
    renderPanel();

    const jobs = await screen.findByRole('region', { name: 'Scheduled jobs' });
    expect(
      await within(jobs).findByRole('listitem', {
        name: 'Granting weekly rewards owed after an outage',
      })
    ).toBeInTheDocument();
    expect(within(jobs).queryByText(/owedWeeklyRewards/)).not.toBeInTheDocument();
  });

  it('shows an error for the jobs and for the connections on their own, and Try Again reads again', async () => {
    let healthCalls = 0;
    stubAll({
      health: () => {
        healthCalls += 1;
        return serverError();
      },
      live: serverError,
    });
    const user = userEvent.setup();
    renderPanel();

    // Memory and speed still show.
    expect(
      await screen.findByText(/180.2 MB used of 220 MB set aside \(82%\)/)
    ).toBeInTheDocument();

    const jobs = screen.getByRole('region', { name: 'Scheduled jobs' });
    const retry = await within(jobs).findByRole('button', { name: 'Try Again' });
    expect(within(jobs).queryByRole('listitem')).not.toBeInTheDocument();
    expect(within(jobs).queryByText(/job scheduler is running/)).not.toBeInTheDocument();

    const live = screen.getByRole('region', { name: 'Live connections' });
    expect(await within(live).findByRole('button', { name: 'Try Again' })).toBeInTheDocument();
    expect(within(live).queryByText(/live update connections/)).not.toBeInTheDocument();

    const before = healthCalls;
    await user.click(retry);
    await waitFor(() => expect(healthCalls).toBeGreaterThan(before));
  });

  it('asks for a fresh check-in when the jobs or connections refuse a lapsed browser', async () => {
    const checkinRefusal = () =>
      HttpResponse.json(
        { success: false, code: 'staffCheckinRequired', message: 'Check in first.' },
        { status: 403 }
      );
    stubAll({ status: checkinRefusal, live: checkinRefusal });
    const onCheckinRequired = vi.fn();
    renderPanel(onCheckinRequired);

    await waitFor(() => expect(onCheckinRequired).toHaveBeenCalled());
  });

  it('reads the jobs and connections again on Refresh', async () => {
    let statusCalls = 0;
    let liveCalls = 0;
    stubAll({
      status: () => {
        statusCalls += 1;
        return HttpResponse.json({ jobStatus });
      },
      live: () => {
        liveCalls += 1;
        return HttpResponse.json({ liveConnections });
      },
    });
    const user = userEvent.setup();
    renderPanel();

    const jobs = await screen.findByRole('region', { name: 'Scheduled jobs' });
    await within(jobs).findByText('The job scheduler is running, with 3 jobs.');
    await user.click(within(jobs).getByRole('button', { name: 'Refresh' }));
    await waitFor(() => expect(statusCalls).toBe(2));

    const live = screen.getByRole('region', { name: 'Live connections' });
    await within(live).findByText(/5 live update connections are open/);
    await user.click(within(live).getByRole('button', { name: 'Refresh' }));
    await waitFor(() => expect(liveCalls).toBe(2));
  });
});

describe('StaffServerHealth: a job after a server restart (Equoria-cmuj7)', () => {
  function stubFoaling(entry: Record<string, unknown>) {
    stubAll({
      health: () =>
        HttpResponse.json({
          jobHealth: {
            ...jobHealth,
            jobs: {
              ...jobHealth.jobs,
              foaling: { ...jobHealth.jobs.foaling, lastStartedAt: null, ...entry },
            },
          },
        }),
    });
  }

  it.each([
    ['error', 'failed'],
    ['skipped-held', 'skipped, because the nightly jobs were on hold'],
  ])('says how a latest %s run ended, not the older success', async (status, words) => {
    stubFoaling({
      status: 'success',
      lastFinishedAt: '2026-12-01T05:00:02.000Z',
      latestRun: { status, lastFinishedAt: '2026-12-08T05:00:02.000Z' },
    });
    renderPanel();

    const foals = await screen.findByRole('listitem', { name: 'Foals being born' });
    const line = within(foals).getByText(/^Last finished /);
    expect(line).toHaveTextContent(`: it ${words}.`);
    expect(line).toHaveTextContent(/Dec(ember)? 8|12\/8/);
  });

  it('shows the failed run of a job that has never succeeded', async () => {
    stubFoaling({
      status: 'never-run',
      lastFinishedAt: null,
      latestRun: { status: 'error', lastFinishedAt: '2026-12-08T05:00:02.000Z' },
    });
    renderPanel();

    const foals = await screen.findByRole('listitem', { name: 'Foals being born' });
    expect(within(foals).getByText(/^Last finished .+: it failed\.$/)).toBeInTheDocument();
    expect(
      within(foals).queryByText('It has not run since the server last started.')
    ).not.toBeInTheDocument();
  });
});
