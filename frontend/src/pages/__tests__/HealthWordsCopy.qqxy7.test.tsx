/**
 * Health words, never injury wording (owner ruling Q-DESK-477, 2026-12-07,
 * Equoria-qqxy7). Equoria has no injury system: health is one of Excellent,
 * Very Good, Good, Fair or Bad, and a horse in Bad health cannot train or
 * compete. The Training Grounds panel and the World hub's Vet Clinic card
 * say so in those words. Real pages, providers and router; only the network
 * is stubbed by the shared test server.
 */

import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MockAuthProvider } from '@/test/utils';
import TrainingPage from '../TrainingPage';
import { http } from 'msw';
import { server } from '@/test/msw/server';
import { base, ok, serveSheet, sheet } from '@/components/training/grounds/__tests__/fixtures';
import WorldHubPage from '../WorldHubPage';

function renderPage(page: React.ReactElement, address = '/') {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <MockAuthProvider>
        <MemoryRouter initialEntries={[address]}>{page}</MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
}

describe('health words on the Training Grounds and the World hub (Q-DESK-477)', () => {
  // Equoria-dcpyc.12 (Q-DESK-1215 A): the page's rules box is gone; a horse in Bad health
  // is told so on its own side, in the server's words, with the way to the Vet.
  it('the Training Grounds says a horse in Bad health cannot train, and leads to the Vet', async () => {
    serveSheet(() =>
      sheet({
        group: 'ineligible',
        reasonKind: 'badHealth',
        reason: 'A horse in Bad health cannot train - visit the Vet',
      })
    );
    server.use(
      http.get(`${base}/api/v1/training-grounds`, () =>
        ok({
          counts: { ready: 0, trained: 0, noTrainer: 0, ineligible: 1 },
          total: 0,
          page: 1,
          totalPages: 1,
          horses: [],
        })
      )
    );
    renderPage(<TrainingPage />, '/training?horseId=1&group=ineligible');

    expect(
      await screen.findByText('A horse in Bad health cannot train - visit the Vet')
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'See the Vet' })).toHaveAttribute(
      'href',
      '/vet?horseId=1'
    );
    expect(screen.getByTestId('training-page').textContent).not.toMatch(/injur/i);
  });

  it('the Vet Clinic card says it keeps your horses healthy', () => {
    renderPage(<WorldHubPage />);
    const vet = screen.getByRole('link', { name: /vet clinic/i });
    expect(vet).toHaveTextContent(/keep your horses healthy/i);
    expect(vet.textContent).not.toMatch(/injur/i);
  });
});
