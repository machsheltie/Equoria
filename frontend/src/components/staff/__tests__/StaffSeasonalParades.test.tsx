/**
 * The Parades of a month's theme in the Steward's Office (Equoria-ni6lx; Q-DESK-968 B, 524,
 * 801). Before that ruling this file tested a form that opened one Parade at a time by hand
 * (option A); Stacey chose B, so the Head Admin now sets how many, which disciplines and the
 * fee on the theme, and the game opens them.
 *
 * The real seasonal page, hooks and apiClient; MSW stubs only the HTTP boundary. Today is
 * faked to 10 December 2026 (Eastern).
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { server } from '@/test/msw/server';
import StaffSeasonal from '../StaffSeasonal';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const ADMIN = `${base}/api/v1/admin/weekly-tasks`;
const saddle = { itemId: 'starlitSaddle', name: 'Starlit Saddle', category: 'saddle' };

interface Parades {
  disciplines: string[];
  entryFee: number | null;
  openedAt: string | null;
}
const none: Parades = { disciplines: [], entryFee: null, openedAt: null };

const themeOf = (monthKey: string, status: 'draft' | 'published', parades: Parades) => ({
  monthKey,
  name: 'Frost Fair',
  story: null,
  status,
  publishedAt: status === 'published' ? '2026-11-20T15:00:00.000Z' : null,
  items: [saddle],
  parades,
  weeks: [],
});

const ok = (data: unknown) => HttpResponse.json({ success: true, data });

describe('the Parades of a month’s theme', () => {
  let themes: Record<string, ReturnType<typeof themeOf>>;
  let saves: Record<string, unknown>[];
  let refusal: { status: number; code: string } | null;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-10T15:00:00Z'));
    themes = {
      '2026-12': themeOf('2026-12', 'published', none),
      '2027-01': themeOf('2027-01', 'draft', none),
    };
    saves = [];
    refusal = null;
    server.use(
      http.get(`${ADMIN}/options`, () => ok({ taskKinds: [], pieces: [saddle] })),
      http.get(`${ADMIN}/themes/:monthKey`, ({ params }) => {
        const theme = themes[params.monthKey as string];
        return theme
          ? ok(theme)
          : HttpResponse.json({ success: false, data: { code: 'noTheme' } }, { status: 404 });
      }),
      http.put(`${ADMIN}/themes/:monthKey`, async ({ request, params }) => {
        const body = (await request.json()) as { name: string; parades?: Partial<Parades> };
        saves.push(body);
        if (refusal) {
          return HttpResponse.json(
            { success: false, message: 'RAW-SERVER-TEXT leak', data: { code: refusal.code } },
            { status: refusal.status }
          );
        }
        const monthKey = params.monthKey as string;
        const theme = themes[monthKey];
        themes[monthKey] = {
          ...theme,
          name: body.name,
          parades: { ...theme.parades, ...body.parades },
        };
        return ok(themes[monthKey]);
      })
    );
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  async function openMonth(month: RegExp) {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    const onCheckinRequired = vi.fn();
    render(
      <QueryClientProvider client={queryClient}>
        <StaffSeasonal onCheckinRequired={onCheckinRequired} />
      </QueryClientProvider>
    );
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await user.click(await screen.findByRole('button', { name: month }));
    await screen.findByLabelText('Theme name');
    return { user, onCheckinRequired };
  }

  const addParade = async (user: ReturnType<typeof userEvent.setup>, discipline: string) => {
    await user.click(screen.getByRole('button', { name: 'Add a Parade' }));
    const choices = screen.getAllByLabelText(/^Parade \d+ discipline$/);
    await user.selectOptions(choices[choices.length - 1], discipline);
  };
  const feeField = () => screen.getByLabelText('Entry fee for each Parade (EQ)');
  const saveButton = () => screen.getByRole('button', { name: 'Save theme' });

  it('saves how many, which disciplines and the fee with the theme, before it is published', async () => {
    const { user } = await openMonth(/January 2027/);
    expect(screen.getByText('No Parades are set for this month.')).toBeInTheDocument();
    expect(screen.getByText(/on the 1st of the month, once the theme is published/)).toBeVisible();

    await addParade(user, 'Dressage');
    await addParade(user, 'Racing');
    await addParade(user, 'Dressage');
    // The game suggests no fee, and will not save the Parades without one.
    expect(feeField()).toHaveValue(null);
    expect(saveButton()).toBeDisabled();
    await user.type(feeField(), '40');
    // Publishing uses what is saved, so unsaved Parades are saved first.
    expect(screen.getByRole('button', { name: 'Publish theme' })).toBeDisabled();
    expect(screen.getByText('Save the theme’s Parades before you publish it.')).toBeInTheDocument();
    await user.click(saveButton());

    await waitFor(() =>
      expect(saves).toEqual([
        {
          name: 'Frost Fair',
          story: null,
          itemIds: ['starlitSaddle'],
          parades: { disciplines: ['Dressage', 'Racing', 'Dressage'], entryFee: 40 },
        },
      ])
    );
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Publish theme' })).toBeEnabled()
    );
    expect(screen.getAllByLabelText(/^Parade \d+ discipline$/)).toHaveLength(3);
  });

  it('removes a Parade, and a name-only save leaves the Parades out', async () => {
    themes['2027-01'].parades = { ...none, disciplines: ['Dressage', 'Racing'], entryFee: 0 };
    const { user } = await openMonth(/January 2027/);
    expect(feeField()).toHaveValue(0);
    await user.type(screen.getByLabelText('Theme name'), 's');
    await user.click(saveButton());
    await waitFor(() => expect(saves).toHaveLength(1));
    expect(saves[0]).not.toHaveProperty('parades');

    await waitFor(() => expect(screen.getByLabelText('Theme name')).toHaveValue('Frost Fairs'));
    await user.click(screen.getByRole('button', { name: 'Remove Parade 1' }));
    await user.click(saveButton());
    await waitFor(() => expect(saves).toHaveLength(2));
    expect(saves[1].parades).toEqual({ disciplines: ['Racing'], entryFee: 0 });

    await user.click(await screen.findByRole('button', { name: 'Remove Parade 1' }));
    await user.click(saveButton());
    await waitFor(() => expect(saves).toHaveLength(3));
    expect(saves[2].parades).toEqual({ disciplines: [], entryFee: null });
  });

  it('will not save a Parade with no discipline, or a fee over 100,000', async () => {
    const { user } = await openMonth(/January 2027/);
    await user.click(screen.getByRole('button', { name: 'Add a Parade' }));
    await user.type(feeField(), '5');
    expect(saveButton()).toBeDisabled();
    await user.selectOptions(screen.getByLabelText('Parade 1 discipline'), 'Dressage');
    expect(saveButton()).toBeEnabled();
    await user.clear(feeField());
    await user.type(feeField(), '100001');
    expect(screen.getByText('Enter a whole number from 0 to 100,000.')).toBeInTheDocument();
    expect(saveButton()).toBeDisabled();
  });

  it('says when they open in a month that has started', async () => {
    const { user } = await openMonth(/December 2026/);
    expect(screen.getByText(/they open as soon as you save them/)).toBeInTheDocument();
    await addParade(user, 'Racing');
    await user.type(feeField(), '10');
    await user.click(saveButton());
    await waitFor(() =>
      expect(saves[0].parades).toEqual({ disciplines: ['Racing'], entryFee: 10 })
    );
  });

  it('shows Parades that have opened as fixed', async () => {
    themes['2026-12'].parades = {
      disciplines: ['Dressage', 'Racing'],
      entryFee: 1500,
      openedAt: '2026-12-01T05:04:00.000Z',
    };
    await openMonth(/December 2026/);
    expect(
      screen.getByText(/Parades of December 2026 have opened, so they can no longer be changed/)
    ).toBeInTheDocument();
    const list = screen.getByRole('list', { name: 'Parades' });
    expect(
      within(list)
        .getAllByRole('listitem')
        .map((item) => item.textContent)
    ).toEqual(['Dressage', 'Racing']);
    expect(screen.getByText('Entry fee: 1,500 EQ')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add a Parade' })).not.toBeInTheDocument();
  });

  it('explains Parades that opened meanwhile, in the office’s own words', async () => {
    refusal = { status: 409, code: 'paradesOpened' };
    const { user } = await openMonth(/December 2026/);
    await addParade(user, 'Racing');
    await user.type(feeField(), '10');
    await user.click(saveButton());
    expect(
      await screen.findByText('This month’s Parades have opened, so they can no longer be changed.')
    ).toBeInTheDocument();
    expect(screen.queryByText(/RAW-SERVER-TEXT|paradesOpened/)).not.toBeInTheDocument();
  });

  it('asks for the staff check-in when it has lapsed', async () => {
    server.use(
      http.put(`${ADMIN}/themes/:monthKey`, () =>
        HttpResponse.json(
          { success: false, code: 'staffCheckinRequired', message: 'RAW-SERVER-TEXT leak' },
          { status: 403 }
        )
      )
    );
    const { user, onCheckinRequired } = await openMonth(/January 2027/);
    await user.click(saveButton());
    await waitFor(() => expect(onCheckinRequired).toHaveBeenCalled());
  });
});
