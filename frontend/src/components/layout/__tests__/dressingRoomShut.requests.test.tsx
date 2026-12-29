/**
 * Equoria-gjkrh: the profile answer says whether the dressing room is open, so no
 * page asks for the avatar catalog only to learn that.
 */

import type { ReactNode } from 'react';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { server } from '@/test/msw/server';
import { AuthProvider } from '@/contexts/AuthContext';
import { AvatarEntryLink } from '@/components/avatar/AvatarEntryLink';
import OnboardingPage from '@/pages/OnboardingPage';
import DashboardLayout from '../DashboardLayout';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

let queryClient: QueryClient;
let catalogAsks: number;

function player(avatarRoomOpen: boolean) {
  return {
    id: 'u-1',
    username: 'moonrider',
    email: 'rider@example.com',
    emailVerified: true,
    completedOnboarding: false,
    onboardingStep: 0,
    avatarRoomOpen,
  };
}

function serve(avatarRoomOpen: boolean) {
  server.use(
    http.get(`${base}/api/v1/auth/profile`, () =>
      HttpResponse.json({ data: { user: player(avatarRoomOpen) } })
    ),
    http.get(`${base}/api/v1/avatar/catalog`, () => {
      catalogAsks += 1;
      return HttpResponse.json({ data: { assetRevision: 'test', ready: false } });
    })
  );
}

beforeEach(() => {
  sessionStorage.clear();
  catalogAsks = 0;
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
});

afterEach(() => queryClient.clear());

const settled = async () => {
  await waitFor(() => expect(queryClient.getQueryData(['profile'])).toBeDefined());
  await new Promise((resolve) => setTimeout(resolve, 60));
  await waitFor(() => expect(queryClient.isFetching()).toBe(0));
};

function renderAt(path: string, routes: ReactNode) {
  render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <MemoryRouter initialEntries={[path]}>
          <Routes>{routes}</Routes>
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
}

const shell = (
  <Route element={<DashboardLayout />}>
    <Route path="/" element={<AvatarEntryLink />} />
  </Route>
);

describe('the dressing room, as the profile answer says (Equoria-gjkrh)', () => {
  it('asks for no catalog on a page while the room is shut', async () => {
    serve(false);
    renderAt('/', shell);
    await settled();
    await userEvent.click(screen.getByTestId('bottom-nav-home'));
    const menu = screen.getByRole('dialog', { name: 'Home' });
    expect(within(menu).queryByRole('link', { name: 'Avatar' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Dress your rider' })).not.toBeInTheDocument();
    expect(catalogAsks).toBe(0);
  });

  it('opens both ways in from the profile answer alone', async () => {
    serve(true);
    renderAt('/', shell);
    await settled();
    expect(screen.getByRole('link', { name: 'Dress your rider' })).toBeInTheDocument();
    await userEvent.click(screen.getByTestId('bottom-nav-home'));
    const menu = screen.getByRole('dialog', { name: 'Home' });
    expect(within(menu).getByRole('link', { name: 'Avatar' })).toBeInTheDocument();
    expect(catalogAsks).toBe(0);
  });

  it('asks for no catalog in first-time setup while the room is shut', async () => {
    serve(false);
    queryClient.setQueryData(['profile'], { user: player(false) });
    renderAt('/onboarding', <Route path="/onboarding" element={<OnboardingPage />} />);
    expect(await screen.findByText('Step 1 of 3')).toBeInTheDocument();
    await settled();
    expect(catalogAsks).toBe(0);
  });
});
