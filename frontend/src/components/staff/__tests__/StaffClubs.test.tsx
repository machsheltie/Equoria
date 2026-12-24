/**
 * StaffClubs: the Owner creates a club in the Steward's Office (Equoria-nsgsk, owner ruling
 * chat-1224-club-founding, 2026-12-24). The form used to be the players' on the Clubs page.
 *
 * The real hooks over the real apiClient; MSW stubs the HTTP boundary.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { MemoryRouter, MockAuthProvider, Routes, Route } from '@/test/utils';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { server } from '@/test/msw/server';
import StewardsOfficePage from '@/pages/StewardsOfficePage';
import StewardGate from '../StewardGate';
import StaffClubs from '../StaffClubs';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const STAFF = `${base}/api/v1/staff`;
const CLUBS = `${STAFF}/clubs`;

let queryClient: QueryClient;
beforeEach(() => {
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
});

function renderIt(onCheckinRequired = () => undefined) {
  render(
    <QueryClientProvider client={queryClient}>
      <StaffClubs onCheckinRequired={onCheckinRequired} />
    </QueryClientProvider>
  );
  return userEvent.setup();
}

const box = (name: string) => screen.getByRole('textbox', { name });
const createButton = () => screen.getByRole('button', { name: 'Create club' });

async function fillIn(user: ReturnType<typeof userEvent.setup>) {
  await user.type(box('Club name'), ' Night Riders ');
  await user.selectOptions(screen.getByRole('combobox', { name: 'Type' }), 'Breed');
  await user.type(box('Category'), 'Morgan');
  await user.type(box('Description'), 'We ride at night.');
}

describe('StaffClubs', () => {
  it('creates the club, says so, and empties the form', async () => {
    let sent: unknown = null;
    server.use(
      http.post(CLUBS, async ({ request }) => {
        sent = await request.json();
        return HttpResponse.json({
          success: true,
          data: { club: { id: 7, ...(sent as object) } },
        });
      })
    );
    const user = renderIt();
    expect(createButton()).toBeDisabled();
    await fillIn(user);
    await user.click(createButton());

    expect(await screen.findByRole('status')).toHaveTextContent(
      'Night Riders is open. Players can join it now, and its first President vote opens on the next 1st of the month.'
    );
    expect(sent).toEqual({
      name: 'Night Riders',
      type: 'breed',
      category: 'Morgan',
      description: 'We ride at night.',
    });
    expect(box('Club name')).toHaveValue('');
    expect(box('Category')).toHaveValue('');
    expect(box('Description')).toHaveValue('');
  });

  it('a refused club creation says why and keeps the form as typed', async () => {
    server.use(
      http.post(CLUBS, () =>
        HttpResponse.json({ success: false, message: 'RAW-SERVER-TEXT leak' }, { status: 409 })
      )
    );
    const user = renderIt();
    await fillIn(user);
    await user.click(createButton());

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'A club with that name already exists. Choose another name.'
    );
    expect(screen.queryByText(/RAW-SERVER-TEXT/)).not.toBeInTheDocument();
    expect(box('Club name')).toHaveValue(' Night Riders ');
    expect(box('Category')).toHaveValue('Morgan');
    expect(box('Description')).toHaveValue('We ride at night.');
  });

  it('stops each box at the length the server takes', () => {
    renderIt();
    expect(box('Club name')).toHaveAttribute('maxlength', '100');
    expect(box('Category')).toHaveAttribute('maxlength', '50');
    expect(box('Description')).toHaveAttribute('maxlength', '500');
  });

  it('hands a lapsed check-in back to the office', async () => {
    server.use(
      http.post(CLUBS, () =>
        HttpResponse.json({ success: false, code: 'staffCheckinRequired' }, { status: 403 })
      )
    );
    const onCheckinRequired = vi.fn();
    const user = renderIt(onCheckinRequired);
    await fillIn(user);
    await user.click(createButton());
    await waitFor(() => expect(onCheckinRequired).toHaveBeenCalled());
  });
});

describe("the Steward's Office", () => {
  const renderOffice = (role: string, capabilities: string[]) => {
    server.use(
      http.get(`${STAFF}/me`, () => HttpResponse.json({ role, capabilities, trusted: true }))
    );
    render(
      <QueryClientProvider client={queryClient}>
        <MockAuthProvider userOverrides={{ id: 'staff-1', username: 'Steward' } as never}>
          <MemoryRouter initialEntries={['/steward']}>
            <Routes>
              <Route
                path="/steward"
                element={
                  <StewardGate>
                    <StewardsOfficePage />
                  </StewardGate>
                }
              />
            </Routes>
          </MemoryRouter>
        </MockAuthProvider>
      </QueryClientProvider>
    );
  };

  it('has the Clubs area for the account that may create clubs', async () => {
    renderOffice('owner', ['clubs.create']);
    expect(await screen.findByRole('heading', { name: 'Clubs' })).toBeInTheDocument();
  });

  it.each([
    ['an admin', 'admin'],
    ['a moderator', 'moderator'],
  ])('never shows %s the Clubs area', async (_who, role) => {
    renderOffice(role, ['report.review']);
    expect(
      await screen.findByRole('heading', { name: "The Steward's Office", level: 1 })
    ).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Clubs' })).toBeNull();
  });
});
