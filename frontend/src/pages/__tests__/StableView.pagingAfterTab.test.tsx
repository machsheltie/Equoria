/**
 * Next goes to the next page after switching category (Equoria-t1vz2, STA-04)
 *
 * The page number was shared by every category tab. On page 4 of All, the
 * Mares tab (3 pages) clamped its DISPLAY to page 1 but Next stepped from the
 * stored page 4, landing on page 3 and skipping page 2. Switching category now
 * starts at page 1, and Previous/Next step from the page shown.
 *
 * Real StableView, real hooks and API client; MSW only at the HTTP boundary.
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import React from 'react';
import { server } from '@/test/msw/server';
import StableView from '../StableView';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

// 36 mares + 12 stallions: All has 4 pages of 12, Mares has 3.
const horses = Array.from({ length: 48 }, (_, i) => ({
  id: i + 1,
  name: `Horse ${i + 1}`,
  sex: i < 36 ? 'Mare' : 'Stallion',
  age: 6,
  ageYears: 6,
  healthStatus: 'Good',
  displayedHealth: 'Good',
}));

function renderPage(roster = horses) {
  server.use(
    http.get(`${base}/api/v1/horses`, ({ request }) => {
      const nextPage = new URL(request.url).searchParams.get('cursor') === 'page-2';
      const hasMore = !nextPage && roster.length > 200;
      return HttpResponse.json({
        success: true,
        data: nextPage ? roster.slice(200) : roster.slice(0, 200),
        pageInfo: { hasMore, nextCursor: hasMore ? 'page-2' : null },
      });
    })
  );
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <StableView />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe('StableView — paging after a category switch (Equoria-t1vz2)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('Next from the first page of Mares shows page 2, not page 3', async () => {
    const user = userEvent.setup();
    renderPage();
    const allPanel = await screen.findByRole('tabpanel');
    await within(allPanel).findByText(/Page 1 of 4/);

    await user.click(within(allPanel).getByRole('button', { name: '4' }));
    expect(within(screen.getByRole('tabpanel')).getByText(/Page 4 of 4/)).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: /mares/i }));
    const maresPanel = screen.getByRole('tabpanel');
    expect(within(maresPanel).getByText(/Page 1 of 3/)).toBeInTheDocument();

    await user.click(within(maresPanel).getByRole('button', { name: 'Next' }));
    expect(within(screen.getByRole('tabpanel')).getByText(/Page 2 of 3/)).toBeInTheDocument();
  });

  it('searches horses beyond the first server page and combines the search with its tab', async () => {
    const user = userEvent.setup();
    const largeStable = [
      ...horses,
      ...Array.from({ length: 166 }, (_, index) => ({
        ...horses[47],
        id: index + 49,
        name: `Horse ${index + 49}`,
      })),
    ];
    renderPage(largeStable);
    const panel = await screen.findByRole('tabpanel');
    await within(panel).findByText(/Page 1 of 18/);
    await user.click(within(panel).getByRole('button', { name: '18' }));
    expect(within(panel).getByText(/Page 18 of 18/)).toBeInTheDocument();

    const search = screen.getByRole('searchbox', { name: 'Search horses' });
    await user.type(search, '  hOrSe 203  ');
    expect(within(panel).getByText('Horse 203')).toBeInTheDocument();
    expect(within(panel).queryByText('Horse 214')).not.toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Mares' }));
    expect(screen.getByText('No horses match your search')).toBeInTheDocument();
    screen.getByRole('button', { name: 'Clear search' }).focus();
    await user.keyboard('{Enter}');
    expect(search).toHaveValue('');
    expect(search).toHaveFocus();
    expect(within(screen.getByRole('tabpanel')).getByText('Horse 1')).toBeInTheDocument();
  });

  it('announces matching and empty search results in the same status region', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Horse 1');

    const status = screen.getByRole('status');
    const search = screen.getByRole('searchbox', { name: 'Search horses' });
    await user.type(search, 'Horse 48');
    expect(screen.getByRole('status')).toBe(status);
    expect(status).toHaveTextContent('1 horse found');
    expect(search).toHaveFocus();

    await user.type(search, '9');
    expect(screen.getByRole('status')).toBe(status);
    expect(status).toHaveTextContent('0 horses found');
    expect(search).toHaveFocus();
  });

  it('matches canonically equivalent name spellings without changing the displayed name', async () => {
    const user = userEvent.setup();
    const name = 'Lune\u0301';
    renderPage([{ ...horses[0], name }, horses[1]]);
    await screen.findByText(name);

    await user.type(screen.getByRole('searchbox', { name: 'Search horses' }), 'Lun\u00e9');
    expect(screen.getByText(name)).toBeInTheDocument();
    expect(screen.queryByText('Horse 2')).not.toBeInTheDocument();
  });

  it('matches an exact Greek prefix regardless of sigma position or case', async () => {
    const user = userEvent.setup();
    const name = 'ΔΙΟΣΚΟΥΡΟΣ';
    renderPage([{ ...horses[0], name }, horses[1]]);
    await screen.findByText(name);

    const search = screen.getByRole('searchbox', { name: 'Search horses' });
    await user.type(search, 'ΔΙΟΣ');
    expect(screen.getByText(name)).toBeInTheDocument();
    await user.clear(search);
    await user.type(search, 'διος');
    expect(screen.getByText(name)).toBeInTheDocument();
  });

  it('matches case expansions while preserving distinct letters', async () => {
    const user = userEvent.setup();
    const names = ['Straße', 'STRAẞE', 'Işık', 'Isik', 'ϴεσσαλία'];
    renderPage(names.map((name, index) => ({ ...horses[index], name })));
    await screen.findByText('Straße');
    const search = screen.getByRole('searchbox', { name: 'Search horses' });

    await user.type(search, 'STRASSE');
    expect(screen.getByText('Straße')).toBeInTheDocument();
    expect(screen.getByText('STRAẞE')).toBeInTheDocument();

    await user.clear(search);
    await user.type(search, 'IK');
    expect(screen.getByText('Isik')).toBeInTheDocument();
    expect(screen.queryByText('Işık')).not.toBeInTheDocument();

    await user.clear(search);
    await user.type(search, 'θεσ');
    expect(screen.getByText('ϴεσσαλία')).toBeInTheDocument();
  });

  it('keeps the roster usable after pasting a very large search', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Horse 1');
    const search = screen.getByRole('searchbox', { name: 'Search horses' });
    await user.click(search);
    await user.paste('x'.repeat(100_000));

    expect(screen.getByRole('status')).toHaveTextContent('0 horses found');
    await user.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(search).toHaveFocus();
    expect(screen.getByText('Horse 1')).toBeInTheDocument();
  });

  it('treats search punctuation as literal text', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Horse 1');

    await user.type(screen.getByRole('searchbox', { name: 'Search horses' }), '.*');
    expect(screen.getByText('No horses match your search')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('0 horses found');
  });

  it('sorts the whole result before paging and returns to page one', async () => {
    const user = userEvent.setup();
    renderPage();
    const panel = await screen.findByRole('tabpanel');
    await within(panel).findByText(/Page 1 of 4/);
    await user.click(within(panel).getByRole('button', { name: '4' }));

    await user.selectOptions(screen.getByRole('combobox', { name: 'Sort horses' }), 'name-desc');
    expect(within(panel).getByText(/Page 1 of 4/)).toBeInTheDocument();
    expect(within(panel).getByText('Horse 48')).toBeInTheDocument();
    expect(within(panel).queryByText('Horse 36')).not.toBeInTheDocument();
  });
});
