/**
 * StaffSeasonal: the Head Admin's seasonal scheduling (Equoria-m1wpx, slice 8). The real
 * hooks over the real apiClient; MSW stubs only the HTTP boundary with a small stateful
 * fake of /api/v1/admin/weekly-tasks. Today is faked to 10 December 2026 (Eastern).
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

const pieces = [
  { itemId: 'starlitSaddle', name: 'Starlit Saddle', category: 'saddle' },
  { itemId: 'starlitBridle', name: 'Starlit Bridle', category: 'bridle' },
];
const kinds = [
  ['groomDays', 'baseline', 5, 7, (n: number) => `Groom your horses on ${n} different days`],
  ['trainHorse', 'baseline', 1, 3, (n: number) => `Train ${n} horses this week`],
  ['enterShows', 'baseline', 3, 5, (n: number) => `Enter ${n} shows`],
  ['shoeHorse', 'baseline', 1, 3, (n: number) => `Have ${n} horses shod`],
  ['breedMare', 'extra', 1, 2, (n: number) => `Breed ${n} mares`],
  ['hostShow', 'extra', 1, 2, (n: number) => `Host ${n} shows`],
] as const;
const taskKinds = kinds.map(([kind, taskClass, defaultTarget, maxTarget, label]) => ({
  kind,
  taskClass,
  defaultTarget,
  maxTarget,
  labels: Array.from({ length: maxTarget }, (_, i) => label(i + 1)),
}));
const labelOf = (kind: string, target: number) =>
  taskKinds.find((k) => k.kind === kind)!.labels[target - 1];

const suggested = [
  { kind: 'groomDays', target: 5 },
  { kind: 'trainHorse', target: 1 },
  { kind: 'enterShows', target: 3 },
  { kind: 'shoeHorse', target: 1 },
  { kind: 'breedMare', target: 1 },
];
const entry = (task: { kind: string; target: number }, position: number) => ({
  position,
  kind: task.kind,
  target: task.target,
  taskClass: 'baseline',
  label: labelOf(task.kind, task.target),
});
const makeSet = (weekKey: string, reward: string, tasks = suggested) => ({
  weekKey,
  themeMonthKey: weekKey.slice(0, 7),
  unlockCount: 4,
  reward: { itemId: reward, name: pieces.find((p) => p.itemId === reward)?.name ?? null },
  claimClosesAt: '2027-01-20T05:00:00.000Z',
  tasks: tasks.map((task, i) => entry(task, i + 1)),
});

const mondays: Record<string, string[]> = {
  '2026-12': ['2026-12-07', '2026-12-14', '2026-12-21', '2026-12-28'],
  '2027-01': ['2027-01-04', '2027-01-11', '2027-01-18', '2027-01-25'],
};

type Theme = {
  monthKey: string;
  name: string;
  story: string | null;
  status: 'draft' | 'published';
  publishedAt: string | null;
  items: { itemId: string; name: string }[];
};

const ok = (data: unknown) => HttpResponse.json({ success: true, data });
const refuse = (status: number, code: string) =>
  HttpResponse.json(
    { success: false, message: 'server words are never shown', data: { code } },
    { status }
  );

function renderOffice() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const onCheckinRequired = vi.fn();
  render(
    <QueryClientProvider client={queryClient}>
      <StaffSeasonal onCheckinRequired={onCheckinRequired} />
    </QueryClientProvider>
  );
  return { onCheckinRequired };
}

describe('StaffSeasonal', () => {
  let themes: Record<string, Theme>;
  let sets: Record<string, ReturnType<typeof makeSet>>;
  let puts: { url: string; body: any }[];
  let posts: string[];
  let refusal: { match: string; status: number; code: string } | null;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-10T15:00:00Z'));
    themes = {
      '2026-12': {
        monthKey: '2026-12',
        name: 'Midwinter Lights',
        story: 'Lanterns on every gate.',
        status: 'published',
        publishedAt: '2026-11-20T15:00:00.000Z',
        items: [pieces[0]],
      },
    };
    sets = {
      '2026-12-07': makeSet('2026-12-07', 'starlitSaddle'),
      '2026-12-14': makeSet('2026-12-14', 'starlitSaddle'),
    };
    puts = [];
    posts = [];
    refusal = null;
    const themeBody = (monthKey: string) => ({
      ...themes[monthKey],
      weeks: (mondays[monthKey] ?? []).map((weekKey) => ({ weekKey, set: sets[weekKey] ?? null })),
    });
    server.use(
      http.get(`${ADMIN}/options`, () => ok({ taskKinds, pieces })),
      http.get(`${ADMIN}/themes/:monthKey`, ({ params }) =>
        themes[params.monthKey as string]
          ? ok(themeBody(params.monthKey as string))
          : refuse(404, 'noTheme')
      ),
      http.put(`${ADMIN}/themes/:monthKey`, async ({ request, params }) => {
        const body = (await request.json()) as any;
        puts.push({ url: new URL(request.url).pathname, body });
        if (refusal && request.url.includes(refusal.match))
          return refuse(refusal.status, refusal.code);
        const monthKey = params.monthKey as string;
        themes[monthKey] = {
          monthKey,
          name: body.name,
          story: body.story,
          status: themes[monthKey]?.status ?? 'draft',
          publishedAt: themes[monthKey]?.publishedAt ?? null,
          items: pieces.filter((p) => body.itemIds.includes(p.itemId)),
        };
        return ok(themes[monthKey]);
      }),
      http.post(`${ADMIN}/themes/:monthKey/publish`, ({ request, params }) => {
        posts.push(new URL(request.url).pathname);
        const theme = themes[params.monthKey as string];
        theme.status = 'published';
        return ok(theme);
      }),
      http.get(`${ADMIN}/weeks/:weekKey`, ({ params }) =>
        ok({
          weekKey: params.weekKey,
          themeMonthKey: (params.weekKey as string).slice(0, 7),
          started: false,
          set: null,
          suggestion: { unlockCount: 4, tasks: suggested.map((t, i) => entry(t, i + 1)) },
        })
      ),
      http.put(`${ADMIN}/weeks/:weekKey`, async ({ request, params }) => {
        const body = (await request.json()) as any;
        puts.push({ url: new URL(request.url).pathname, body });
        if (refusal && request.url.includes(refusal.match))
          return refuse(refusal.status, refusal.code);
        const weekKey = params.weekKey as string;
        sets[weekKey] = makeSet(weekKey, body.rewardItemId, body.tasks);
        return ok(sets[weekKey]);
      })
    );
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it.each([
    ['Theme name', 120],
    ['Theme story (optional)', 4000],
  ])('stops %s at the limit the server checks (Equoria-usyx5)', async (label, max) => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderOffice();
    await user.click(await screen.findByRole('button', { name: /January 2027/ }));
    const box = await screen.findByLabelText(label);
    await user.click(box);
    await user.paste('t'.repeat(max + 1));
    expect(box).toHaveValue('t'.repeat(max));
  });

  it('creates a theme for a coming month, publishes it, then publishes a week of it', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderOffice();
    await user.click(await screen.findByRole('button', { name: /January 2027/ }));

    await user.type(await screen.findByLabelText('Theme name'), 'Frost Fair');
    await user.click(await screen.findByLabelText('Starlit Bridle'));
    await user.click(screen.getByRole('button', { name: 'Create theme' }));
    await waitFor(() =>
      expect(puts[0]).toEqual({
        url: '/api/v1/admin/weekly-tasks/themes/2027-01',
        body: { name: 'Frost Fair', story: null, itemIds: ['starlitBridle'] },
      })
    );

    await user.click(await screen.findByRole('button', { name: 'Publish theme' }));
    await waitFor(() =>
      expect(posts).toEqual(['/api/v1/admin/weekly-tasks/themes/2027-01/publish'])
    );

    const week = (await screen.findByRole('heading', { name: 'Monday 4 January' })).closest('li')!;
    expect(await within(week).findByLabelText('Task 1')).toHaveValue('groomDays:5');
    const publishWeek = within(week).getByRole('button', { name: 'Publish this week' });
    expect(publishWeek).toBeDisabled();
    await user.selectOptions(within(week).getByLabelText('Reward piece'), 'starlitBridle');
    await user.selectOptions(within(week).getByLabelText('Task 2'), 'trainHorse:2');
    await user.click(publishWeek);
    await waitFor(() => expect(puts[1].url).toBe('/api/v1/admin/weekly-tasks/weeks/2027-01-04'));
    expect(puts[1].body.rewardItemId).toBe('starlitBridle');
    expect(puts[1].body.tasks[1]).toEqual({ kind: 'trainHorse', target: 2 });
    expect(puts[1].body.tasks).toHaveLength(5);
    expect(await within(week).findByRole('button', { name: 'Save this week' })).toBeInTheDocument();
  });

  it('edits a started month: pieces and started weeks are read-only, the name and a later week are not', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderOffice();
    expect(await screen.findByLabelText('Theme name')).toHaveValue('Midwinter Lights');
    expect(
      screen.getByText(/This month has started, so its pieces can no longer be set/)
    ).toBeInTheDocument();
    expect(screen.queryByLabelText('Starlit Bridle')).not.toBeInTheDocument();
    expect(
      within(screen.getByRole('list', { name: 'Theme pieces' })).getByText('Starlit Saddle')
    ).toBeInTheDocument();

    const started = (await screen.findByRole('heading', { name: /Monday 7 December/ })).closest(
      'li'
    )!;
    expect(
      within(started).getByText(/This week has started, so its tasks and reward are fixed/)
    ).toBeInTheDocument();
    expect(within(started).queryByRole('button')).not.toBeInTheDocument();

    const name = screen.getByLabelText('Theme name');
    await user.clear(name);
    await user.type(name, 'Midwinter Lanterns');
    await user.click(screen.getByRole('button', { name: 'Save theme' }));
    await waitFor(() =>
      expect(puts[0].body).toEqual({
        name: 'Midwinter Lanterns',
        story: 'Lanterns on every gate.',
        itemIds: ['starlitSaddle'],
      })
    );

    const later = (await screen.findByRole('heading', { name: /Monday 14 December/ })).closest(
      'li'
    )!;
    await user.selectOptions(await within(later).findByLabelText('Task 5'), 'hostShow:2');
    await user.click(within(later).getByRole('button', { name: 'Save this week' }));
    await waitFor(() => expect(puts[1].url).toBe('/api/v1/admin/weekly-tasks/weeks/2026-12-14'));
    expect(puts[1].body.tasks[4]).toEqual({ kind: 'hostShow', target: 2 });
    expect(puts[1].body.rewardItemId).toBe('starlitSaddle');
  });

  it('refuses a duplicated task kind before asking the server', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderOffice();
    const later = (await screen.findByRole('heading', { name: /Monday 14 December/ })).closest(
      'li'
    )!;
    await user.selectOptions(await within(later).findByLabelText('Task 5'), 'trainHorse:1');
    expect(within(later).getByText(/must be a different sort of task/)).toBeInTheDocument();
    expect(within(later).getByRole('button', { name: 'Save this week' })).toBeDisabled();
  });

  it('says in plain words why a frozen change is refused, never showing a code', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderOffice();
    refusal = { match: '/weeks/', status: 409, code: 'weekInUse' };
    const later = (await screen.findByRole('heading', { name: /Monday 14 December/ })).closest(
      'li'
    )!;
    await user.selectOptions(await within(later).findByLabelText('Task 5'), 'hostShow:1');
    await user.click(within(later).getByRole('button', { name: 'Save this week' }));
    expect(
      await within(later).findByText(
        /Players already have progress or rewards for this week, so it is fixed/
      )
    ).toBeInTheDocument();
    expect(screen.queryByText(/weekInUse/)).not.toBeInTheDocument();

    refusal = { match: '/themes/', status: 409, code: 'themeItemsFrozen' };
    await user.click(await screen.findByRole('button', { name: /January 2027/ }));
    await user.type(await screen.findByLabelText('Theme name'), 'Frost Fair');
    await user.click(await screen.findByLabelText('Starlit Saddle'));
    await user.click(screen.getByRole('button', { name: 'Create theme' }));
    expect(
      await screen.findByText(
        /This month has started, so its pieces can no longer be set or changed/
      )
    ).toBeInTheDocument();
    expect(screen.queryByText(/themeItemsFrozen|server words/)).not.toBeInTheDocument();
  });

  it('refetches when a refusal means another tab moved the theme on, keeping the refusal on screen', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    themes['2027-01'] = {
      monthKey: '2027-01',
      name: 'Frost Fair',
      story: null,
      status: 'draft',
      publishedAt: null,
      items: [pieces[1]],
    };
    // Another tab publishes the theme; this tab's cached copy is still a draft.
    server.use(
      http.post(`${ADMIN}/themes/:monthKey/publish`, ({ params }) => {
        themes[params.monthKey as string].status = 'published';
        return refuse(409, 'alreadyPublished');
      })
    );
    renderOffice();
    await user.click(await screen.findByRole('button', { name: /January 2027/ }));
    await user.click(await screen.findByRole('button', { name: 'Publish theme' }));

    expect(await screen.findByText('That theme is already published.')).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Publish theme' })).not.toBeInTheDocument()
    );
    expect(screen.getByText('That theme is already published.')).toBeInTheDocument();
  });

  // Equoria-iov18: publishing uses what is saved, and in a month that has started it opens
  // the Parades at once, under the saved name.
  it('will not publish over an unsaved change, and will once it is saved', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    themes['2027-01'] = {
      monthKey: '2027-01',
      name: 'Frost Fair',
      story: null,
      status: 'draft',
      publishedAt: null,
      items: [pieces[1]],
    };
    renderOffice();
    await user.click(await screen.findByRole('button', { name: /January 2027/ }));
    const publish = () => screen.getByRole('button', { name: 'Publish theme' });
    const name = await screen.findByLabelText('Theme name');
    const story = screen.getByLabelText('Theme story (optional)');
    const reason = 'Save your changes before you publish the theme.';

    // Spaces the save would drop are not a change.
    await user.type(name, ' ');
    expect(publish()).toBeEnabled();

    await user.type(name, 'Days');
    expect(publish()).toBeDisabled();
    expect(screen.getByText(reason)).toBeInTheDocument();
    await user.clear(name);
    await user.type(name, 'Frost Fair');
    expect(publish()).toBeEnabled();

    await user.type(story, 'Snow.');
    expect(publish()).toBeDisabled();
    await user.clear(story);
    expect(publish()).toBeEnabled();

    await user.click(screen.getByLabelText('Starlit Saddle'));
    expect(publish()).toBeDisabled();
    await user.click(screen.getByLabelText('Starlit Saddle'));
    expect(publish()).toBeEnabled();
    expect(screen.queryByText(reason)).not.toBeInTheDocument();

    await user.clear(name);
    await user.type(name, 'Snow Days');
    await user.click(publish());
    expect(posts).toEqual([]);
    await user.click(screen.getByRole('button', { name: 'Save theme' }));
    await waitFor(() => expect(publish()).toBeEnabled());
    expect(screen.getByLabelText('Theme name')).toHaveValue('Snow Days');
    await user.click(publish());
    await waitFor(() => expect(posts).toHaveLength(1));
  });

  // Equoria-olucn: Publish stays held while a save is in flight, even if the form is
  // typed back to match the previously saved copy before the reply arrives.
  it('keeps Publish disabled while a save is in flight even if the old name is retyped', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    themes['2027-01'] = {
      monthKey: '2027-01',
      name: 'Frost Fair',
      story: null,
      status: 'draft',
      publishedAt: null,
      items: [pieces[1]],
    };
    let finishSave!: () => void;
    const saveReplyHeld = new Promise<void>((resolve) => {
      finishSave = resolve;
    });
    server.use(
      http.put(`${ADMIN}/themes/:monthKey`, async ({ request, params }) => {
        const body = (await request.json()) as {
          name: string;
          story: string | null;
          itemIds: string[];
        };
        puts.push({ url: new URL(request.url).pathname, body });
        await saveReplyHeld;
        const monthKey = params.monthKey as string;
        themes[monthKey] = {
          monthKey,
          name: body.name,
          story: body.story,
          status: themes[monthKey]?.status ?? 'draft',
          publishedAt: themes[monthKey]?.publishedAt ?? null,
          items: pieces.filter((p) => body.itemIds.includes(p.itemId)),
        };
        return ok(themes[monthKey]);
      })
    );

    renderOffice();
    await user.click(await screen.findByRole('button', { name: /January 2027/ }));
    const publish = () => screen.getByRole('button', { name: 'Publish theme' });
    const name = await screen.findByLabelText('Theme name');

    await user.clear(name);
    await user.type(name, 'Snow Days');
    await user.click(screen.getByRole('button', { name: 'Save theme' }));
    await waitFor(() => expect(puts).toHaveLength(1));

    await user.clear(name);
    await user.type(name, 'Frost Fair');
    expect(publish()).toBeDisabled();
    await user.click(publish());
    expect(posts).toEqual([]);

    finishSave();
    await waitFor(() => expect(publish()).toBeEnabled());
    expect(screen.getByLabelText('Theme name')).toHaveValue('Snow Days');
  });

  it('keeps Publish disabled and preserves the unsaved edit after a failed save', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    themes['2027-01'] = {
      monthKey: '2027-01',
      name: 'Frost Fair',
      story: null,
      status: 'draft',
      publishedAt: null,
      items: [pieces[1]],
    };
    refusal = { match: '/themes/', status: 409, code: 'themeExists' };

    renderOffice();
    await user.click(await screen.findByRole('button', { name: /January 2027/ }));
    const publish = () => screen.getByRole('button', { name: 'Publish theme' });
    const save = () => screen.getByRole('button', { name: 'Save theme' });
    const name = await screen.findByLabelText('Theme name');

    await user.clear(name);
    await user.type(name, 'Snow Days');
    expect(publish()).toBeDisabled();

    await user.click(save());
    expect(
      await screen.findByText('Someone saved this theme a moment ago. Reload it and look again.')
    ).toBeInTheDocument();
    await waitFor(() => expect(save()).toBeEnabled());

    expect(screen.getByLabelText('Theme name')).toHaveValue('Snow Days');
    expect(publish()).toBeDisabled();
    expect(screen.getByText('Save your changes before you publish the theme.')).toBeInTheDocument();
    await user.click(publish());
    expect(posts).toEqual([]);
  });

  it('cannot make a theme for a month that has already started', async () => {
    renderOffice();
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    delete themes['2026-12'];
    await user.click(await screen.findByRole('button', { name: /December 2026/ }));
    expect(
      await screen.findByText(/has already started and has no theme, so one can no longer be made/)
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Create theme' })).not.toBeInTheDocument();
  });

  it('shows a capability refusal in plain words and does not offer the tools', async () => {
    server.use(
      http.get(`${ADMIN}/options`, () => refuse(403, 'forbidden')),
      http.get(`${ADMIN}/themes/:monthKey`, () => refuse(403, 'forbidden'))
    );
    renderOffice();
    const messages = await screen.findAllByText(
      'Only the Head Admin can schedule seasonal content.'
    );
    expect(messages.length).toBeGreaterThan(0);
    expect(
      screen.queryByRole('button', { name: /Create theme|Save theme|Publish/ })
    ).not.toBeInTheDocument();
  });
});
