/**
 * The Conformation tab sits on the night page (Equoria-cao7n): none of the light-page
 * gray, white or amber colors, which were unreadable on it, and the game's gold button.
 * Contrast itself is measured in a browser; this test has no stylesheet.
 */

import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { delay, http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { server } from '@/test/msw/server';
import { MockAuthProvider } from '@/test/utils';
import ConformationShowsPanel from '../ConformationShowsPanel';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const lightPageColor = /(^|[\s:])(text|bg|border|divide)-(gray|white|amber)\b/;

const show = {
  id: 101,
  name: 'Moonlit Conformation Classic',
  discipline: 'Conformation',
  date: '2026-10-12T00:00:00Z',
  entryFee: 250,
  prizePool: 0,
  status: 'open',
  showType: 'conformation',
};

const renderPanel = (shows: unknown[] | 'fails' | 'waits') => {
  server.use(
    http.get(`${base}/api/v1/competition`, async () => {
      if (shows === 'waits') await delay('infinite');
      if (shows === 'fails') return HttpResponse.json({ success: false }, { status: 500 });
      return HttpResponse.json({ success: true, data: shows });
    })
  );
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MockAuthProvider>
        <ConformationShowsPanel />
      </MockAuthProvider>
    </QueryClientProvider>
  );
};

const lightColored = (root: HTMLElement) =>
  [root, ...root.querySelectorAll('*')]
    .map((el) => el.getAttribute('class') ?? '')
    .filter((names) => lightPageColor.test(names));

describe('Conformation tab colors on the night page (Equoria-cao7n)', () => {
  it('uses no light-page color with shows listed', async () => {
    const { container } = renderPanel([show]);
    await screen.findByTestId(`conformation-show-row-${show.id}`);
    expect(lightColored(container)).toEqual([]);
  });

  it('uses no light-page color with no show open', async () => {
    const { container } = renderPanel([]);
    await screen.findByTestId('conformation-empty-state');
    expect(lightColored(container)).toEqual([]);
  });

  it('uses no light-page color when the shows did not load', async () => {
    const { container } = renderPanel('fails');
    await screen.findByRole('alert');
    expect(lightColored(container)).toEqual([]);
  });

  it('uses no light-page color while the shows load', () => {
    const { container } = renderPanel('waits');
    screen.getByRole('status', { name: 'Loading conformation shows' });
    expect(lightColored(container)).toEqual([]);
  });
});
