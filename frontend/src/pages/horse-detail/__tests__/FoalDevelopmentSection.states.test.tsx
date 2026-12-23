import React from 'react';
import { render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { describe, it, expect } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { server } from '../../../test/msw/server';
import { useFoalDevelopment } from '@/hooks/api/useBreeding';
import { userMessageFor } from '@/lib/http/userMessage';
import FoalDevelopmentSection from '../FoalDevelopmentSection';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const developmentUrl = `${base}/api/v1/foals/7/development`;

function Section() {
  return <FoalDevelopmentSection development={useFoalDevelopment(7)} />;
}

function renderSection() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <Section />
    </QueryClientProvider>
  );
}

describe('Foal Development states (Equoria-mz0at.6)', () => {
  it('announces what failed, once, under a heading', async () => {
    server.use(
      http.get(developmentUrl, () =>
        HttpResponse.json({ success: false, message: 'Internal failure' }, { status: 500 })
      )
    );
    renderSection();

    const alert = await screen.findByRole('alert');
    expect(
      within(alert).getByRole('heading', { name: 'Could not load foal development', level: 4 })
    ).toBeVisible();
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    // The page's danger notice with its icon, and the player-facing reason inside it.
    expect(alert).toHaveClass('horse-page-notice', 'horse-page-notice--danger');
    expect(alert.querySelector('svg.horse-page-notice__mark')).not.toBeNull();
    expect(
      within(alert).getByText(
        userMessageFor({ statusCode: 500, message: 'Internal failure' }).message
      )
    ).toBeVisible();
    expect(screen.getByRole('button', { name: 'Try Again' })).toBeVisible();
    expect(screen.queryByText('Internal failure')).not.toBeInTheDocument();
  });

  it('keeps the first-use marker and a heading when a foal has no history', async () => {
    server.use(http.get(developmentUrl, () => HttpResponse.json({ success: true, data: null })));
    renderSection();

    const empty = await screen.findByTestId('empty-state-first-use');
    expect(
      within(empty).getByRole('heading', { name: 'No groom activities recorded yet', level: 4 })
    ).toBeVisible();
    expect(within(empty).getByText('No badges earned yet')).toBeVisible();
  });
});
