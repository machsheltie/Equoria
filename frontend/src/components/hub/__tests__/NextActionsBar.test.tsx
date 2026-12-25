/**
 * NextActionsBar Component Tests
 *
 * Boundary-level tests (Equoria-fefh2.12): the bar renders against the REAL
 * `useNextActions` hook (real React Query + real `apiClient`) with the network
 * boundary stubbed by MSW (`server.use(...)`) — NOT a
 * `vi.mock('@/hooks/api/useNextActions')`. This exercises the real query-key,
 * the real `{ success, data: { actions } }` envelope unwrap (apiClient strips
 * `.data`, the hook reads `.actions ?? []`), and the loading→data / error
 * transitions end-to-end against the EXACT real wire shape produced by
 * `backend/modules/users/controllers/nextActionsController.mjs`
 * (`res.status(200).json({ success: true, data: { actions: topActions } })`).
 *
 * Per-test boundary control uses `server.use(...)` inline overrides so each
 * case observes the wire it needs (populated / empty / error / loading-delay).
 */

import React from 'react';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect } from 'vitest';
import { http, HttpResponse, delay } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter } from '@/test/utils';
import { server } from '@/test/msw/server';
import { NextActionsBar } from '../NextActionsBar';
import { nextActionsKeys, type NextAction } from '@/hooks/api/useNextActions';
import { userMessageFor } from '@/lib/http/userMessage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const nextActionsPath = `${base}/api/v1/next-actions`;

const blaze: NextAction = {
  type: 'visit-vet',
  priority: 1,
  horseId: 5,
  horseName: 'Blaze',
};

/**
 * Stub the next-actions network boundary with the REAL backend envelope
 * (`{ success, data: { actions } }`). The apiClient unwraps `.data`, the hook
 * reads `.actions`.
 */
function stubNextActions(actions: NextAction[]) {
  server.use(
    http.get(nextActionsPath, () => HttpResponse.json({ success: true, data: { actions } }))
  );
}

function renderBar() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const page = render(
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <NextActionsBar vetOnly />
      </BrowserRouter>
    </QueryClientProvider>
  );
  return { ...page, queryClient };
}

describe('NextActionsBar, the horses that need the vet', () => {
  it('says nothing while the read is on its way', async () => {
    server.use(
      http.get(nextActionsPath, async () => {
        await delay(100);
        return HttpResponse.json({ success: true, data: { actions: [blaze] } });
      })
    );

    const { container } = renderBar();
    expect(container).toBeEmptyDOMElement();
    expect(await screen.findByRole('link')).toHaveTextContent('Blaze');
  });

  it('says nothing when no horse needs the vet, whatever else the server suggests', async () => {
    stubNextActions([{ type: 'train', priority: 1, horseId: 1, horseName: 'Thunder' }]);

    const { container, queryClient } = renderBar();
    await waitFor(() =>
      expect(queryClient.getQueryState(nextActionsKeys.all)?.status).toBe('success')
    );
    expect(container).toBeEmptyDOMElement();
  });

  // Doctrine FRONTEND_ASYNC_STATE_DOCTRINE section 1: a failed read is not an empty one.
  it('shows a visible error with a working retry when the read fails', async () => {
    const SENTINEL = 'Failed to fetch next actions: connect ECONNRESET 10.0.0.7';
    server.use(
      http.get(nextActionsPath, () =>
        HttpResponse.json({ success: false, message: SENTINEL }, { status: 500 })
      )
    );

    renderBar();
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(userMessageFor({ statusCode: 500 }).message);
    expect(alert).not.toHaveTextContent('ECONNRESET');

    stubNextActions([blaze]);
    await userEvent.click(screen.getByRole('button', { name: /try again/i }));
    expect(await screen.findByRole('link')).toHaveTextContent('Blaze');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('refreshes the list every 60 seconds (Story 23.1 AC), and keeps it if one fails', async () => {
    stubNextActions([blaze]);
    const { queryClient } = renderBar();
    await screen.findByRole('link');

    const query = queryClient.getQueryCache().find({ queryKey: nextActionsKeys.all });
    expect(query?.observers[0]?.options.refetchInterval).toBe(60_000);

    server.use(http.get(nextActionsPath, () => HttpResponse.json({}, { status: 500 })));
    await act(async () => {
      await queryClient.refetchQueries({ queryKey: nextActionsKeys.all });
      // The page hears of it a moment later.
      await new Promise((done) => setTimeout(done, 0));
    });
    expect(queryClient.getQueryState(nextActionsKeys.all)?.status).toBe('error');
    expect(screen.getByRole('link')).toHaveTextContent('Blaze');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  // Owner ruling 2026-10-23 (q28). Old contract: "<Horse> needs veterinary care".
  it('names the bad health and leads to /vet, with that horse', async () => {
    stubNextActions([blaze]);

    renderBar();
    expect(await screen.findByText('Next Actions')).toBeInTheDocument();
    const link = screen.getByRole('link', {
      name: 'Blaze is in bad health and needs to be vetted',
    });
    expect(link).toHaveAttribute('href', '/vet?horseId=5');
  });

  // Stacey, 2026-12-23: nobody swipes through horses.
  it('names every one, "and fed" when hungry, never in a row that scrolls sideways', async () => {
    const sick = Array.from({ length: 12 }, (_, i) => ({
      type: 'visit-vet' as const,
      priority: i + 2,
      horseId: 100 + i,
      horseName: `Patient ${i + 1}`,
      metadata: { needsFeeding: i % 2 === 1 },
    }));
    stubNextActions([{ type: 'train', priority: 1, horseId: 1, horseName: 'Thunder' }, ...sick]);

    renderBar();
    for (const { horseId, horseName, metadata } of sick) {
      const name = `${horseName} is in bad health and needs to be vetted${metadata.needsFeeding ? ' and fed' : ''}`;
      const link = await screen.findByRole('link', { name });
      expect(link).toHaveAttribute('href', `/vet?horseId=${horseId}`);
      expect(link).toHaveTextContent(horseName);
      expect(link.closest('.overflow-x-auto')).toBeNull();
    }
    expect(screen.queryByText(/Thunder/)).not.toBeInTheDocument();
  });
});
