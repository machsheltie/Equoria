/**
 * Equoria-gjkrh: the emailed link is sent once, also under React's development
 * double run, and entering the game asks for no profile it has just read.
 */

import { StrictMode } from 'react';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { http, HttpResponse, delay } from 'msw';
import { server } from '@/test/msw/server';
import { AuthProvider } from '@/contexts/AuthContext';
import VerifyEmailPage from '../VerifyEmailPage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const player = { id: 'u-1', username: 'moonrider', email: 'rider@example.com' };

let queryClient: QueryClient;
let verified: boolean;
let sends: number;
let reads: number;

/** `slowAfter`: how long a profile read takes once the link is confirmed. */
function serve(slowAfter = 0) {
  server.use(
    http.get(`${base}/api/v1/auth/profile`, async () => {
      reads += 1;
      const emailVerified = verified;
      if (emailVerified && slowAfter) await delay(slowAfter);
      return HttpResponse.json({ data: { user: { ...player, emailVerified } } });
    }),
    http.get(`${base}/api/v1/auth/verify-email`, () => {
      sends += 1;
      if (sends > 1) {
        return HttpResponse.json(
          { success: false, message: 'This token has already been used' },
          { status: 400 }
        );
      }
      verified = true;
      return HttpResponse.json({ success: true, data: { verified: true, user: player } });
    })
  );
}

beforeEach(() => {
  verified = false;
  sends = 0;
  reads = 0;
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
});

afterEach(() => queryClient.clear());

const aMoment = () => new Promise((resolve) => setTimeout(resolve, 80));
const enter = () => screen.findByRole('button', { name: /enter the realm|continue to home/i });

function renderLink() {
  render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <MemoryRouter initialEntries={['/verify-email?token=abc']}>
            <Routes>
              <Route path="/verify-email" element={<VerifyEmailPage />} />
              <Route path="/" element={<div>Stable page</div>} />
            </Routes>
          </MemoryRouter>
        </AuthProvider>
      </QueryClientProvider>
    </StrictMode>
  );
}

describe('the emailed link (Equoria-gjkrh)', () => {
  it('is sent once and the page says the email is confirmed', async () => {
    serve();
    renderLink();
    await enter();
    await aMoment();
    expect(screen.getByRole('heading', { name: /verified/i })).toBeInTheDocument();
    expect(sends).toBe(1);
  });

  it('lets a player with no wizard waiting in without reading the profile she already has', async () => {
    serve();
    renderLink();
    await enter();
    await aMoment();
    await waitFor(() => expect(queryClient.isFetching()).toBe(0));
    const readBefore = reads;

    await userEvent.click(await enter());

    expect(await screen.findByText('Stable page')).toBeInTheDocument();
    await aMoment();
    expect(reads).toBe(readBefore);
  });

  it('waits for a profile read already on its way instead of asking twice', async () => {
    serve(300);
    renderLink();
    const button = await screen.findByRole('button', { name: /enter the realm/i });
    await waitFor(() => expect(queryClient.isFetching({ queryKey: ['profile'] })).toBe(1));
    await aMoment();
    const readBefore = reads;

    await userEvent.click(button);

    expect(await screen.findByText('Stable page')).toBeInTheDocument();
    expect(reads).toBe(readBefore);
  });
});
