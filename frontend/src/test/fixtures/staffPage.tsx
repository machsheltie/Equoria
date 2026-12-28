/** The Staff page test's setup: the page with real providers, and MSW answers shaped like the backend's. */

import { render } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import StaffPage from '@/pages/StaffPage';
import { MockAuthProvider } from '@/test/utils';
import { server } from '@/test/msw/server';

export const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
export const weekEndsAt = '2031-03-09T05:00:00.000Z';

export function renderPage() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <MockAuthProvider>
        <MemoryRouter>
          <StaffPage />
        </MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
}

export const groom = (id: number, name: string) => ({
  id,
  name,
  starLevel: 'intermediate',
  personality: 'gentle',
  experience: 3,
  sessionRate: 15,
  isActive: true,
});

export interface Line {
  weeklyFee: number;
  owed?: number;
  owedDue?: number;
  amountDue?: number;
  paidThisWeek?: boolean;
  canAfford?: boolean;
  feeUnpaid?: boolean;
  lastDayToPay?: string;
}

const payLine = ({
  weeklyFee,
  owed = 0,
  owedDue,
  amountDue,
  paidThisWeek = false,
  canAfford = true,
  feeUnpaid = false,
  lastDayToPay,
}: Line) => ({
  weeklyFee,
  owed,
  owedDue: owedDue ?? (paidThisWeek ? 0 : owed),
  amountDue: amountDue ?? weeklyFee + (paidThisWeek ? 0 : owed),
  paidThisWeek,
  canAfford,
  feeUnpaid,
  lastDayToPay,
});

export const groomPay = (groomId: number, line: Line) => ({ groomId, ...payLine(line) });
export const riderPay = (riderId: number, line: Line) => ({ riderId, ...payLine(line) });

export const rider = {
  id: 5,
  name: 'Mara Quill',
  firstName: 'Mara',
  lastName: 'Quill',
  skillLevel: 'rookie',
  weeklyRate: 200,
};

export const trainer = {
  id: 7,
  name: 'Tomas Reed',
  firstName: 'Tomas',
  lastName: 'Reed',
  starLevel: 'novice',
  speciality: 'dressage',
  sessionRate: 150,
};

export function serveStaff({
  grooms = [] as unknown[],
  groomLines = [] as unknown[],
  riders = [] as unknown[],
  riderLines = [] as unknown[],
  trainers = [] as unknown[],
} = {}) {
  server.use(
    http.get(`${base}/api/v1/grooms/user/:userId`, () =>
      HttpResponse.json({ success: true, grooms })
    ),
    http.get(`${base}/api/v1/groom-salaries/pay-status`, () =>
      HttpResponse.json({ success: true, data: { weekEndsAt, money: 1000, grooms: groomLines } })
    ),
    http.get(`${base}/api/v1/riders/pay-status`, () =>
      HttpResponse.json({ success: true, data: { weekEndsAt, money: 1000, riders: riderLines } })
    ),
    http.get(`${base}/api/v1/riders/user/:userId`, () => HttpResponse.json(riders)),
    http.get(`${base}/api/v1/trainers/user/:userId`, () => HttpResponse.json(trainers))
  );
}
