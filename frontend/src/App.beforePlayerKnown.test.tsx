/**
 * While the server has not yet said who is signed in, a page asks for nothing of any
 * player's (Equoria-111ea): the first answer to such a question could be another's.
 *
 * The real App at each address that is drawn without a player; MSW answers the network.
 */

import { afterEach, beforeEach, expect, it } from 'vitest';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import App from './App';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

let asked: string[] = [];
let answerProfile = () => {};
const record = ({ request }: { request: Request }) => {
  asked.push(`${request.method} ${new URL(request.url).pathname}`);
};

beforeEach(() => {
  asked = [];
  const answered = new Promise<void>((resolve) => (answerProfile = resolve));
  const refused = () => HttpResponse.json({ success: false }, { status: 401 });
  server.use(
    http.get(`${base}/api/v1/auth/profile`, async () => {
      await answered;
      return refused();
    }),
    http.post(`${base}/api/v1/auth/refresh-token`, refused),
    http.get(`${base}/api/v1/auth/verification-status`, refused),
    http.get(`${base}/api/v1/auth/email-change/confirm`, () =>
      HttpResponse.json({ success: false }, { status: 400 })
    )
  );
  server.events.on('request:start', record);
});

afterEach(async () => {
  answerProfile();
  await waitFor(() => expect(asked).toContain('POST /api/v1/auth/refresh-token'));
  cleanup();
  server.events.removeListener('request:start', record);
  window.history.replaceState(null, '', '/');
});

it.each([
  ['/', []],
  ['/stable', []],
  ['/steward', []],
  ['/login', []],
  ['/register', []],
  ['/verify-email', []],
  ['/forgot-password', []],
  ['/reset-password?token=x', []],
  ['/support', []],
  ['/legal', []],
  ['/terms', []],
  ['/privacy', []],
  ['/no-such-page', []],
  // The emailed link works without a player and answers for the link alone.
  ['/confirm-email-change?token=x', ['GET /api/v1/auth/email-change/confirm']],
])(
  '%s',
  async (path, alsoAsked) => {
    window.history.replaceState(null, '', path);
    render(<App />);
    // The page's own code is loaded on demand.
    await waitFor(() => expect(screen.queryByRole('status', { name: 'Loading' })).toBeNull(), {
      timeout: 20_000,
    });
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 100)));
    expect(asked.sort()).toEqual(['GET /api/v1/auth/profile', ...alsoAsked].sort());
  },
  30_000
);
