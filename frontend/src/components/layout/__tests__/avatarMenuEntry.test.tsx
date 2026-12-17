/**
 * HOME > Avatar (Equoria-e31ko.1, owner ruling Q-DESK-607): existing players find the
 * dressing room in the Home menu. The place appears only once the dressing room is
 * open, so a closed room never shows up as a dead menu entry.
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Route, Routes } from 'react-router';
import { server } from '../../../test/msw/server';
import { MemoryRouter, MockAuthProvider } from '../../../test/utils';
import DashboardLayout from '../DashboardLayout';
import { readyCatalog } from '../../avatar/__tests__/avatarFixture';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

let queryClient: QueryClient;

beforeEach(() => {
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
});

function renderShell(path = '/') {
  return render(
    <QueryClientProvider client={queryClient}>
      <MockAuthProvider>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route element={<DashboardLayout />}>
              <Route path="*" element={<div data-testid="shell-body">Body</div>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
}

function serveReady() {
  server.use(
    http.get(`${base}/api/v1/avatar/catalog`, () =>
      HttpResponse.json({ success: true, message: 'ok', data: readyCatalog })
    )
  );
}

describe('HOME > Avatar', () => {
  it('is not in the Home menu while the dressing room is closed', async () => {
    const user = userEvent.setup();
    renderShell('/');
    await waitFor(() => expect(queryClient.isFetching()).toBe(0));
    await user.click(screen.getByTestId('bottom-nav-home'));
    const dialog = screen.getByRole('dialog', { name: 'Home' });
    expect(within(dialog).queryByRole('link', { name: 'Avatar' })).not.toBeInTheDocument();
  });

  it('is in the Home menu, after Profile, once the dressing room is open', async () => {
    serveReady();
    const user = userEvent.setup();
    renderShell('/');
    await waitFor(() => expect(queryClient.isFetching()).toBe(0));
    await user.click(screen.getByTestId('bottom-nav-home'));
    const dialog = screen.getByRole('dialog', { name: 'Home' });
    const names = within(dialog)
      .getAllByRole('link')
      .map((link) => link.textContent);
    expect(names.slice(-2)).toEqual(['Profile', 'Avatar']);
    expect(within(dialog).getByRole('link', { name: 'Avatar' })).toHaveAttribute('href', '/avatar');
  });

  it('is marked as the current place on the dressing room page', async () => {
    serveReady();
    const user = userEvent.setup();
    renderShell('/avatar');
    await waitFor(() => expect(queryClient.isFetching()).toBe(0));
    await user.click(screen.getByTestId('bottom-nav-home'));
    const dialog = screen.getByRole('dialog', { name: 'Home' });
    expect(within(dialog).getByRole('link', { name: 'Avatar' })).toHaveAttribute(
      'aria-current',
      'page'
    );
  });
});
