/**
 * StaffSeasonalParades: the Head Admin opens a Parade of the current month's event
 * (Equoria-ni6lx; Q-DESK-487, 524, 801). The real hook over the real apiClient; MSW stubs
 * only the HTTP boundary. The office shows its own words for a refusal, never the server's.
 */

import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { server } from '@/test/msw/server';
import { StaffSeasonalParades } from '../StaffSeasonalParades';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const PARADE = `${base}/api/v1/admin/shows/event-parade`;

function renderForm() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const onCheckinRequired = vi.fn();
  render(
    <QueryClientProvider client={queryClient}>
      <StaffSeasonalParades monthKey="2026-12" onCheckinRequired={onCheckinRequired} />
    </QueryClientProvider>
  );
  return { user: userEvent.setup(), onCheckinRequired };
}

async function fill(user: ReturnType<typeof userEvent.setup>, fee = '40') {
  await user.type(screen.getByTestId('event-parade-name'), 'Midwinter Lantern Parade');
  await user.selectOptions(screen.getByTestId('event-parade-discipline'), 'Dressage');
  const feeField = screen.getByTestId('event-parade-fee');
  await user.clear(feeField);
  await user.type(feeField, fee);
}

describe('StaffSeasonalParades', () => {
  it('opens a Parade with the fee the Head Admin set and says it is open', async () => {
    let sent: Record<string, unknown> | null = null;
    server.use(
      http.post(PARADE, async ({ request }) => {
        sent = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json(
          {
            success: true,
            data: {
              show: {
                id: 5,
                name: 'Midwinter Lantern Parade',
                discipline: 'Dressage',
                entryFee: 40,
                runDate: '2026-12-17T00:00:00Z',
              },
            },
          },
          { status: 201 }
        );
      })
    );
    const { user } = renderForm();
    expect(screen.getByTestId('event-parade-submit')).toBeDisabled();
    await fill(user);
    await user.click(screen.getByTestId('event-parade-submit'));

    expect(await screen.findByText('Midwinter Lantern Parade is open.')).toBeInTheDocument();
    expect(sent).toEqual({
      name: 'Midwinter Lantern Parade',
      discipline: 'Dressage',
      entryFee: 40,
    });
    // Ready for the next Parade of the month.
    expect(screen.getByTestId('event-parade-name')).toHaveValue('');
  });

  it('sends a chosen level', async () => {
    let sent: Record<string, unknown> | null = null;
    server.use(
      http.post(PARADE, async ({ request }) => {
        sent = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({ success: true, data: { show: { id: 6 } } }, { status: 201 });
      })
    );
    const { user } = renderForm();
    await fill(user, '0');
    await user.selectOptions(screen.getByTestId('event-parade-level'), '4');
    await user.click(screen.getByTestId('event-parade-submit'));
    await screen.findByText('Midwinter Lantern Parade is open.');
    expect(sent).toMatchObject({ level: 4, entryFee: 0 });
  });

  it('explains a month whose theme is not published, in the office’s own words', async () => {
    server.use(
      http.post(PARADE, () =>
        HttpResponse.json(
          { success: false, code: 'themeNotPublished', message: 'RAW-SERVER-TEXT leak' },
          { status: 409 }
        )
      )
    );
    const { user } = renderForm();
    await fill(user);
    await user.click(screen.getByTestId('event-parade-submit'));
    expect(
      await screen.findByText(/theme is not published, so it opens no Parades/)
    ).toBeInTheDocument();
    expect(screen.queryByText(/RAW-SERVER-TEXT/)).not.toBeInTheDocument();
  });

  it('asks for the staff check-in when it has lapsed', async () => {
    server.use(
      http.post(PARADE, () =>
        HttpResponse.json(
          { success: false, code: 'staffCheckinRequired', message: 'RAW-SERVER-TEXT leak' },
          { status: 403 }
        )
      )
    );
    const { user, onCheckinRequired } = renderForm();
    await fill(user);
    await user.click(screen.getByTestId('event-parade-submit'));
    await screen.findByRole('alert');
    expect(onCheckinRequired).toHaveBeenCalled();
  });

  it('names the fee in EQ', () => {
    renderForm();
    expect(screen.getByLabelText('Entry fee (EQ)')).toBeInTheDocument();
  });

  it('will not send a fee over 100,000', async () => {
    const { user } = renderForm();
    await fill(user, '100001');
    expect(screen.getByTestId('event-parade-submit')).toBeDisabled();
    expect(screen.getByText('Enter a whole number from 0 to 100,000.')).toBeInTheDocument();
  });
});
