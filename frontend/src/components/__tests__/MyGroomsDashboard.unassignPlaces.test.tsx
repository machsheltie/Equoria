/**
 * MyGroomsDashboard — after an unassign, the Assign Groom window shows the place that came
 * free (Equoria-oiwo1). The window's numbers come with the groom list, so that list is read
 * again, not only the assignments the card counts.
 *
 * Real hooks and the real api-client; only the network is answered by MSW.
 */

import { describe, it, expect } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter } from '../../test/utils';
import { server } from '@/test/msw/server';
import MyGroomsDashboard from '../groom/MyGroomsDashboard';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const userId = 1;

const groom = {
  id: 10,
  name: 'Alice Thornton',
  starLevel: 'novice',
  personality: 'gentle',
  experience: 3,
  sessionRate: 15,
  isActive: true,
};

/** A groom with every place taken; an unassign frees one, on the server. */
function renderDashboard() {
  let assignments = Array.from({ length: 20 }, (_, i) => ({
    id: 500 + i,
    groomId: groom.id,
    foal: { id: 100 + i, name: `Horse ${i + 1}` },
    startDate: '2026-12-01T12:00:00Z',
    isActive: true,
  }));
  server.use(
    http.get(`${base}/api/v1/grooms/user/${userId}`, () =>
      HttpResponse.json({
        success: true,
        grooms: [
          {
            ...groom,
            currentAssignments: assignments.length,
            maxAssignments: 20,
            availableSlots: 20 - assignments.length,
          },
        ],
      })
    ),
    http.get(`${base}/api/v1/groom-assignments`, () =>
      HttpResponse.json({ success: true, data: { assignments } })
    ),
    http.get(`${base}/api/v1/groom-salaries/cost`, () =>
      HttpResponse.json({
        success: true,
        data: { totalWeeklyCost: 0, groomCount: 1, maxHorsesPerGroom: 20, breakdown: [] },
      })
    ),
    http.delete(`${base}/api/v1/groom-assignments/:id`, ({ params }) => {
      assignments = assignments.filter((row) => row.id !== Number(params.id));
      return HttpResponse.json({ success: true });
    })
  );
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={qc}>
      <BrowserRouter>
        <MyGroomsDashboard userId={userId} />
      </BrowserRouter>
    </QueryClientProvider>
  );
}

describe('MyGroomsDashboard — places after an unassign', () => {
  it('the groom who was full can be chosen for a horse right after one is taken off', async () => {
    const user = userEvent.setup();
    renderDashboard();

    const card = await screen.findByTestId('groom-card-10');
    const unassign = await within(card).findAllByRole('button', { name: 'Unassign Groom' });
    expect(within(card).getByRole('button', { name: 'Caring for 20 horses' })).toBeDisabled();

    await user.click(unassign[0]);
    await user.click(await within(card).findByRole('button', { name: 'Assign to Horse' }));
    await user.click(await screen.findByTestId('groom-assign-horse-option-1'));

    // The groom list may still be on its way when the window opens.
    expect(await screen.findByText('(19/20 assigned)')).toBeInTheDocument();
    const choice = screen.getByRole('radio', { name: /Alice Thornton/ });
    expect(choice).toBeEnabled();
    expect(choice).toHaveAccessibleName(/\b1 slots available/);
  }, 30000);
});
