/**
 * My Results stands at the top of the shows page (Equoria-7ho8q.6.9). The old Home's
 * card was the only standing link to it; Q-DESK-1117 B keeps the new stable page
 * without a word about results, so this link is the way there.
 */
import { expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MockAuthProvider, MemoryRouter } from '@/test/utils';
import { server } from '@/test/msw/server';
import CompetitionBrowserPage from '../CompetitionBrowserPage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

it.each(['/competitions', '/competitions?tab=conformation', '/competitions?tab=parades'])(
  'links to My Results from %s, also when the shows cannot be read',
  async (address) => {
    server.use(
      http.get(`${base}/api/v1/competition*`, () =>
        HttpResponse.json({ message: 'No' }, { status: 500 })
      )
    );
    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <MockAuthProvider>
          <MemoryRouter initialEntries={[address]}>
            <CompetitionBrowserPage />
          </MemoryRouter>
        </MockAuthProvider>
      </QueryClientProvider>
    );
    const header = within(await screen.findByTestId('page-header'));
    expect(header.getByRole('link', { name: 'My Results' })).toHaveAttribute(
      'href',
      '/competition-results'
    );
  }
);
