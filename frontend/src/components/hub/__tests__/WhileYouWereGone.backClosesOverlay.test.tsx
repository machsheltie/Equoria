/**
 * WhileYouWereGone — Back closes the overlay where the player is and records
 * the visit like every other dismissal (Equoria-j37s6, owner ruling Q-DESK-843 A).
 * Same arrangement as WhileYouWereGone.lastVisit.test.tsx.
 */
import React from 'react';
import { render, screen, waitFor, act } from '@testing-library/react';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, MockAuthProvider, defaultMockUser } from '@/test/utils';
import { server } from '@/test/msw/server';
import { WhileYouWereGone } from '../WhileYouWereGone';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const scopedKey = `equoria-last-visit:${defaultMockUser.id}`;
const fiveHoursAgo = new Date(Date.now() - 5 * 60 * 60 * 1000).toISOString();

const entryMarked = () =>
  Boolean((window.history.state as Record<string, unknown> | null)?.equoriaDialogEntry);

describe('WhileYouWereGone — Back closes the overlay first', () => {
  beforeEach(() => {
    localStorage.clear();
    server.use(
      http.get(`${base}/api/v1/while-you-were-gone`, () =>
        HttpResponse.json({
          success: true,
          data: { items: [], since: fiveHoursAgo, hasMore: false },
        })
      )
    );
  });
  afterEach(() => {
    localStorage.clear();
    window.history.replaceState({}, '', '/');
  });

  it('Back closes it, marks the visit seen, and the page stays put', async () => {
    window.history.replaceState(null, '', '/horses/5?tab=genetics');
    localStorage.setItem(scopedKey, fiveHoursAgo);
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={queryClient}>
        <MockAuthProvider>
          <BrowserRouter>
            <WhileYouWereGone />
          </BrowserRouter>
        </MockAuthProvider>
      </QueryClientProvider>
    );
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    await waitFor(() => expect(entryMarked()).toBe(true));

    await act(async () => {
      window.history.back();
      await new Promise((r) => setTimeout(r, 30));
    });

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(window.location.pathname + window.location.search).toBe('/horses/5?tab=genetics');
    expect(localStorage.getItem(scopedKey)).not.toBe(fiveHoursAgo);
  });
});
