/**
 * One horse page for life (Equoria-jaeot, Equoria-q4uzh; owner ruling q71,
 * 2026-10-26).
 *
 * A four-day-old foal opens on the same horse page as any adult. The page says
 * her age in days (the old foal page showed whole game years times seven, so a
 * young foal read "0 days"), shows her bond, offers Groom Horse in Quick Actions
 * with the day's activities (Equoria-7dje4), and never mentions stress.
 *
 * Real HorseDetailPage with real hooks and apiClient; MSW stubs the HTTP
 * boundary. The horse's own reads are served in their real shapes; every other
 * read the page makes answers an empty success.
 */

import React from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom';
import { describe, it, expect } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Routes, Route } from 'react-router';
import { http, HttpResponse, type HttpResponseResolver } from 'msw';
import { server } from '@/test/msw/server';
import { MockAuthProvider } from '@/test/utils';
import HorseDetailPage from '../HorseDetailPage';
import { gameDayIndex } from '@/lib/gameTime';
import type { CareStatus } from '@/lib/api/groomCare';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const foalId = 4242;

const birthDateDaysAgo = (days: number) =>
  new Date((gameDayIndex(new Date()) - days) * 86_400_000).toISOString();

const foal = {
  id: foalId,
  name: 'TestFixture-Starling',
  // The detail read's row shape (Equoria-yzmos): breed relation, sex, flat stats.
  breed: { id: 2, name: 'Arabian' },
  age: 0,
  sex: 'Filly',
  dateOfBirth: birthDateDaysAgo(4),
  healthStatus: 'Excellent',
  bondScore: 15,
  displayedHealth: 'Excellent',
  feedHealth: 'Good',
  disciplineScores: {},
  traits: [],
};

const development = {
  foal: { id: foalId, name: foal.name, age: 1, breed: foal.breed.name, owner: 'Stacey' },
  ageInDays: 9,
  ageInWeeks: 1,
  birthDate: birthDateDaysAgo(9),
  bondScore: 27,
  activityHistory: [
    {
      id: 8,
      day: 8,
      activityType: 'hoofHandling',
      outcome: 'good',
      description: 'Hoof Handling with the groom',
      timestamp: birthDateDaysAgo(0),
    },
  ],
  completedMilestones: [{ id: 'bond-25', timestamp: birthDateDaysAgo(0) }],
};

const emptyDevelopment = (horse: typeof foal) => ({
  ...development,
  foal: { ...development.foal, age: horse.age },
  ageInDays: 4,
  ageInWeeks: horse.age,
  birthDate: horse.dateOfBirth,
  bondScore: horse.bondScore,
  activityHistory: [],
  completedMilestones: [],
});

const careUrl = `${base}/api/v1/grooms/care/${foalId}`;
const openCare: CareStatus = {
  horseId: foalId,
  horseName: foal.name,
  bond: 15,
  lastGroomedAt: null,
  groomedToday: false,
  canGroomToday: true,
  refusal: null,
  groom: { id: 7, name: 'Hazel Brook' },
  foal: {
    day: 5,
    band: {
      id: 'confidenceManners',
      label: 'Confidence, Manners and Weaning Readiness',
      firstDay: 5,
      lastDay: 7,
    },
    activities: [
      { id: 'confidenceWalk', label: 'Confidence Walk' },
      { id: 'mannersWeaning', label: 'Manners and Weaning Preparation' },
    ],
    groomedDays: [],
    todaysActivity: null,
  },
};

function servePage(
  horse = foal,
  readDevelopment: HttpResponseResolver = () =>
    HttpResponse.json({ success: true, data: emptyDevelopment(horse) })
) {
  server.use(
    http.get(`${base}/api/v1/horses/${foalId}`, () =>
      HttpResponse.json({ success: true, data: horse })
    ),
    http.get(`${base}/api/v1/foals/${foalId}/development`, readDevelopment),
    http.get(`${base}/api/v1/horses/${foalId}/overview`, () =>
      HttpResponse.json({
        success: true,
        data: { lastShod: null, lastTrainedAt: null, lastGroomed: null, canGroomToday: true },
      })
    ),
    http.get(careUrl, () => HttpResponse.json({ success: true, data: openCare })),
    // Everything else the page reads (trainer, riders, rare traits…): empty success.
    http.get(`${base}/api/v1/*`, () => HttpResponse.json({ success: true, data: null }))
  );
}

function renderPage(path = `/horses/${foalId}`) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MockAuthProvider>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="/horses/:id" element={<HorseDetailPage />} />
          </Routes>
        </MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
}

describe('HorseDetailPage while the horse is read (Equoria-ooh8s)', () => {
  // A phone has no "‹ Stable" link on this page, so the page holds the way back itself.
  it('keeps a way back to the stable', () => {
    server.use(http.get(`${base}/api/v1/*`, () => new Promise<never>(() => {})));
    renderPage();
    const loading = screen.getByLabelText('Loading horse details');
    expect(within(loading).getByRole('link', { name: 'Back to Horse List' })).toHaveAttribute(
      'href',
      '/stable'
    );
  });
});

describe('HorseDetailPage for a foal (Equoria-jaeot)', () => {
  // Owner ruling 2026-10-28 (Equoria-7dje4): the "Tonight's Care" block in the
  // middle of the page is gone; Groom Horse lives in Quick Actions, and for a
  // foal it opens today's activities. Old contract: the Care area held the
  // activity radios and a "Groom <name>" button.
  it("shows a four-day-old foal's age in days, her bond and Groom Horse in Quick Actions", async () => {
    servePage();
    renderPage();

    // Owner request 2026-10-28 (Equoria-2w4yo): the line under the name is gone,
    // so the age is said once, in Horse Details.
    expect(await screen.findByTestId('horse-age')).toHaveTextContent('4 days old');
    expect(screen.queryByTestId('horse-detail-age')).not.toBeInTheDocument();
    expect(await screen.findByTestId('horse-bond')).toHaveTextContent('15');

    expect(screen.queryByTestId('horse-care')).not.toBeInTheDocument();
    expect(screen.queryByText(/Tonight.s Care/)).not.toBeInTheDocument();
    const bar = screen.getByTestId('horse-action-bar');
    const groom = await within(bar).findByRole('button', { name: 'Groom Horse' });
    await waitFor(() => expect(groom).toBeEnabled());
    await userEvent.click(groom);
    expect(
      within(screen.getByTestId('groom-activity-picker')).getByRole('button', {
        name: 'Confidence Walk',
      })
    ).toBeInTheDocument();

    expect(screen.queryByText(/stress/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/0 days/)).not.toBeInTheDocument();
  });

  it('shows the 21-day grooming strip with Day N of 21 on the one horse page (Equoria-iwf1a)', async () => {
    servePage();
    renderPage();

    const strip = await screen.findByTestId('foal-grooming-strip');
    expect(await within(strip).findByText('Day 5 of 21')).toBeInTheDocument();
    expect(within(strip).getAllByRole('listitem')).toHaveLength(21);
  });

  it('shows the canonical activity and earned badges on a nine-day-old owner horse page', async () => {
    let releaseDevelopment = () => {};
    const pending = new Promise<void>((resolve) => {
      releaseDevelopment = resolve;
    });
    servePage({ ...foal, dateOfBirth: development.birthDate }, async () => {
      await pending;
      return HttpResponse.json({ success: true, data: development });
    });
    renderPage();

    try {
      expect(await screen.findByTestId('horse-age')).toHaveTextContent('1 year old (9 days)');
      expect(screen.getByRole('status', { name: 'Loading foal development' })).toBeVisible();
      expect(screen.queryByRole('meter', { name: 'Bond' })).not.toBeInTheDocument();
    } finally {
      releaseDevelopment();
    }
    const section = screen.getByRole('region', { name: 'Foal Development' });
    expect(await within(section).findByText('Hoof Handling with the groom')).toBeVisible();
    expect(screen.getByRole('meter', { name: 'Bond' })).toHaveAttribute('aria-valuenow', '27');
    expect(within(section).getByText('Bond 25')).toBeVisible();
    expect(within(section).queryByText('Bond 50')).not.toBeInTheDocument();
  });

  it('allows retrying a failed development read and then shows the successful empty state', async () => {
    let requestCount = 0;
    servePage(foal, () => {
      requestCount += 1;
      if (requestCount === 1) {
        return HttpResponse.json({ success: false, message: 'Internal failure' }, { status: 500 });
      }
      return HttpResponse.json({ success: true, data: emptyDevelopment(foal) });
    });
    renderPage();

    const section = await screen.findByRole('region', { name: 'Foal Development' });
    expect(await within(section).findByRole('alert')).toBeVisible();
    expect(screen.queryByRole('meter', { name: 'Bond' })).not.toBeInTheDocument();
    expect(within(section).queryByText('No groom activities recorded yet')).not.toBeInTheDocument();
    await userEvent.click(within(section).getByRole('button', { name: 'Try Again' }));
    expect(await within(section).findByText('No groom activities recorded yet')).toBeVisible();
    expect(within(section).getByText('No badges earned yet')).toBeVisible();
    expect(screen.getByRole('meter', { name: 'Bond' })).toHaveAttribute('aria-valuenow', '15');
  });

  it('refreshes bond, activity and the earned badge together after grooming', async () => {
    const ungroomed = { ...foal, bondScore: 22 };
    const empty = emptyDevelopment(ungroomed);
    const activity = {
      ...development.activityHistory[0],
      day: 4,
      activityType: 'confidenceWalk',
      description: 'Confidence Walk with the groom',
      timestamp: new Date().toISOString(),
    };
    let groomed = false;
    servePage(ungroomed, () =>
      HttpResponse.json({
        success: true,
        data: groomed
          ? {
              ...empty,
              bondScore: 27,
              activityHistory: [activity],
              completedMilestones: [{ id: 'bond-25', timestamp: activity.timestamp }],
            }
          : empty,
      })
    );
    const tendedCare: CareStatus = {
      ...openCare,
      bond: 27,
      groomedToday: true,
      canGroomToday: false,
      lastGroomedAt: activity.timestamp,
      refusal: { code: 'alreadyGroomedToday', message: 'Already groomed today.' },
      foal: {
        ...openCare.foal!,
        todaysActivity: { id: 'confidenceWalk', label: 'Confidence Walk' },
      },
    };
    server.use(
      http.get(careUrl, () =>
        HttpResponse.json({ success: true, data: groomed ? tendedCare : { ...openCare, bond: 22 } })
      ),
      http.post(`${careUrl}/groom`, async ({ request }) => {
        expect(await request.json()).toEqual({ activity: 'confidenceWalk' });
        groomed = true;
        return HttpResponse.json({ success: true, data: tendedCare });
      })
    );
    renderPage();

    const section = await screen.findByRole('region', { name: 'Foal Development' });
    expect(await within(section).findByText('No badges earned yet')).toBeVisible();
    expect(screen.getByRole('meter', { name: 'Bond' })).toHaveAttribute('aria-valuenow', '22');
    const groom = screen.getByRole('button', { name: 'Groom Horse' });
    await waitFor(() => expect(groom).toBeEnabled());
    await userEvent.click(groom);
    await userEvent.click(screen.getByRole('button', { name: 'Confidence Walk' }));

    expect(await within(section).findByText('Confidence Walk with the groom')).toBeVisible();
    expect(within(section).getByText('Bond 25')).toBeVisible();
    expect(screen.getByRole('meter', { name: 'Bond' })).toHaveAttribute('aria-valuenow', '27');
  });

  it('does not request foal development at 21 Eastern game days', async () => {
    let requestCount = 0;
    servePage({ ...foal, age: 3, dateOfBirth: birthDateDaysAgo(21) }, () => {
      requestCount += 1;
      return HttpResponse.json({ success: true, data: development });
    });
    renderPage();

    expect(await screen.findByTestId('horse-age')).toHaveTextContent('3 years old');
    expect(screen.getByRole('meter', { name: 'Bond' })).toHaveAttribute('aria-valuenow', '15');
    expect(screen.queryByRole('region', { name: 'Foal Development' })).not.toBeInTheDocument();
    expect(requestCount).toBe(0);
  });
});
