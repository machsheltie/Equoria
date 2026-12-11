/**
 * SeasonalEventsPage (Equoria-m1wpx, slice 7): this week's tasks, the reward and its claim,
 * the earlier week while it is still open, and the weeks an outage owes.
 *
 * Boundary-level, like BankPage.test.tsx: the page renders against the REAL hooks, the real
 * React Query cache and the real apiClient; only the HTTP transport is stubbed by MSW, with
 * the wire shape the backend sends (backend/modules/economy/inventory/controllers/
 * weeklyRewardController.mjs).
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse, delay } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from '@/test/utils';
import { server } from '@/test/msw/server';
import SeasonalEventsPage from '../SeasonalEventsPage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const tasksPath = `${base}/api/v1/weekly-tasks`;
const claimPath = `${base}/api/v1/weekly-tasks/claim`;

const thisWeek = '2026-12-14';
const lastWeek = '2026-12-07';

const reward = { name: 'Snowflake Saddle Pad', description: 'A pad stitched with fresh snow.' };

type WireWeek = ReturnType<typeof week>;

function week(overrides: Record<string, unknown> = {}) {
  return {
    weekKey: thisWeek,
    themeName: 'Winter Lights',
    tasks: [
      { position: 1, label: 'Groom on 5 days', count: 2, target: 5, done: false },
      { position: 2, label: 'Train a horse', count: 1, target: 1, done: true },
      { position: 3, label: 'Enter 3 shows', count: 3, target: 3, done: true },
      { position: 4, label: 'Have a horse shod', count: 0, target: 1, done: false },
      { position: 5, label: 'Breed a mare', count: 0, target: 1, done: false },
    ],
    doneCount: 2,
    unlockCount: 4,
    unlocked: false,
    reward,
    claimed: false,
    claimClosesAt: '2026-12-28T05:00:00.000Z',
    owed: false,
    claimOpen: true,
    ...overrides,
  };
}

const unlocked = (overrides: Record<string, unknown> = {}) =>
  week({
    tasks: week().tasks.map((task) => ({ ...task, count: task.target, done: true })),
    doneCount: 5,
    unlocked: true,
    ...overrides,
  });

function view(
  current: WireWeek | null,
  extra: { owedWeeks?: unknown[]; previousWeekKey?: string } = {}
) {
  return {
    success: true,
    message: 'Weekly tasks retrieved',
    data: {
      available: current !== null,
      weekKey: current?.weekKey ?? thisWeek,
      previousWeekKey: extra.previousWeekKey ?? lastWeek,
      week: current,
      owedWeeks: extra.owedWeeks ?? [],
    },
  };
}

/** Answer the current week and (separately) the earlier week the page asks for by key. */
function serve(
  current: WireWeek | null,
  earlier: WireWeek | null = null,
  owedWeeks: unknown[] = []
) {
  server.use(
    http.get(tasksPath, ({ request }) => {
      const asked = new URL(request.url).searchParams.get('weekKey');
      return HttpResponse.json(
        asked === lastWeek ? view(earlier, { owedWeeks: [] }) : view(current, { owedWeeks })
      );
    })
  );
}

describe('SeasonalEventsPage', () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
  });

  const renderPage = () =>
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/seasonal-events']}>
          <SeasonalEventsPage />
        </MemoryRouter>
      </QueryClientProvider>
    );

  it('shows a loading state while the week is being read', async () => {
    server.use(
      http.get(tasksPath, async () => {
        await delay(150);
        return HttpResponse.json(view(week()));
      })
    );
    renderPage();
    expect(await screen.findByRole('status', { name: /reading the week/i })).toBeInTheDocument();
    expect(screen.queryByText('No theme this month')).not.toBeInTheDocument();
  });

  it('shows an error with a working retry, never the empty state, and no server text', async () => {
    let calls = 0;
    server.use(
      http.get(tasksPath, () => {
        calls += 1;
        return calls === 1
          ? HttpResponse.json({ status: 'error', message: 'internal boom detail' }, { status: 500 })
          : HttpResponse.json(view(week()));
      })
    );
    const user = userEvent.setup();
    renderPage();

    const alert = await screen.findByRole('alert');
    expect(screen.queryByText('No theme this month')).not.toBeInTheDocument();
    expect(screen.queryByText(/internal boom detail/i)).not.toBeInTheDocument();
    await user.click(within(alert).getByRole('button', { name: /try again/i }));

    expect(await screen.findByText('Groom on 5 days')).toBeInTheDocument();
    expect(calls).toBeGreaterThanOrEqual(2);
  });

  it('says there is no theme only after a successful read with no tasks', async () => {
    serve(null);
    renderPage();
    expect(await screen.findByText('No theme this month')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /claim/i })).not.toBeInTheDocument();
  });

  it('writes this week’s tasks and progress in words, with the reward named on a disabled claim button', async () => {
    serve(week());
    renderPage();

    const list = await screen.findByRole('list', { name: /this week.s tasks/i });
    const rows = within(list).getAllByRole('listitem');
    expect(rows).toHaveLength(5);
    expect(within(rows[0]).getByText('Groom on 5 days')).toBeInTheDocument();
    expect(within(rows[0]).getByText('2 of 5')).toBeInTheDocument();
    expect(within(rows[1]).getByText('Done')).toBeInTheDocument();
    expect(within(rows[3]).getByText('Not yet')).toBeInTheDocument();

    expect(screen.getByText('Any 4 of these 5 earn the reward. 2 are done.')).toBeInTheDocument();
    expect(screen.getByText(/Monday, December 14 to Sunday, December 20/)).toBeInTheDocument();
    expect(screen.getByText(/Winter Lights is in season/)).toBeInTheDocument();

    const claim = screen.getByRole('button', { name: 'Claim Snowflake Saddle Pad' });
    expect(claim).toBeDisabled();
    expect(claim).toHaveAccessibleDescription('Finish 2 more tasks to earn it.');
  });

  it('never shows ids, week keys or code names', async () => {
    serve(week());
    renderPage();
    await screen.findByText('Groom on 5 days');
    const page = screen.getByTestId('seasonal-events-page').textContent ?? '';
    expect(page).not.toMatch(/\d{4}-\d{2}-\d{2}/);
    expect(page).not.toMatch(/enterShows|topThreeFinish|notUnlocked|weekKey|claimId/);
  });

  it('claims with one click, sends only the week, and shows the claim without a confirm step', async () => {
    let claimBody: unknown = null;
    let claimed = false;
    server.use(
      http.get(tasksPath, ({ request }) => {
        const asked = new URL(request.url).searchParams.get('weekKey');
        return HttpResponse.json(asked === lastWeek ? view(null) : view(unlocked({ claimed })));
      }),
      http.post(claimPath, async ({ request }) => {
        claimBody = await request.json();
        claimed = true;
        return HttpResponse.json({
          success: true,
          message: 'Reward claimed',
          data: { alreadyClaimed: false, week: unlocked({ claimed: true }) },
        });
      })
    );
    const user = userEvent.setup();
    renderPage();

    const claim = await screen.findByRole('button', { name: 'Claim Snowflake Saddle Pad' });
    expect(claim).toBeEnabled();
    expect(
      screen.getByText(/Yours to claim until the end of Sunday, December 27\./)
    ).toBeInTheDocument();
    await user.click(claim);

    expect(
      await screen.findByText('Claimed. It is waiting in your inventory.')
    ).toBeInTheDocument();
    expect(claimBody).toEqual({ weekKey: thisWeek });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /claim snowflake/i })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /see it in your inventory/i })).toHaveAttribute(
      'href',
      '/inventory'
    );
  });

  it('says a refusal in plain words and keeps the code to itself', async () => {
    server.use(
      http.get(tasksPath, ({ request }) => {
        const asked = new URL(request.url).searchParams.get('weekKey');
        return HttpResponse.json(asked === lastWeek ? view(null) : view(unlocked()));
      }),
      http.post(claimPath, () =>
        HttpResponse.json(
          {
            success: false,
            message: 'Finish more of this week’s tasks to claim the reward.',
            data: { code: 'closed' },
          },
          { status: 409 }
        )
      )
    );
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole('button', { name: 'Claim Snowflake Saddle Pad' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The time to claim this reward has passed.'
    );
    expect(screen.queryByText('closed')).not.toBeInTheDocument();
  });

  it('offers no claim button once the window has closed on an unclaimed reward', async () => {
    serve(unlocked({ claimOpen: false }));
    renderPage();
    expect(
      await screen.findByText('The time to claim this reward has passed.')
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /claim/i })).not.toBeInTheDocument();
  });

  it('shows last week while its earned reward is still open, and claims it by its own week', async () => {
    let claimBody: unknown = null;
    server.use(
      http.get(tasksPath, ({ request }) => {
        const asked = new URL(request.url).searchParams.get('weekKey');
        return HttpResponse.json(
          asked === lastWeek ? view(unlocked({ weekKey: lastWeek })) : view(week())
        );
      }),
      http.post(claimPath, async ({ request }) => {
        claimBody = await request.json();
        return HttpResponse.json({
          success: true,
          message: 'Reward claimed',
          data: { alreadyClaimed: false, week: unlocked({ weekKey: lastWeek, claimed: true }) },
        });
      })
    );
    const user = userEvent.setup();
    renderPage();

    expect(await screen.findByText('Last week’s reward is still open')).toBeInTheDocument();
    const earlier = screen.getByTestId(`weekly-reward-${lastWeek}`);
    await user.click(within(earlier).getByRole('button', { name: 'Claim Snowflake Saddle Pad' }));
    expect(await within(earlier).findByText(/Claimed\./)).toBeInTheDocument();
    expect(claimBody).toEqual({ weekKey: lastWeek });
  });

  it('leaves last week out when it was not earned or was already claimed', async () => {
    serve(week(), week({ weekKey: lastWeek, claimed: false }));
    renderPage();
    await screen.findByText('Groom on 5 days');
    expect(screen.queryByText('Last week’s reward is still open')).not.toBeInTheDocument();
  });

  it('still shows this week when last week could not be read, and says so with a retry', async () => {
    server.use(
      http.get(tasksPath, ({ request }) => {
        const asked = new URL(request.url).searchParams.get('weekKey');
        return asked === lastWeek
          ? HttpResponse.json({ status: 'error', message: 'boom' }, { status: 500 })
          : HttpResponse.json(view(week()));
      })
    );
    renderPage();
    expect(await screen.findByText('Groom on 5 days')).toBeInTheDocument();
    const note = await screen.findByTestId('weekly-earlier-error');
    expect(within(note).getByText('Last week’s reward could not be checked.')).toBeInTheDocument();
    expect(within(note).getByRole('button', { name: /try again/i })).toBeInTheDocument();
  });

  it('lists weeks an outage owes and claims one without finishing its tasks', async () => {
    let claimBody: unknown = null;
    server.use(
      http.get(tasksPath, ({ request }) => {
        const asked = new URL(request.url).searchParams.get('weekKey');
        return HttpResponse.json(
          asked === lastWeek
            ? view(null)
            : view(week(), {
                owedWeeks: [
                  { weekKey: '2026-11-30', themeName: 'Autumn Harvest', reward, claimable: true },
                ],
              })
        );
      }),
      http.post(claimPath, async ({ request }) => {
        claimBody = await request.json();
        return HttpResponse.json({
          success: true,
          message: 'Reward claimed',
          data: { alreadyClaimed: false, week: unlocked({ weekKey: '2026-11-30', claimed: true }) },
        });
      })
    );
    const user = userEvent.setup();
    renderPage();

    const owedRow = await screen.findByTestId('weekly-owed-2026-11-30');
    expect(
      within(owedRow).getByText('Autumn Harvest, the week of November 30')
    ).toBeInTheDocument();
    await user.click(within(owedRow).getByRole('button', { name: 'Claim Snowflake Saddle Pad' }));
    expect(await within(owedRow).findByText(/Claimed\./)).toBeInTheDocument();
    expect(claimBody).toEqual({ weekKey: '2026-11-30' });
  });

  describe('fix round (slice 7 review 1)', () => {
    const owedLast = {
      weekKey: lastWeek,
      themeName: 'Autumn Harvest',
      reward,
      claimable: true,
    };

    /** A server that behaves as the real one: a claimed week is served as claimed afterwards. */
    function serveStateful(opts: { lastWeekIsOwed: boolean }) {
      const state = { claimed: false, claimBodies: [] as unknown[] };
      server.use(
        http.get(tasksPath, ({ request }) => {
          const asked = new URL(request.url).searchParams.get('weekKey');
          if (asked === lastWeek) {
            return HttpResponse.json(
              view(
                unlocked({
                  weekKey: lastWeek,
                  owed: opts.lastWeekIsOwed,
                  claimed: state.claimed,
                })
              )
            );
          }
          return HttpResponse.json(
            view(week(), {
              owedWeeks: opts.lastWeekIsOwed && !state.claimed ? [owedLast] : [],
            })
          );
        }),
        http.post(claimPath, async ({ request }) => {
          state.claimBodies.push(await request.json());
          state.claimed = true;
          return HttpResponse.json({
            success: true,
            message: 'Reward claimed',
            data: {
              alreadyClaimed: false,
              week: unlocked({ weekKey: lastWeek, claimed: true }),
            },
          });
        })
      );
      return state;
    }

    it('shows an owed last week once, under Owed to you, with one claim button and unique ids', async () => {
      serveStateful({ lastWeekIsOwed: true });
      renderPage();

      await screen.findByTestId(`weekly-owed-${lastWeek}`);
      await screen.findByText('Groom on 5 days');
      await waitFor(() =>
        expect(screen.queryByText('Last week’s reward is still open')).not.toBeInTheDocument()
      );
      expect(screen.getAllByTestId(`weekly-reward-${lastWeek}`)).toHaveLength(1);
      // This week's (disabled) button and the one owed week's button: no second one for last week.
      expect(screen.getAllByRole('button', { name: 'Claim Snowflake Saddle Pad' })).toHaveLength(2);
      expect(
        within(screen.getByTestId(`weekly-owed-${lastWeek}`)).getAllByRole('button')
      ).toHaveLength(1);
      const ids = Array.from(document.querySelectorAll('[id]')).map((el) => el.id);
      expect(new Set(ids).size).toBe(ids.length);
    });

    it('keeps the Claimed line and inventory link on last week after the re-read says it is claimed', async () => {
      const state = serveStateful({ lastWeekIsOwed: false });
      const user = userEvent.setup();
      renderPage();

      const earlier = await screen.findByTestId(`weekly-reward-${lastWeek}`);
      await user.click(within(earlier).getByRole('button', { name: 'Claim Snowflake Saddle Pad' }));
      await waitFor(() => expect(state.claimBodies).toHaveLength(1));
      // Let the invalidation re-read land.
      await waitFor(() => expect(state.claimed).toBe(true));
      await new Promise((resolve) => setTimeout(resolve, 100));

      const after = screen.getByTestId(`weekly-reward-${lastWeek}`);
      expect(within(after).getByText(/Claimed\./)).toBeInTheDocument();
      expect(
        within(after).getByRole('link', { name: /see it in your inventory/i })
      ).toHaveAttribute('href', '/inventory');
    });

    it('keeps the Claimed line on an owed week after the re-read drops it from the owed list', async () => {
      const state = serveStateful({ lastWeekIsOwed: true });
      const user = userEvent.setup();
      renderPage();

      const owedRow = await screen.findByTestId(`weekly-owed-${lastWeek}`);
      await user.click(within(owedRow).getByRole('button', { name: 'Claim Snowflake Saddle Pad' }));
      await waitFor(() => expect(state.claimBodies).toHaveLength(1));
      await new Promise((resolve) => setTimeout(resolve, 100));

      const after = screen.getByTestId(`weekly-owed-${lastWeek}`);
      expect(within(after).getByText(/Claimed\./)).toBeInTheDocument();
      expect(
        within(after).getByRole('link', { name: /see it in your inventory/i })
      ).toBeInTheDocument();
      // No second copy of the reward ever appears as an open "last week" board.
      expect(screen.queryByText('Last week’s reward is still open')).not.toBeInTheDocument();
      expect(screen.getAllByTestId(`weekly-reward-${lastWeek}`)).toHaveLength(1);
    });

    it('announces the status politely and moves focus to the inventory link after a claim', async () => {
      server.use(
        http.get(tasksPath, ({ request }) => {
          const asked = new URL(request.url).searchParams.get('weekKey');
          return HttpResponse.json(asked === lastWeek ? view(null) : view(unlocked()));
        }),
        http.post(claimPath, () =>
          HttpResponse.json({
            success: true,
            message: 'Reward claimed',
            data: { alreadyClaimed: false, week: unlocked({ claimed: true }) },
          })
        )
      );
      const user = userEvent.setup();
      renderPage();

      const claim = await screen.findByRole('button', { name: 'Claim Snowflake Saddle Pad' });
      const status = screen
        .getByTestId(`weekly-reward-${thisWeek}`)
        .querySelector('[role="status"]');
      expect(status).not.toBeNull();
      await user.click(claim);

      const link = await screen.findByRole('link', { name: /see it in your inventory/i });
      await waitFor(() => expect(link).toHaveFocus());
      expect(status).toHaveTextContent('Claimed. It is waiting in your inventory.');
    });

    it('says a closed refusal once, not twice', async () => {
      let closed = false;
      server.use(
        http.get(tasksPath, ({ request }) => {
          const asked = new URL(request.url).searchParams.get('weekKey');
          return HttpResponse.json(
            asked === lastWeek ? view(null) : view(unlocked({ claimOpen: !closed }))
          );
        }),
        http.post(claimPath, () => {
          closed = true;
          return HttpResponse.json(
            { success: false, message: 'Too late.', data: { code: 'closed' } },
            { status: 409 }
          );
        })
      );
      const user = userEvent.setup();
      renderPage();
      await user.click(await screen.findByRole('button', { name: 'Claim Snowflake Saddle Pad' }));

      await waitFor(() =>
        expect(screen.queryByRole('button', { name: /claim snowflake/i })).not.toBeInTheDocument()
      );
      expect(screen.getAllByText('The time to claim this reward has passed.')).toHaveLength(1);
    });

    it('says a notPublished refusal in plain words', async () => {
      server.use(
        http.get(tasksPath, ({ request }) => {
          const asked = new URL(request.url).searchParams.get('weekKey');
          return HttpResponse.json(asked === lastWeek ? view(null) : view(unlocked()));
        }),
        http.post(claimPath, () =>
          HttpResponse.json(
            { success: false, message: 'nope', data: { code: 'notPublished' } },
            { status: 409 }
          )
        )
      );
      const user = userEvent.setup();
      renderPage();
      await user.click(await screen.findByRole('button', { name: 'Claim Snowflake Saddle Pad' }));
      expect(await screen.findByRole('alert')).toHaveTextContent('This reward is not ready yet.');
      expect(screen.queryByText('notPublished')).not.toBeInTheDocument();
    });

    it('treats an alreadyClaimed answer as claimed', async () => {
      server.use(
        http.get(tasksPath, ({ request }) => {
          const asked = new URL(request.url).searchParams.get('weekKey');
          return HttpResponse.json(asked === lastWeek ? view(null) : view(unlocked()));
        }),
        http.post(claimPath, () =>
          HttpResponse.json({
            success: true,
            message: 'Reward already claimed',
            data: { alreadyClaimed: true, week: unlocked({ claimed: true }) },
          })
        )
      );
      const user = userEvent.setup();
      renderPage();
      await user.click(await screen.findByRole('button', { name: 'Claim Snowflake Saddle Pad' }));
      expect(
        await screen.findByText('Claimed. It is waiting in your inventory.')
      ).toBeInTheDocument();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('writes an authored line when a task label is empty', async () => {
      const w = week();
      serve(week({ tasks: [{ ...w.tasks[0], label: '' }, ...w.tasks.slice(1)] }));
      renderPage();
      const list = await screen.findByRole('list', { name: /this week.s tasks/i });
      const first = within(list).getAllByRole('listitem')[0];
      expect(first.textContent).toMatch(/A task the week has not named yet/);
      expect(within(first).getByText('2 of 5')).toBeInTheDocument();
    });
  });

  describe('fix round (round 1211c addendum)', () => {
    it('never carries one week’s claim into the next week the open page re-reads', async () => {
      const nextWeek = '2026-12-21';
      let served: WireWeek = unlocked();
      server.use(
        http.get(tasksPath, ({ request }) => {
          const asked = new URL(request.url).searchParams.get('weekKey');
          if (asked !== null) return HttpResponse.json(view(null));
          return HttpResponse.json(view(served, { previousWeekKey: lastWeek }));
        }),
        http.post(claimPath, () => {
          // The week turns over before the page re-reads: Monday's week is new and unclaimed.
          served = unlocked({ weekKey: nextWeek, claimed: false });
          return HttpResponse.json({
            success: true,
            message: 'Reward claimed',
            data: { alreadyClaimed: false, week: unlocked({ claimed: true }) },
          });
        })
      );
      const user = userEvent.setup();
      renderPage();

      await user.click(await screen.findByRole('button', { name: 'Claim Snowflake Saddle Pad' }));

      const nextClaim = await screen.findByTestId(`weekly-claim-${nextWeek}`);
      expect(nextClaim).toBeEnabled();
      expect(
        screen.queryByText('Claimed. It is waiting in your inventory.')
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole('link', { name: /see it in your inventory/i })
      ).not.toBeInTheDocument();
    });
  });
});
