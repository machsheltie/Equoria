/**
 * The new-name box of a steward's rename stops at the limit of the name it changes: 40 characters
 * for a horse, 100 for a show (Equoria-g8g7t).
 *
 * The real hooks over the real apiClient; MSW stubs the HTTP boundary.
 */

import { describe, it, expect } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { server } from '@/test/msw/server';
import StaffRenames from '../StaffRenames';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const content = `${base}/api/v1/staff/content`;

describe('the new-name box', () => {
  it.each([
    ['horse', 'A horse', 'Horse number', 40],
    ['show', 'A show', 'Show number', 100],
  ])('for a %s stops at its limit', async (kind, heading, numberLabel, max) => {
    server.use(
      http.get(`${content}/${kind}s/5`, () =>
        HttpResponse.json({ id: 5, name: 'Old Name', ownerUsername: null, hostUsername: null })
      )
    );
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    const user = userEvent.setup();
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <StaffRenames onCheckinRequired={() => undefined} />
        </MemoryRouter>
      </QueryClientProvider>
    );
    const area = screen.getByText(heading).parentElement as HTMLElement;
    await user.type(within(area).getByLabelText(numberLabel), '5');
    await user.click(within(area).getByRole('button', { name: `Find ${kind}` }));
    await within(area).findByText('Old Name');
    const box = within(area).getByLabelText(/New name/);
    await user.click(box);
    await user.paste('n'.repeat(max + 1));
    expect(box).toHaveValue('n'.repeat(max));
  });
});

describe('the new username box (Equoria-usyx5)', () => {
  it('stops at 30, the longest username there is', async () => {
    const client = new QueryClient();
    const user = userEvent.setup();
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <StaffRenames onCheckinRequired={() => undefined} />
        </MemoryRouter>
      </QueryClientProvider>
    );
    const box = screen.getByLabelText(/New username/);
    await user.click(box);
    await user.paste('n'.repeat(31));
    expect(box).toHaveValue('n'.repeat(30));
  });
});
