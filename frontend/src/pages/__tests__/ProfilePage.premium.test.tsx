/**
 * The member's Premium line on their own Profile (Equoria-hoawb.3). Real page, hooks and apiClient;
 * MSW only at the HTTP boundary.
 */
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect } from 'vitest';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from '@/test/utils';
import { server } from '@/test/msw/server';
import ProfilePage from '../ProfilePage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const user = { id: 7, username: 'Moonrise', email: 'm@example.com', role: 'user', money: 5 };
const endsAt = '2027-01-28T05:00:00.000Z';
const failed = 'Part of your profile could not be loaded.';

/** `answers` are given one after another; the last one stays. */
function renderPage(...answers: (object | null | 'failed')[]) {
  server.use(
    http.get(`${base}/api/v1/auth/profile`, () =>
      HttpResponse.json({ status: 'success', data: { user } })
    ),
    http.get(`${base}/api/v1/users/:id/activity`, () =>
      HttpResponse.json({ success: true, data: [] })
    ),
    http.get(`${base}/api/v1/premium`, () => {
      const answer = answers.length > 1 ? answers.shift() : answers[0];
      return answer === 'failed'
        ? HttpResponse.json({ success: false, message: 'RAW-SERVER-TEXT' }, { status: 500 })
        : HttpResponse.json({ success: true, data: { premium: answer } });
    })
  );
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/profile']}>
        <ProfilePage />
      </MemoryRouter>
    </QueryClientProvider>
  );
  return queryClient;
}

describe('the Premium line on Profile', () => {
  it('names the level, the end and the next tokens', async () => {
    renderPage({
      levelName: 'Moonlight',
      endsAt,
      nextTokens: { day: '2026-12-28T05:00:00.000Z', tokens: 4 },
    });
    const line = await screen.findByText(/Moonlight Premium/);
    expect(line).toHaveTextContent(
      /^Moonlight Premium, until January 28, 2027\. Your next 4 Premium Tokens arrive on December 28, 2026\.$/
    );
    expect(screen.getByTestId('profile-identity-panel')).toContainElement(line);
  });

  it('names no token day when none is left', async () => {
    renderPage({ levelName: 'Lantern', endsAt, nextTokens: null });
    expect(await screen.findByText(/Lantern Premium/)).toHaveTextContent(
      /^Lantern Premium, until January 28, 2027\.$/
    );
  });

  it('is not there for a player without Premium', async () => {
    const queryClient = renderPage(null);
    const panel = await screen.findByTestId('profile-identity-panel');
    await waitFor(() =>
      expect(queryClient.getQueryData(['premium', 'own'])).toEqual({ premium: null })
    );
    expect(panel).not.toHaveTextContent(/Premium/);
    expect(screen.queryByText(failed)).not.toBeInTheDocument();
  });

  it('says so when it could not be read, and reads it again', async () => {
    renderPage('failed', { levelName: 'Starlight', endsAt, nextTokens: null });
    expect(await screen.findByText(failed)).toBeInTheDocument();
    expect(screen.queryByText(/RAW-SERVER-TEXT/)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText(/Starlight Premium/)).toBeInTheDocument();
    expect(screen.queryByText(failed)).not.toBeInTheDocument();
  });

  const readAgain = (queryClient: QueryClient) =>
    act(() => queryClient.refetchQueries({ queryKey: ['premium', 'own'] }));

  it('says so when a later read fails after one that found no Premium', async () => {
    const queryClient = renderPage(null, 'failed', {
      levelName: 'Lantern',
      endsAt,
      nextTokens: null,
    });
    await waitFor(() =>
      expect(queryClient.getQueryData(['premium', 'own'])).toEqual({ premium: null })
    );
    await readAgain(queryClient);
    expect(await screen.findByText(failed)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText(/Lantern Premium/)).toBeInTheDocument();
    expect(screen.queryByText(failed)).not.toBeInTheDocument();
  });

  it('keeps the line it has when a later read fails', async () => {
    const queryClient = renderPage({ levelName: 'Lantern', endsAt, nextTokens: null }, 'failed');
    await screen.findByText(/Lantern Premium/);
    await readAgain(queryClient);
    expect(screen.getByText(/Lantern Premium/)).toBeInTheDocument();
    expect(screen.queryByText(failed)).not.toBeInTheDocument();
  });
});
