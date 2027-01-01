/**
 * MyGroomsDashboard — after a refused assign, the places shown are the server's again, and
 * the reason stays readable. When no answer came, nothing is read again, so reads that fail
 * too cannot replace the page and hide the reason (Equoria-oiwo1).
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

const row = (i: number) => ({
  id: 500 + i,
  groomId: groom.id,
  foal: { id: 100 + i, name: `Horse ${i + 1}` },
  startDate: '2026-12-01T12:00:00Z',
  isActive: true,
});

/** The server's side: what it holds now, and whether its reads still answer. */
function renderDashboard(held: number) {
  const game = { assignments: Array.from({ length: held }, (_, i) => row(i)), down: false };
  const read = (body: () => Record<string, unknown>) => () =>
    game.down ? HttpResponse.error() : HttpResponse.json({ success: true, ...body() });
  server.use(
    http.get(
      `${base}/api/v1/grooms/user/${userId}`,
      read(() => ({
        grooms: [
          {
            ...groom,
            currentAssignments: game.assignments.length,
            maxAssignments: 20,
            availableSlots: 20 - game.assignments.length,
          },
        ],
      }))
    ),
    http.get(
      `${base}/api/v1/groom-assignments`,
      read(() => ({ data: { assignments: game.assignments } }))
    ),
    http.get(
      `${base}/api/v1/groom-salaries/cost`,
      read(() => ({
        data: { totalWeeklyCost: 0, groomCount: 1, maxHorsesPerGroom: 20, breakdown: [] },
      }))
    )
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
  return game;
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 250));

async function pressAssign(user: ReturnType<typeof userEvent.setup>) {
  const card = await screen.findByTestId('groom-card-10');
  await user.click(within(card).getByRole('button', { name: 'Assign to Horse' }));
  await user.click(await screen.findByTestId('groom-assign-horse-option-1'));
  await user.click(await screen.findByRole('radio', { name: /Alice Thornton/ }));
  await user.click(screen.getByRole('button', { name: /^assign groom$/i }));
}

/** The window is back, reading the groom as full, with nothing left to press. */
async function expectFullWindow() {
  expect(await screen.findByText('(20/20 assigned)')).toBeInTheDocument();
  const dialog = screen.getByTestId('assign-groom-modal');
  const choice = within(dialog).getByRole('radio', { name: /Alice Thornton/ });
  expect(choice).toBeDisabled();
  // Still checked, but shut: it does not keep the gold chosen look.
  expect(choice.closest('label')).not.toHaveClass('border-[var(--gold-primary)]');
  expect(choice.closest('label')).toHaveClass('opacity-60');
  expect(within(dialog).getByRole('button', { name: /^assign groom$/i })).toBeDisabled();
  await settle();
  expect(dialog).toContainElement(document.activeElement as HTMLElement);
  expect(document.activeElement).not.toBeDisabled();
  return within(dialog);
}

describe('MyGroomsDashboard — places after a refused or unanswered assign', () => {
  it('a refused assign shows the groom as full, with the reason still there', async () => {
    const user = userEvent.setup();
    const game = renderDashboard(19);
    server.use(
      http.post(`${base}/api/v1/groom-assignments`, () => {
        game.assignments.push(row(19)); // taken from another window
        return HttpResponse.json(
          { success: false, message: 'full', code: 'groomAtCapacity', data: { maxAllowed: 20 } },
          { status: 400 }
        );
      })
    );

    await pressAssign(user);

    const dialog = await expectFullWindow();
    expect(dialog.getByRole('alert')).toHaveTextContent(/already cares for 20 horses/i);
  }, 30000);

  it.each([
    ['with no answer', () => HttpResponse.error()],
    ['answered 408', () => HttpResponse.json({ success: false }, { status: 408 })],
  ])(
    'an assign %s keeps the window and its reason when the lists cannot be read either',
    async (_name, answer) => {
      const user = userEvent.setup();
      const game = renderDashboard(19);
      server.use(
        http.post(`${base}/api/v1/groom-assignments`, () => {
          game.down = true;
          return answer();
        })
      );

      await pressAssign(user);
      await screen.findByRole('alert');
      await settle();

      expect(screen.getByTestId('assign-groom-modal')).toBeInTheDocument();
      expect(screen.getByRole('alert')).not.toBeEmptyDOMElement();
      expect(screen.queryByText("Couldn't load your grooms")).not.toBeInTheDocument();
    },
    30000
  );
});
