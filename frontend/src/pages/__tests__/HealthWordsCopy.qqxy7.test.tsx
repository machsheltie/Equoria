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
import WorldHubPage from '../WorldHubPage';

function renderPage(page: React.ReactElement) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <MockAuthProvider>
        <MemoryRouter>{page}</MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
}

describe('health words on the Training Grounds and the World hub (Q-DESK-477)', () => {
  it('the Training Grounds panel says a horse in Bad health cannot train', async () => {
    renderPage(<TrainingPage />);
    const panel = await screen.findByRole('complementary');
    expect(panel).toHaveTextContent('Horses in Bad health cannot train — visit the Vet first');
    expect(panel.textContent).not.toMatch(/injur/i);
  });

  it('the Vet Clinic card says it keeps your horses healthy', () => {
    renderPage(<WorldHubPage />);
    const vet = screen.getByRole('link', { name: /vet clinic/i });
    expect(vet).toHaveTextContent(/keep your horses healthy/i);
    expect(vet.textContent).not.toMatch(/injur/i);
  });
});
