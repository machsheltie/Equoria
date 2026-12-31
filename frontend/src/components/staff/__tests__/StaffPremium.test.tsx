/**
 * StaffPremium: the Owner gives a player Premium, adds months, changes the level and ends it in the
 * Steward's Office (Equoria-hoawb.3, owner rulings Q-DESK-1044, 1045, 622).
 *
 * The real hooks over the real apiClient; MSW stands in for the server and keeps its books.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { server } from '@/test/msw/server';
import type { PlayerPremium, PremiumMember } from '@/lib/api/staffPremium';
import StaffPremium from '../StaffPremium';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const lookupUrl = `${base}/api/v1/staff/roles/lookup`;
const listUrl = `${base}/api/v1/admin/premium-memberships`;
const playerUrl = `${listUrl}/moon-1`;

let queryClient: QueryClient;
beforeEach(() => {
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
});

const startsAt = '2026-12-28T17:00:00.000Z';
/** The end of 27 January in Eastern time: Premium stops as the 28th begins. */
const endsAt = '2027-01-28T05:00:00.000Z';
type Run = NonNullable<PlayerPremium['membership']>;
const run = (extra: Partial<Run> = {}): Run => ({
  level: 2,
  startsAt,
  endsAt,
  lastChangeId: 41,
  active: true,
  ...extra,
});
const seenOf = ({ level, startsAt: from, endsAt: to, lastChangeId }: Run) => ({
  level,
  startsAt: from,
  endsAt: to,
  lastChangeId,
});

const levels = [
  { level: 1, name: 'Lantern', weeklyShows: 15, monthlyTokens: 2, weeklyPay: 10000 },
  { level: 2, name: 'Moonlight', weeklyShows: 20, monthlyTokens: 4, weeklyPay: 10000 },
  { level: 3, name: 'Starlight', weeklyShows: 25, monthlyTokens: 6, weeklyPay: 10000 },
];

/** What the server has; a test changes it the way the server would. */
function serve(membership: Run | null = null, extra: Partial<PlayerPremium> = {}) {
  const player: PlayerPremium = {
    userId: 'moon-1',
    username: 'Moonrise',
    isPlayer: true,
    membership,
    ...extra,
  };
  const books = { player, members: [] as PremiumMember[] };
  server.use(
    http.post(lookupUrl, () =>
      HttpResponse.json({ id: 'moon-1', username: 'Moonrise', role: 'user' })
    ),
    http.get(listUrl, () =>
      HttpResponse.json({ success: true, data: { levels, members: books.members } })
    ),
    http.get(playerUrl, () => HttpResponse.json({ success: true, data: books.player }))
  );
  return books;
}

const refusal = (code: string, status: number) =>
  HttpResponse.json({ success: false, message: 'RAW-SERVER-TEXT', data: { code } }, { status });

/** Answer every change with `answer`, and keep what was sent. */
function onChange(answer: () => Response | Promise<Response>) {
  const sent: [string, unknown][] = [];
  server.use(
    http.post(`${playerUrl}/:action`, async ({ request, params }) => {
      sent.push([String(params.action), await request.json()]);
      return answer();
    })
  );
  return sent;
}

function show(onCheckinRequired = () => undefined as void) {
  render(
    <QueryClientProvider client={queryClient}>
      <StaffPremium onCheckinRequired={onCheckinRequired} />
    </QueryClientProvider>
  );
  return userEvent.setup();
}
type User = ReturnType<typeof show>;

async function find(onCheckinRequired?: () => void) {
  const user = show(onCheckinRequired);
  await user.type(screen.getByRole('textbox', { name: "Player's username" }), ' Moonrise ');
  await user.click(screen.getByRole('button', { name: 'Find' }));
  return user;
}

const button = (name: string) => screen.getByRole('button', { name });
const monthsToAdd = () => screen.findByRole('textbox', { name: 'Months to add' });
const player = () => within(screen.getByRole('group', { name: "The player's Premium" }));
const buttonsOf = () =>
  player()
    .queryAllByRole('button')
    .map((one) => one.textContent);
const again = 'Something went wrong on our end. Try again in a moment.';
const changed = 'This changed a moment ago. Look again.';
const running = 'Moonrise has Moonlight Premium until January 28, 2027.';
const nowLantern = 'Moonrise has Lantern Premium until January 28, 2027.';

/** An answer that waits until `give` is called. */
function heldBack() {
  let give = () => undefined as void;
  const held = new Promise<void>((resolve) => {
    give = resolve;
  });
  return { held, give: () => give() };
}

describe('the player that was found', () => {
  it('shows nobody before a name was looked up', async () => {
    serve();
    show();
    expect(await screen.findByText('No one has Premium.')).toBeInTheDocument();
    expect(screen.getByText('Only you can give Premium.')).toBeInTheDocument();
    expect(screen.queryByRole('group')).not.toBeInTheDocument();
    expect(button('Find')).toBeDisabled();
  });

  it('never had Premium: three levels, what each gives, and months to give', async () => {
    serve();
    const user = await find();
    expect(await screen.findByText('Moonrise has no Premium.')).toBeInTheDocument();
    const level = screen.getByRole('combobox', { name: 'Level' });
    const choices = within(level).getAllByRole('option');
    expect(choices.map((one) => one.textContent)).toEqual(['Lantern', 'Moonlight', 'Starlight']);
    expect(
      await screen.findByText('15 shows a week, 2 Premium Tokens a month, 10,000 EQ of pay a week.')
    ).toBeInTheDocument();
    await user.selectOptions(level, 'Starlight');
    expect(
      screen.getByText('25 shows a week, 6 Premium Tokens a month, 10,000 EQ of pay a week.')
    ).toBeInTheDocument();
    expect(buttonsOf()).toEqual(['Give Premium']);
    expect(button('Give Premium')).toBeDisabled();
  });

  it('has Premium: months to add, the two other levels, and the end', async () => {
    serve(run());
    await find();
    expect(await screen.findByText(running)).toBeInTheDocument();
    expect(await monthsToAdd()).toBeInTheDocument();
    expect(buttonsOf()).toEqual([
      'Add months',
      'Change to Lantern',
      'Change to Starlight',
      'End Premium now',
    ]);
    expect(button('Add months')).toBeDisabled();
  });

  it('had Premium: the day it ended, and months to give', async () => {
    serve(run({ active: false }));
    await find();
    expect(
      await screen.findByText('Moonrise had Moonlight Premium. It ended January 28, 2027.')
    ).toBeInTheDocument();
    expect(buttonsOf()).toEqual(['Give Premium']);
  });

  it.each([
    ['with Premium', run(), running, ['End Premium now']],
    ['without Premium', null, 'Moonrise has no Premium.', []],
    [
      'whose Premium ended',
      run({ active: false }),
      'Moonrise had Moonlight Premium. It ended January 28, 2027.',
      [],
    ],
  ])('is a staff account %s: Premium can only be ended', async (_who, membership, words, left) => {
    serve(membership, { isPlayer: false });
    await find();
    expect(await screen.findByText(words)).toBeInTheDocument();
    expect(screen.getByText('Premium goes only to player accounts.')).toBeInTheDocument();
    expect(buttonsOf()).toEqual(left);
  });

  it('is not found when no player has that name', async () => {
    serve();
    server.use(http.post(lookupUrl, () => refusal('notFound', 404)));
    await find();
    expect(await screen.findByText('No player goes by that name.')).toBeInTheDocument();
    expect(screen.queryByRole('group')).not.toBeInTheDocument();
  });

  it('is loading first, and can be read again after a failure', async () => {
    serve(run());
    const { held, give } = heldBack();
    server.use(
      http.get(
        playerUrl,
        async () => {
          await held;
          return HttpResponse.json({ success: false, message: 'RAW-SERVER-TEXT' }, { status: 500 });
        },
        { once: true }
      )
    );
    const user = await find();
    expect(await screen.findByText("Loading the player's Premium")).toBeInTheDocument();
    give();
    expect(await screen.findByText(again)).toBeInTheDocument();
    expect(screen.queryByText(/RAW-SERVER-TEXT/)).not.toBeInTheDocument();
    await user.click(button('Try Again'));
    expect(await screen.findByText(running)).toBeInTheDocument();
  });
});

describe('changing Premium', () => {
  it('gives a player their first Premium once for a double click', async () => {
    const books = serve();
    const sent = onChange(() => {
      books.player.membership = run({ level: 1, lastChangeId: 42 });
      return HttpResponse.json({ success: true, data: books.player });
    });
    const user = await find();
    await user.type(await screen.findByRole('textbox', { name: 'Months' }), '1');
    await user.dblClick(button('Give 1 month of Lantern'));
    expect(await screen.findByText(nowLantern)).toBeInTheDocument();
    expect(sent).toEqual([['give', { level: 1, months: 1, seen: null }]]);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  const lastRun = run({ active: false, lastChangeId: 39 });
  const neverChanged = run({ lastChangeId: null });
  const presses: [string, Run, (user: User) => Promise<void>, [string, object]][] = [
    [
      'gives Premium again',
      lastRun,
      async (user) => {
        await user.selectOptions(screen.getByRole('combobox', { name: 'Level' }), 'Moonlight');
        await user.type(screen.getByRole('textbox', { name: 'Months' }), '3');
        await user.click(button('Give 3 months of Moonlight'));
      },
      ['give', { level: 2, months: 3, seen: seenOf(lastRun) }],
    ],
    [
      'adds months',
      run(),
      async (user) => {
        await user.type(await monthsToAdd(), '3');
        await user.click(button('Add 3 months'));
      },
      ['add-months', { months: 3, seen: seenOf(run()) }],
    ],
    [
      'adds one month',
      neverChanged,
      async (user) => {
        await user.type(await monthsToAdd(), '1');
        await user.click(button('Add 1 month'));
      },
      ['add-months', { months: 1, seen: seenOf(neverChanged) }],
    ],
    [
      'changes the level',
      run(),
      (user) => user.click(button('Change to Starlight')),
      ['level', { level: 3, seen: seenOf(run()) }],
    ],
    [
      'ends Premium',
      run(),
      (user) => user.click(button('End Premium now')),
      ['end', { seen: seenOf(run()) }],
    ],
  ];
  it.each(presses)('%s, sending back what it was given', async (_what, membership, press, one) => {
    const books = serve(membership);
    const sent = onChange(() => HttpResponse.json({ success: true, data: books.player }));
    const user = await find();
    await screen.findByText(/^Moonrise ha/);
    await press(user);
    await waitFor(() => expect(sent).toEqual([one]));
  });

  it('reads the player, the list, the ledger and the tokens again after a change', async () => {
    const books = serve(run());
    const readAgain = vi.spyOn(queryClient, 'invalidateQueries');
    onChange(() => {
      books.player.membership = run({ level: 3, lastChangeId: 42 });
      books.members = [{ userId: 'moon-1', username: 'Moonrise', level: 3, endsAt }];
      return HttpResponse.json({ success: true, data: books.player });
    });
    const user = await find();
    await screen.findByText(running);
    await user.click(button('Change to Starlight'));
    expect(
      await screen.findByText('Moonrise has Starlight Premium until January 28, 2027.')
    ).toBeInTheDocument();
    expect(
      await screen.findByText('Moonrise: Starlight, until January 28, 2027')
    ).toBeInTheDocument();
    const keys = readAgain.mock.calls.map(([filter]) => filter?.queryKey);
    expect(keys).toContainEqual(['staff', 'log']);
    expect(keys).toContainEqual(['staff', 'premium-tokens', 'moon-1']);
  });

  it('turns every button off while one change waits', async () => {
    const books = serve(run());
    const { held, give } = heldBack();
    onChange(async () => {
      await held;
      return HttpResponse.json({ success: true, data: books.player });
    });
    const user = await find();
    await user.type(await monthsToAdd(), '3');
    await user.click(button('Change to Lantern'));
    for (const one of player().getAllByRole('button')) expect(one).toBeDisabled();
    give();
    await waitFor(() => expect(button('End Premium now')).toBeEnabled());
  });

  it('empties the months once they were added', async () => {
    const books = serve(run());
    onChange(() => HttpResponse.json({ success: true, data: books.player }));
    const user = await find();
    const box = await monthsToAdd();
    await user.type(box, '3');
    await user.click(button('Add 3 months'));
    await waitFor(() => expect(box).toHaveValue(''));
  });

  it('sends nothing for months that are not a number, or are too many', async () => {
    serve(run());
    const sent = onChange(() => refusal('invalidRequest', 400));
    const user = await find();
    const box = await monthsToAdd();
    for (const typed of ['0', '1.5', '-5', 'five', '96001', '9'.repeat(400)]) {
      await user.clear(box);
      await user.click(box);
      await user.paste(typed);
      await user.keyboard('{Enter}');
      expect(button('Add months')).toBeDisabled();
    }
    expect(screen.getByText('That is too many months.')).toBeInTheDocument();
    expect(sent).toEqual([]);
  });

  it.each([
    ['changedMeanwhile', 409, changed],
    ['premiumEnded', 409, 'This Premium has ended. Give it again to start a new one.'],
    ['alreadyPremium', 409, 'This player already has Premium.'],
    ['recipientNotAPlayer', 403, 'Premium goes only to player accounts.'],
    ['playerNotFound', 404, 'That player could not be found.'],
    ['tooManyMonths', 400, 'That is too many months.'],
    ['walletFull', 400, 'This player cannot hold more tokens.'],
  ])('says why when the server refuses it: %s', async (code, status, words) => {
    serve(run());
    onChange(() => refusal(code, status));
    const user = await find();
    await screen.findByText(running);
    await user.click(button('Change to Lantern'));
    expect(await screen.findByText(words)).toBeInTheDocument();
    expect(screen.queryByText(/RAW-SERVER-TEXT/)).not.toBeInTheDocument();
  });

  it("never shows the server's own words for a code it does not know", async () => {
    serve(run());
    onChange(() => refusal('somethingNew', 409));
    const user = await find();
    await screen.findByText(running);
    await user.click(button('End Premium now'));
    expect(await player().findByRole('alert')).not.toBeEmptyDOMElement();
    expect(screen.queryByText(/RAW-SERVER-TEXT|somethingNew/)).not.toBeInTheDocument();
  });

  it('keeps the refusal beside what is true now, and the next press sends that', async () => {
    const books = serve(run());
    const other = run({ level: 1, lastChangeId: 43 });
    const sent = onChange(() => {
      books.player.membership = other;
      return refusal('changedMeanwhile', 409);
    });
    const user = await find();
    await screen.findByText(running);
    await user.click(button('End Premium now'));
    expect(await screen.findByText(nowLantern)).toBeInTheDocument();
    expect(await screen.findByText(changed)).toBeInTheDocument();
    await waitFor(() => expect(button('End Premium now')).toBeEnabled());
    await user.click(button('End Premium now'));
    await waitFor(() => expect(sent).toHaveLength(2));
    expect(sent[1]).toEqual(['end', { seen: seenOf(other) }]);
  });

  it('does not say to try again when the change was made and only the answer was lost', async () => {
    const books = serve(run());
    onChange(() => {
      books.player.membership = run({ endsAt: '2027-04-28T04:00:00.000Z', lastChangeId: 42 });
      return HttpResponse.json({ success: false }, { status: 500 });
    });
    const user = await find();
    await user.type(await monthsToAdd(), '3');
    await user.click(button('Add 3 months'));
    expect(
      await screen.findByText('Moonrise has Moonlight Premium until April 28, 2027.')
    ).toBeInTheDocument();
    expect(await screen.findByText(changed)).toBeInTheDocument();
    expect(screen.queryByText(again)).not.toBeInTheDocument();
  });

  it('says to try again when the change was not made', async () => {
    serve(run());
    onChange(() => HttpResponse.json({ success: false }, { status: 500 }));
    const user = await find();
    await screen.findByText(running);
    await user.click(button('End Premium now'));
    expect(await screen.findByText(again)).toBeInTheDocument();
  });

  it('hands a lapsed check-in back to the office', async () => {
    serve(run());
    onChange(() =>
      HttpResponse.json({ success: false, code: 'staffCheckinRequired' }, { status: 403 })
    );
    const onCheckinRequired = vi.fn();
    const user = await find(onCheckinRequired);
    await screen.findByText(running);
    await user.click(button('End Premium now'));
    await waitFor(() => expect(onCheckinRequired).toHaveBeenCalled());
  });
});

describe('everyone with Premium', () => {
  const list = () => within(screen.getByRole('region', { name: 'Everyone with Premium' }));

  it('is in the order of the server, and "Look up" opens that player above', async () => {
    const books = serve(run());
    books.members = [
      { userId: 'moon-1', username: 'Moonrise', level: 2, endsAt },
      { userId: 'dew-2', username: 'Dewfall', level: 3, endsAt: '2027-03-01T05:00:00.000Z' },
    ];
    const user = show();
    await screen.findByText('Moonrise: Moonlight, until January 28, 2027');
    const rows = list().getAllByRole('listitem');
    expect(rows.map((line) => line.textContent)).toEqual([
      'Moonrise: Moonlight, until January 28, 2027Look up',
      'Dewfall: Starlight, until March 1, 2027Look up',
    ]);
    const [first] = list().getAllByRole('button', { name: 'Look up' });
    expect(first).toHaveAccessibleDescription('Moonrise: Moonlight, until January 28, 2027');
    await user.click(first);
    expect(await screen.findByText(running)).toBeInTheDocument();
    expect(screen.getByRole('group', { name: "The player's Premium" })).toHaveFocus();
    expect(screen.getByRole('textbox', { name: "Player's username" })).toHaveValue('Moonrise');

    // Pressed again, it reads that player afresh.
    books.player.membership = run({ level: 1, lastChangeId: 50 });
    await user.click(first);
    expect(await screen.findByText(nowLantern)).toBeInTheDocument();
  });

  it('keeps nothing typed for one player when another is opened', async () => {
    const books = serve(run());
    books.members = [{ userId: 'dew-2', username: 'Dewfall', level: 2, endsAt }];
    const dewfall = { userId: 'dew-2', username: 'Dewfall', isPlayer: true, membership: run() };
    server.use(
      http.get(`${listUrl}/dew-2`, () => HttpResponse.json({ success: true, data: dewfall }))
    );
    const user = await find();
    await user.type(await monthsToAdd(), '3');
    await user.click(await screen.findByRole('button', { name: 'Look up' }));
    await screen.findByText('Dewfall has Moonlight Premium until January 28, 2027.');
    expect(await monthsToAdd()).toHaveValue('');
  });

  it('is loading first, and can be read again after a failure', async () => {
    serve();
    server.use(
      http.get(
        listUrl,
        () => HttpResponse.json({ success: false, message: 'RAW-SERVER-TEXT' }, { status: 500 }),
        { once: true }
      )
    );
    const user = show();
    expect(screen.getByText('Loading everyone with Premium')).toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: 'Try Again' }));
    expect(await screen.findByText('No one has Premium.')).toBeInTheDocument();
    expect(screen.queryByText(/RAW-SERVER-TEXT/)).not.toBeInTheDocument();
  });
});

describe('a press whose answer was lost', () => {
  const april = '2027-04-28T04:00:00.000Z';
  const nowApril = 'Moonrise has Moonlight Premium until April 28, 2027.';
  const lost = () => HttpResponse.json({ success: false }, { status: 500 });

  it('empties the months once the refresh shows they were added, so none are added twice', async () => {
    const books = serve(run());
    const sent = onChange(() => {
      books.player.membership = run({ endsAt: april, lastChangeId: 42 });
      return lost();
    });
    const user = await find();
    const box = await monthsToAdd();
    await user.type(box, '3');
    await user.click(button('Add 3 months'));
    expect(await screen.findByText(nowApril)).toBeInTheDocument();
    await waitFor(() => expect(button('End Premium now')).toBeEnabled());
    expect(box).toHaveValue('');
    expect(button('Add months')).toBeDisabled();
    await user.click(box);
    await user.keyboard('{Enter}');
    expect(sent).toHaveLength(1);
    expect(screen.getByText(changed)).toBeInTheDocument();
  });

  it('empties them also when the change shows only on a later read', async () => {
    const books = serve(run());
    onChange(() => {
      books.player.membership = run({ endsAt: april, lastChangeId: 42 });
      server.use(http.get(playerUrl, lost, { once: true }));
      return lost();
    });
    const user = await find();
    const box = await monthsToAdd();
    await user.type(box, '3');
    await user.click(button('Add 3 months'));
    expect(await screen.findByText(/^Could not refresh the player's Premium/)).toBeInTheDocument();
    // Nothing is known yet: the amount stays for another try.
    expect(box).toHaveValue('3');
    await user.click(button('Try again'));
    expect(await screen.findByText(nowApril)).toBeInTheDocument();
    expect(box).toHaveValue('');
  });

  it.each([
    ['03', '3'],
    ['3', '03'],
  ])('empties them when "%s" was sent and is retyped as "%s"', async (first, retyped) => {
    const books = serve(run());
    onChange(() => {
      books.player.membership = run({ endsAt: april, lastChangeId: 42 });
      server.use(http.get(playerUrl, lost, { once: true }));
      return lost();
    });
    const user = await find();
    const box = await monthsToAdd();
    await user.type(box, first);
    await user.click(button('Add 3 months'));
    expect(await screen.findByText(/^Could not refresh the player's Premium/)).toBeInTheDocument();
    await user.clear(box);
    await user.type(box, retyped);
    await user.click(button('Try again'));
    expect(await screen.findByText(nowApril)).toBeInTheDocument();
    expect(box).toHaveValue('');
    expect(button('Add months')).toBeDisabled();
  });

  it('empties them when the press was refused because someone else changed it', async () => {
    const books = serve(run());
    onChange(() => {
      books.player.membership = run({ endsAt: april, lastChangeId: 43 });
      return refusal('changedMeanwhile', 409);
    });
    const user = await find();
    const box = await monthsToAdd();
    await user.type(box, '3');
    await user.click(button('Add 3 months'));
    expect(await screen.findByText(nowApril)).toBeInTheDocument();
    await waitFor(() => expect(box).toHaveValue(''));
  });

  it('keeps the months when the refresh shows that nothing changed', async () => {
    serve(run());
    onChange(lost);
    const user = await find();
    const box = await monthsToAdd();
    await user.type(box, '3');
    await user.click(button('Add 3 months'));
    expect(await screen.findByText(again)).toBeInTheDocument();
    expect(box).toHaveValue('3');
    expect(button('Add 3 months')).toBeEnabled();
  });

  it('empties the months to give when the given Premium was ended before the refresh', async () => {
    const books = serve();
    onChange(() => {
      books.player.membership = run({ level: 1, active: false, lastChangeId: 43 });
      return lost();
    });
    const user = await find();
    const box = await screen.findByRole('textbox', { name: 'Months' });
    await user.type(box, '3');
    await user.click(button('Give 3 months of Lantern'));
    expect(
      await screen.findByText('Moonrise had Lantern Premium. It ended January 28, 2027.')
    ).toBeInTheDocument();
    await waitFor(() => expect(box).toHaveValue(''));
    expect(button('Give Premium')).toBeDisabled();
  });

  it('leaves no amount to give again once the gift shows', async () => {
    const books = serve();
    onChange(() => {
      books.player.membership = run({ level: 1, lastChangeId: 42 });
      return lost();
    });
    const user = await find();
    await user.type(await screen.findByRole('textbox', { name: 'Months' }), '3');
    await user.click(button('Give 3 months of Lantern'));
    expect(await screen.findByText(nowLantern)).toBeInTheDocument();
    expect(await monthsToAdd()).toHaveValue('');
    expect(screen.queryByRole('textbox', { name: 'Months' })).not.toBeInTheDocument();
  });

  it.each([
    [
      'Change to Starlight',
      run({ level: 3, lastChangeId: 42 }),
      ['Add months', 'Change to Lantern', 'Change to Moonlight', 'End Premium now'],
    ],
    ['End Premium now', run({ active: false, lastChangeId: 42 }), ['Give Premium']],
  ])('takes "%s" away once it shows as done', async (name, after, left) => {
    const books = serve(run());
    onChange(() => {
      books.player.membership = after;
      return lost();
    });
    const user = await find();
    await screen.findByText(running);
    await user.click(button(name));
    await waitFor(() => expect(buttonsOf()).toEqual(left));
  });
});
