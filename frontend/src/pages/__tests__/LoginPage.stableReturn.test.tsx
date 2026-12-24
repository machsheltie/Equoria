/**
 * Where a sign-in leads when it was asked for on the stable page (Equoria-7ho8q.6.9;
 * first Equoria-1sx3d.12). The page is at `/` now, and its old address still works.
 *
 * Real LoginPage, hooks and API client; MSW only at the HTTP boundary.
 */
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { server } from '@/test/msw/server';
import LoginPage from '../LoginPage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const player = (id: string) => ({
  id,
  username: id,
  email: `${id}@example.com`,
  emailVerified: true,
});

describe('signing in with a return address', () => {
  const signInFrom = async (from: string, next: string) => {
    localStorage.clear();
    sessionStorage.clear();
    sessionStorage.setItem('equoria:rosterOwner', 'playerA');
    server.use(
      http.get(`${base}/api/v1/auth/profile`, () =>
        HttpResponse.json({ message: 'Signed out' }, { status: 401 })
      ),
      http.post(`${base}/api/v1/auth/login`, () =>
        HttpResponse.json({ success: true, data: { status: 'authenticated', user: player(next) } })
      )
    );
    const went: string[] = [];
    const Seen = () => {
      const { pathname, search, hash: after } = useLocation();
      went.push(pathname + search + after);
      return null;
    };
    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <MemoryRouter initialEntries={[{ pathname: '/login', state: { from } }]}>
          <Seen />
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="*" element={<p>In the game</p>} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );
    const user = userEvent.setup();
    await user.type(screen.getByLabelText(/email/i), 'rider@example.com');
    await user.type(screen.getByLabelText(/^password/i), 'Password1!pass');
    await user.click(screen.getByRole('button', { name: /sign in|log ?in|enter/i }));
    await screen.findByText('In the game');
    return went.filter((address) => address !== '/login');
  };

  // The stable's address holds the last player's search and filters.
  it.each(['/?search=x', '/stable?search=x', '/stable/?search=x', '/#x', '/STABLE?search=x'])(
    'somebody else never goes to %s',
    async (from) => {
      expect(new Set(await signInFrom(from, 'playerB'))).toEqual(new Set(['/']));
    }
  );

  it.each(['/horses/5', '/horses/5?tab=care', '/stable', '/stables?x=1'])(
    'somebody else still goes to %s',
    async (from) => {
      expect(new Set(await signInFrom(from, 'playerB'))).toEqual(new Set([from]));
    }
  );

  it.each(['/?search=x', '/stable?search=x', '/#x'])(
    'the same player goes back to %s',
    async (from) => {
      expect(new Set(await signInFrom(from, 'playerA'))).toEqual(new Set([from]));
    }
  );
});
