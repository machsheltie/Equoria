/**
 * A retired horse refused for staff says why (Equoria-70gu6).
 *
 * The staff assign endpoints refuse a retired horse (21 and over, not in foal)
 * with 400 { code: 'horseRetired' }. userMessageFor's 4xx copy ("Please check the
 * highlighted fields") is no answer to that refusal, so each assign surface names
 * the code. Real components, hooks and api-client; only the network is stubbed
 * (MSW), like the other staff-assign failure tests.
 */

import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter } from '../../test/utils';
import type { Groom } from '@/lib/api-client';
import { server } from '@/test/msw/server';
import MyRidersDashboard from '../rider/MyRidersDashboard';
import MyTrainersDashboard from '../trainer/MyTrainersDashboard';
import AssignGroomModal from '../groom/AssignGroomModal';
import RiderPickerModal from '@/pages/horse-detail/RiderPickerModal';
import { useUserRiders, type Rider } from '@/hooks/api/useRiders';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const RETIRED = /retired horses \(21 and over\) cannot be given a new groom, rider or trainer/i;
const retiredRefusal = () =>
  HttpResponse.json(
    { success: false, message: 'RAW-SERVER-TEXT', code: 'horseRetired' },
    { status: 400 }
  );

const rider = {
  id: 501,
  name: 'Ada Vane',
  firstName: 'Ada',
  lastName: 'Vane',
  skillLevel: 'experienced',
  personality: 'methodical',
  experience: 300,
  level: 3,
  weeklyRate: 120,
  careerWeeks: 20,
  totalWins: 4,
  totalCompetitions: 12,
  prestige: 30,
  isActive: true,
  retired: false,
  assignedHorseId: null,
  bio: 'Steady in the saddle.',
  hiredDate: '2026-01-01T00:00:00Z',
};

const trainer = {
  id: 10,
  firstName: 'Alice',
  lastName: 'Thornton',
  name: 'Alice Thornton',
  starLevel: 'expert',
  personality: 'focused',
  speciality: 'Dressage',
  sessionRate: 150,
  experience: 8,
  level: 5,
  careerWeeks: 12,
  retired: false,
};

const groom: Groom = {
  id: 1,
  name: 'Sarah Johnson',
  personality: 'gentle',
  experience: 8,
  sessionRate: 100,
  isActive: true,
  availableSlots: 2,
  currentAssignments: 2,
  maxAssignments: 4,
};

const queryClient = () =>
  new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });

describe('a retired horse refused for staff (Equoria-70gu6)', () => {
  it('the rider dashboard names the refusal', async () => {
    server.use(
      http.get(`${base}/api/v1/riders/user/:userId`, () => HttpResponse.json([rider])),
      http.get(`${base}/api/v1/riders/assignments`, () => HttpResponse.json([])),
      http.post(`${base}/api/v1/riders/assignments`, retiredRefusal)
    );
    const user = userEvent.setup();
    render(
      <QueryClientProvider client={queryClient()}>
        <BrowserRouter>
          <MyRidersDashboard userId="user-70gu6" onBrowseMarketplace={() => {}} />
        </BrowserRouter>
      </QueryClientProvider>
    );

    await user.click(await screen.findByTestId('assign-button-501'));
    await user.click(await screen.findByRole('button', { name: /storm runner/i }));

    expect(await screen.findByText(RETIRED)).toBeInTheDocument();
    expect(screen.queryByText(/RAW-SERVER-TEXT/)).not.toBeInTheDocument();
  });

  it('the trainer dashboard names the refusal', async () => {
    server.use(
      http.get(`${base}/api/v1/trainers/user/user-70gu6`, () =>
        HttpResponse.json({ success: true, data: [trainer] })
      ),
      http.get(`${base}/api/v1/trainers/assignments`, () =>
        HttpResponse.json({ success: true, data: [] })
      ),
      http.get(`${base}/api/v1/horses`, () =>
        HttpResponse.json({
          success: true,
          data: [{ id: 1, name: 'Test Horse', breed: 'Thoroughbred', age: 5 }],
        })
      ),
      http.post(`${base}/api/v1/trainers/assignments`, retiredRefusal)
    );
    const user = userEvent.setup();
    render(
      <QueryClientProvider client={queryClient()}>
        <BrowserRouter>
          <MyTrainersDashboard userId="user-70gu6" />
        </BrowserRouter>
      </QueryClientProvider>
    );

    await user.click(await screen.findByTestId('assign-button-10'));
    await user.click(await screen.findByRole('button', { name: /test horse/i }));

    expect(await screen.findByText(RETIRED)).toBeInTheDocument();
    expect(screen.queryByText(/RAW-SERVER-TEXT/)).not.toBeInTheDocument();
  });

  it('the groom assignment dialog names the refusal', async () => {
    server.use(http.post(`${base}/api/v1/groom-assignments`, retiredRefusal));
    const user = userEvent.setup();
    render(
      <QueryClientProvider client={queryClient()}>
        <AssignGroomModal
          isOpen
          onClose={() => {}}
          horseId={1}
          horseName="Thunder"
          availableGrooms={[groom]}
        />
      </QueryClientProvider>
    );
    await user.click(screen.getByRole('radio', { name: /sarah johnson/i }));
    await user.click(screen.getByRole('button', { name: /^assign groom$/i }));

    const modal = within(screen.getByTestId('assign-groom-modal'));
    expect(await modal.findByRole('alert')).toHaveTextContent(RETIRED);
  });

  it('the horse page rider picker names the refusal', async () => {
    server.use(http.post(`${base}/api/v1/riders/assignments`, retiredRefusal));
    const user = userEvent.setup();
    render(
      <QueryClientProvider client={queryClient()}>
        <BrowserRouter>
          <RiderPickerModal
            isOpen
            onClose={() => {}}
            horseId={1}
            horseName="Thunder"
            riders={[rider as unknown as Rider]}
            isLoading={false}
          />
        </BrowserRouter>
      </QueryClientProvider>
    );

    await user.click(screen.getByText('Ada Vane'));

    expect(await screen.findByText(RETIRED)).toBeInTheDocument();
    expect(screen.queryByText(/RAW-SERVER-TEXT/)).not.toBeInTheDocument();
  });
});

/** Equoria-sriba: no assign surface answers a refusal with "check the highlighted fields". */
describe('every other refused assignment says what is wrong (Equoria-sriba)', () => {
  const refuse = (path: string, code?: string) =>
    http.post(`${base}/api/v1/${path}`, () =>
      HttpResponse.json(
        {
          success: false,
          message: 'RAW-SERVER-TEXT',
          code,
          // As the server does: a capacity refusal carries the limit it enforced.
          data: code?.endsWith('AtCapacity') ? { maxAllowed: 20 } : null,
        },
        { status: 400 }
      )
    );
  const inApp = (node: React.ReactNode) =>
    render(
      <QueryClientProvider client={queryClient()}>
        <BrowserRouter>{node}</BrowserRouter>
      </QueryClientProvider>
    );
  const expectWords = async (words: RegExp) => {
    expect(await screen.findByText(words)).toBeInTheDocument();
    expect(screen.queryByText(/highlighted|RAW-SERVER-TEXT/i)).not.toBeInTheDocument();
  };

  it.each([
    ['riderAtCapacity', /already rides 20 horses/i],
    ['horseTooYoung', /too young for a rider/i],
    ['alreadyOnHorse', /already assigned to this horse/i],
    [undefined, /pairing didn't go through/i],
  ])('the rider dashboard, refusal %s', async (code, words) => {
    server.use(
      http.get(`${base}/api/v1/riders/user/:userId`, () => HttpResponse.json([rider])),
      http.get(`${base}/api/v1/riders/assignments`, () => HttpResponse.json([])),
      refuse('riders/assignments', code)
    );
    const user = userEvent.setup();
    inApp(<MyRidersDashboard userId="user-70gu6" onBrowseMarketplace={() => {}} />);
    await user.click(await screen.findByTestId('assign-button-501'));
    await user.click(await screen.findByRole('button', { name: /storm runner/i }));
    await expectWords(words);
  });

  it('the horse page rider picker', async () => {
    server.use(refuse('riders/assignments', 'riderAtCapacity'));
    const user = userEvent.setup();
    inApp(
      <RiderPickerModal
        isOpen
        onClose={() => {}}
        horseId={1}
        horseName="Thunder"
        riders={[rider as unknown as Rider]}
        isLoading={false}
      />
    );
    await user.click(screen.getByText('Ada Vane'));
    await expectWords(/already rides 20 horses/i);
  });

  it.each([
    ['groomAtCapacity', /already cares for 20 horses/i],
    ['alreadyOnHorse', /already assigned to this horse/i],
    [undefined, /pairing didn't go through/i],
  ])('the groom dialog, refusal %s', async (code, words) => {
    server.use(refuse('groom-assignments', code));
    const user = userEvent.setup();
    inApp(
      <AssignGroomModal
        isOpen
        onClose={() => {}}
        horseId={1}
        horseName="Thunder"
        availableGrooms={[groom]}
      />
    );
    await user.click(screen.getByRole('radio', { name: /sarah johnson/i }));
    await user.click(screen.getByRole('button', { name: /^assign groom$/i }));
    await expectWords(words);
  });
});

/** The picker, reading the riders the way the horse page does. */
const RiderPicker = () => {
  const { data, isLoading, refetch } = useUserRiders('user-8ohk0');
  return (
    <RiderPickerModal
      isOpen
      onClose={() => {}}
      horseId={1}
      horseName="Thunder"
      riders={data}
      isLoading={isLoading}
      onRetry={() => void refetch()}
    />
  );
};

describe('the rider picker without riders to show (Equoria-8ohk0)', () => {
  const ridersUrl = `${base}/api/v1/riders/user/user-8ohk0`;
  const renderPicker = () =>
    render(
      <QueryClientProvider client={queryClient()}>
        <BrowserRouter>
          <RiderPicker />
        </BrowserRouter>
      </QueryClientProvider>
    );

  it('a failed read says so, never "none hired", and Try Again reads them again', async () => {
    let calls = 0;
    server.use(
      http.get(ridersUrl, () => {
        calls += 1;
        return calls === 1
          ? HttpResponse.json({ message: 'RAW-SERVER-TEXT' }, { status: 500 })
          : HttpResponse.json([rider]);
      })
    );
    const user = userEvent.setup();
    renderPicker();

    expect(await screen.findByRole('alert')).toHaveTextContent('Your riders could not be loaded.');
    expect(screen.queryByText('No riders hired yet.')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /marketplace/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/RAW-SERVER-TEXT/)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Try Again' }));
    expect(await screen.findByText('Ada Vane')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
  });

  it('a player with no riders still reads that none are hired', async () => {
    server.use(http.get(ridersUrl, () => HttpResponse.json([])));
    renderPicker();

    expect(await screen.findByText('No riders hired yet.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Browse Rider Marketplace' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Try Again' })).not.toBeInTheDocument();
  });
});
