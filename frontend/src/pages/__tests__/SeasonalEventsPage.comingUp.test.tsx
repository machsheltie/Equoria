/**
 * The Seasonal Events page's "Coming up" strip (Equoria-y82j8, owner ruling Q-DESK-906 A).
 *
 * As SeasonalEventsPage.test.tsx: the real page, hooks, query cache and apiClient; only the
 * HTTP transport is stubbed, with the shape backend/app/queries/seasonalComingUpQuery.mjs sends.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from '@/test/utils';
import { server } from '@/test/msw/server';
import SeasonalEventsPage from '../SeasonalEventsPage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const comingUpPath = `${base}/api/v1/seasonal-coming-up`;

const everything = {
  today: '2027-01-05',
  themeName: 'Winter Court',
  themeEndsOn: '2027-01-31',
  showDays: ['2027-01-08', '2027-01-12'],
  weekEndsOn: '2027-01-10',
};

const answer = (data: unknown) =>
  HttpResponse.json({ success: true, message: 'Coming up retrieved', data });
const serveComingUp = (overrides: Partial<typeof everything> | Record<string, unknown> = {}) =>
  server.use(http.get(comingUpPath, () => answer({ ...everything, ...overrides })));

/** This week's tasks: `weekKey` is its Monday; null for a week with none. */
function serveWeek(weekKey: string | null, themeName = 'Winter Court') {
  const week = weekKey && {
    weekKey,
    themeName,
    tasks: [{ position: 1, label: 'Train a horse', count: 0, target: 1, done: false }],
    doneCount: 0,
    unlockCount: 4,
    unlocked: false,
    reward: { name: 'Snowflake Saddle Pad', description: null },
    claimed: false,
    claimClosesAt: '2027-01-18T05:00:00.000Z',
    claimOpen: true,
  };
  server.use(
    http.get(`${base}/api/v1/weekly-tasks`, ({ request }) => {
      const earlier = new URL(request.url).searchParams.has('weekKey');
      return HttpResponse.json({
        success: true,
        message: 'Weekly tasks retrieved',
        data: {
          available: !earlier && week !== null,
          weekKey: weekKey ?? '2027-01-04',
          previousWeekKey: '2026-12-21',
          week: earlier ? null : week,
        },
      });
    })
  );
}

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/seasonal-events']}>
        <SeasonalEventsPage />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

const lines = async () =>
  within(await screen.findByRole('region', { name: 'Coming up' }))
    .getAllByRole('listitem')
    .map((line) => line.textContent);

beforeEach(() => serveWeek('2027-01-04'));
afterEach(() => vi.unstubAllEnvs());

describe('Seasonal Events: Coming up', () => {
  it('writes the theme, the next two Parade nights and the end of the week', async () => {
    serveComingUp();
    renderPage();
    expect(await lines()).toEqual([
      'Winter Court is in season until January 31.',
      'The next Parade nights are January 8 and January 12.',
      'This week’s tasks end Sunday, January 10, at midnight Eastern.',
    ]);
    expect(screen.getByTestId('seasonal-coming-up').textContent).not.toMatch(/\d{4}-\d{2}/);
  });

  it('writes the last day of the month and of the week as tonight', async () => {
    serveComingUp({ today: '2027-01-31', showDays: [], weekEndsOn: '2027-01-31' });
    renderPage();
    expect(await lines()).toEqual([
      'Winter Court is in season until midnight Eastern tonight.',
      'This week’s tasks end at midnight Eastern tonight.',
    ]);
  });

  it.each([
    ['one night', ['2027-01-08'], 'The next Parade night is January 8.'],
    ['today only', ['2027-01-05'], 'A Parade night is today.'],
    [
      'today and another',
      ['2027-01-05', '2027-01-12'],
      'A Parade night is today. The next Parade night is January 12.',
    ],
  ])('writes the Parade nights: %s', async (_case, showDays, text) => {
    serveComingUp({ themeName: null, themeEndsOn: null, showDays, weekEndsOn: null });
    renderPage();
    expect(await lines()).toEqual([text]);
  });

  // Equoria-hmm14.4 (Q-DESK-981 A).
  it.each(['Pacific/Kiritimati', 'Pacific/Pago_Pago'])(
    'names the month’s material after the Parade nights, in a browser set to %s',
    async (zone) => {
      vi.stubEnv('TZ', zone);
      serveComingUp({ today: '2027-01-01', materialName: 'Starlight Silver' });
      renderPage();
      expect((await lines())[2]).toBe(
        'January’s material is Starlight Silver. Place in a theme Parade to bring some home.'
      );
      cleanup();
    }
  );

  it('leaves the material out when no Parade gives it', async () => {
    serveComingUp({ materialName: null });
    renderPage();
    expect(await lines()).toHaveLength(3);
    expect(screen.getByTestId('seasonal-coming-up')).not.toHaveTextContent(/material/);
  });

  it('shows no strip when nothing is coming up', async () => {
    let answered = false;
    server.use(
      http.get(comingUpPath, () => {
        answered = true;
        return answer({
          ...everything,
          themeName: null,
          themeEndsOn: null,
          showDays: [],
          weekEndsOn: null,
        });
      })
    );
    renderPage();
    expect(await screen.findByText('Train a horse')).toBeInTheDocument();
    expect(answered).toBe(true);
    expect(screen.queryByText('Coming up')).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('keeps the tasks when the strip cannot be read, and Try Again reads it', async () => {
    let calls = 0;
    server.use(
      http.get(comingUpPath, () => {
        calls += 1;
        return calls === 1
          ? HttpResponse.json({ success: false, message: 'boom detail' }, { status: 500 })
          : answer(everything);
      })
    );
    renderPage();
    const failed = await screen.findByTestId('seasonal-coming-up-error');
    expect(within(failed).getByText('What is coming up could not be read.')).toBeInTheDocument();
    expect(screen.queryByText(/boom detail/)).not.toBeInTheDocument();
    expect(await screen.findByText('Train a horse')).toBeInTheDocument();

    await userEvent.setup().click(within(failed).getByRole('button', { name: 'Try Again' }));
    expect(await lines()).toHaveLength(3);
    expect(screen.queryByTestId('seasonal-coming-up-error')).not.toBeInTheDocument();
  });

  it.each(['Pacific/Kiritimati', 'Pacific/Pago_Pago', 'UTC'])(
    'writes the same dates in a browser set to %s',
    async (zone) => {
      vi.stubEnv('TZ', zone);
      expect(new Intl.DateTimeFormat().resolvedOptions().timeZone).toBe(zone);
      serveComingUp();
      renderPage();
      expect(await lines()).toEqual([
        'Winter Court is in season until January 31.',
        'The next Parade nights are January 8 and January 12.',
        'This week’s tasks end Sunday, January 10, at midnight Eastern.',
      ]);
      cleanup();
    }
  );

  it('says a week that began last month still belongs to that month’s theme', async () => {
    serveWeek('2026-12-28', 'Winter Lights');
    serveComingUp({ today: '2027-01-01', showDays: [], weekEndsOn: '2027-01-03' });
    renderPage();
    expect(
      await screen.findByText(
        'This week still belongs to Winter Lights. Finish four of the week’s five tasks and a piece of its tack is yours.'
      )
    ).toBeInTheDocument();
    expect(screen.queryByText(/Winter Lights is in season/)).not.toBeInTheDocument();
    expect((await lines())[0]).toBe('Winter Court is in season until January 31.');
  });

  it('never says the month has no theme while the strip names it', async () => {
    serveWeek(null);
    serveComingUp({ weekEndsOn: null });
    renderPage();
    expect(await screen.findByText('No tasks this week')).toBeInTheDocument();
    expect(screen.queryByText('No theme this month')).not.toBeInTheDocument();
  });

  // Equoria-09ohy: the strip that names the theme and today's date has not been read.
  const failComingUp = () =>
    server.use(
      http.get(comingUpPath, () =>
        HttpResponse.json({ success: false, message: 'boom detail' }, { status: 500 })
      )
    );
  const stripFailed = () => screen.findByTestId('seasonal-coming-up-error');

  it('does not say the month has no theme when the strip cannot be read', async () => {
    serveWeek(null);
    failComingUp();
    renderPage();
    await stripFailed();
    expect(await screen.findByText('No tasks this week')).toBeInTheDocument();
    expect(screen.queryByText('No theme this month')).not.toBeInTheDocument();
  });

  it('does not say a theme is in season in a week that crosses months, the date unread', async () => {
    serveWeek('2026-12-28', 'Winter Lights');
    failComingUp();
    renderPage();
    await stripFailed();
    expect(
      await screen.findByText(
        'This week’s tasks belong to Winter Lights. Finish four of the week’s five tasks and a piece of its tack is yours.'
      )
    ).toBeInTheDocument();
    expect(screen.queryByText(/is in season/)).not.toBeInTheDocument();
  });

  it('does not call a newer week’s theme an old one on a page read the month before', async () => {
    serveWeek('2027-02-01', 'Candlelight');
    serveComingUp({ today: '2027-01-31', showDays: [], weekEndsOn: null });
    renderPage();
    await lines();
    expect(await screen.findByText(/^Candlelight is in season\./)).toBeInTheDocument();
    expect(screen.queryByText(/This week still belongs to/)).not.toBeInTheDocument();
  });
});
