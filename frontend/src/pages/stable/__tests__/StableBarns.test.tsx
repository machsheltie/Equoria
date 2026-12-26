/**
 * The player's own barns as pills on the stable page (Equoria-7ho8q.6.11).
 * Everything the earlier barn rail could do has a test here. The row, the page's
 * memory and the barn calls are the real ones; only the network answers are given.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { lazy, type ComponentType } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, delay, http } from 'msw';
import type { HorseListItemDto } from '@/lib/api-client';
import { server } from '@/test/msw/server';
import { ToolsPage } from './stableToolsHarness';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const barnsAddress = `${base}/api/v1/custom-barns`;

interface Barn {
  id: number;
  name: string;
  isActive: boolean;
}
let slots: number;
let barns: Barn[];
/** Which barn each horse stands in. */
let homes: Record<number, number | null>;
let calls: string[];

const horseNames: Record<number, string> = { 1: 'Storm Runner', 2: 'Midnight Dream', 3: 'Aster' };
const horses = Object.entries(horseNames).map(([id, name]) => ({
  id: Number(id),
  name,
  sex: 'Mare',
  ageYears: 6,
  healthStatus: 'Good',
  displayedHealth: 'Good',
})) as unknown as HorseListItemDto[];

function roster() {
  const all = horses.map(({ id, name }) => ({ id, name, customBarnId: homes[id] ?? null }));
  return {
    slots,
    horses: all,
    barns: barns.map((barn) => ({
      ...barn,
      horses: all.filter((horse) => horse.customBarnId === barn.id),
    })),
  };
}

const done = (data: unknown = {}) => HttpResponse.json({ success: true, data });
const refused = (message: string, status: number) =>
  HttpResponse.json({ success: false, message }, { status });

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  slots = 3;
  barns = [
    { id: 20, name: 'Sales Prospects', isActive: false },
    { id: 21, name: 'Show String', isActive: true },
  ];
  homes = { 1: 20, 2: 21, 3: null };
  calls = [];
  server.use(
    http.get(barnsAddress, () => done(roster())),
    http.post(barnsAddress, async ({ request }) => {
      const { name } = (await request.json()) as { name: string };
      calls.push(`make:${name}`);
      const barn = { id: 30 + barns.length, name: name.trim(), isActive: false };
      barns = [...barns, barn];
      return done(barn);
    }),
    http.patch(`${barnsAddress}/:barnId`, async ({ request, params }) => {
      const { name } = (await request.json()) as { name: string };
      calls.push(`rename:${String(params.barnId)}:${name}`);
      barns = barns.map((barn) => (barn.id === Number(params.barnId) ? { ...barn, name } : barn));
      return done();
    }),
    http.put(`${barnsAddress}/:barnId/active`, ({ params }) => {
      calls.push(`active:${String(params.barnId)}`);
      barns = barns.map((barn) => ({ ...barn, isActive: barn.id === Number(params.barnId) }));
      return done();
    }),
    http.delete(`${barnsAddress}/active`, () => {
      calls.push('active:none');
      barns = barns.map((barn) => ({ ...barn, isActive: false }));
      return done(null);
    }),
    http.put(`${barnsAddress}/:barnId/horses/:horseId`, ({ params }) => {
      calls.push(`move:${String(params.horseId)}:${String(params.barnId)}`);
      homes[Number(params.horseId)] = Number(params.barnId);
      return done();
    }),
    http.delete(`${barnsAddress}/horses/:horseId`, ({ params }) => {
      calls.push(`out:${String(params.horseId)}`);
      homes[Number(params.horseId)] = null;
      return done();
    }),
    http.delete(`${barnsAddress}/:barnId`, ({ params }) => {
      calls.push(`remove:${String(params.barnId)}`);
      barns = barns.filter((barn) => barn.id !== Number(params.barnId));
      return done({ deleted: true });
    })
  );
});
afterEach(() => {
  vi.restoreAllMocks();
  window.history.replaceState(null, '', '/');
});

function show(link = '') {
  window.history.replaceState(null, '', `/stable${link}`);
  return render(<ToolsPage horses={horses} assignments={[]} readsBarns />);
}
const row = () => screen.findByRole('region', { name: 'Your Barns' });
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const pill = (name: string) => screen.findByRole('button', { name: new RegExp(`^${name}, `) });
const shownHorses = () =>
  within(screen.getByRole('list', { name: 'Horses' }))
    .queryAllByRole('listitem')
    .map((item) => item.textContent);

describe('the row of barns', () => {
  it('shows each barn with its count, the Active one, and the spaces in use', async () => {
    show();
    expect(await pill('Sales Prospects')).toHaveAccessibleName('Sales Prospects, 1 horse');
    expect(await pill('Show String')).toHaveAccessibleName('Show String, 1 horse, Active');
    expect(await row()).toHaveTextContent('2 of 3 barn spaces in use');
  });

  it('stands above the tabs', async () => {
    show();
    const tabs = screen.getByRole('tablist');
    expect((await row()).compareDocumentPosition(tabs)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it('is not there for a player without barn spaces', async () => {
    slots = 0;
    barns = [];
    let reads = 0;
    server.use(
      http.get(barnsAddress, () => {
        reads += 1;
        return done(roster());
      })
    );
    show();
    await waitFor(() => expect(reads).toBe(1));
    await screen.findByText('Storm Runner');
    expect(screen.queryByRole('region', { name: 'Your Barns' })).not.toBeInTheDocument();
    expect(screen.queryByText(/barn/i)).not.toBeInTheDocument();
  });

  it('offers only New Barn to a player whose spaces are all empty', async () => {
    barns = [];
    homes = {};
    show();
    const buttons = within(await row()).getAllByRole('button');
    expect(buttons.map((each) => each.textContent)).toEqual(['New Barn']);
  });

  it('opens a barn: its horses, its pill pressed and no tab lit', async () => {
    const user = userEvent.setup();
    show();
    await user.click(await pill('Show String'));
    expect(await pill('Show String')).toHaveAttribute('aria-pressed', 'true');
    expect(await pill('Sales Prospects')).toHaveAttribute('aria-pressed', 'false');
    expect(shownHorses()).toEqual(['Midnight Dream']);
    expect(window.location.search).toBe('?barn=21');
    expect(screen.queryByRole('tab', { selected: true })).not.toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'All' }));
    expect(await pill('Show String')).toHaveAttribute('aria-pressed', 'false');
    expect(shownHorses()).toHaveLength(3);
  });

  it('says so when the barns could not be read, and reads them again', async () => {
    let isDown = true;
    server.use(http.get(barnsAddress, () => (isDown ? refused('No.', 500) : done(roster()))));
    const user = userEvent.setup();
    show();
    expect(await screen.findByText('Your barns could not be loaded.')).toBeInTheDocument();
    isDown = false;
    await user.click(button('Try Again'));
    expect(await pill('Show String')).toBeInTheDocument();
  });

  it('keeps the first barns, the open one and the Active one when there are many', async () => {
    slots = 14;
    barns = Array.from({ length: 14 }, (_, index) => ({
      id: 100 + index,
      name: `Barn ${index + 1}`,
      isActive: index === 12,
    }));
    const user = userEvent.setup();
    show('?barn=111');
    await pill('Barn 12');
    const names = () =>
      screen
        .getAllByRole('button', { name: /^Barn \d+, / })
        .map((each) => each.getAttribute('data-barn'));
    expect(names()).toEqual(['100', '101', '102', '103', '104', '105', '111', '112']);
    await user.click(button('All 14 Barns'));
    expect(names()).toHaveLength(14);
    await user.click(button('Fewer Barns'));
    expect(names()).toHaveLength(8);
  });
});

describe('making a barn', () => {
  it('names it, shows it and hands focus to its pill', async () => {
    const user = userEvent.setup();
    show();
    await row();
    await user.click(button('New Barn'));
    const name = screen.getByRole('textbox', { name: 'Name your new barn' });
    expect(name).toHaveFocus();
    // Equoria-usyx5: the box no longer uses maxlength, which counts an emoji as two.
    await user.paste('n'.repeat(41));
    expect(name).toHaveValue('n'.repeat(40));
    await user.clear(name);
    expect(button('Create Barn')).toBeDisabled();
    await user.type(name, '   ');
    expect(button('Create Barn')).toBeDisabled();
    await user.type(name, 'Moonlit Broodmares{Enter}');
    await waitFor(async () => expect(await pill('Moonlit Broodmares')).toHaveFocus());
    expect(calls).toEqual(['make:   Moonlit Broodmares']);
    // All three spaces are used now, and nothing opened by itself.
    expect(screen.queryByRole('button', { name: 'New Barn' })).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Name your new barn' })).not.toBeInTheDocument();
    expect(window.location.search).toBe('');
  });

  it('takes a name of 40 emoji, the longest the server accepts (Equoria-usyx5)', async () => {
    const user = userEvent.setup();
    show();
    await row();
    await user.click(button('New Barn'));
    const name = screen.getByRole('textbox', { name: 'Name your new barn' });
    await user.paste('🐎'.repeat(41));
    expect(name).toHaveValue('🐎'.repeat(40));
  });

  it('keeps the name when it fails, and says so without the server words', async () => {
    server.use(http.post(barnsAddress, () => refused('customBarnSlotRequired', 403)));
    const user = userEvent.setup();
    show();
    await row();
    await user.click(button('New Barn'));
    await user.type(screen.getByRole('textbox', { name: 'Name your new barn' }), 'Hay Loft{Enter}');
    expect(await screen.findByRole('alert')).not.toHaveTextContent('customBarnSlotRequired');
    expect(screen.getByRole('textbox', { name: 'Name your new barn' })).toHaveValue('Hay Loft');
  });
});

describe('Edit Barn', () => {
  const open = async (user: ReturnType<typeof userEvent.setup>, name: string) => {
    await user.click(await pill(name));
    await user.click(button('Edit Barn'));
  };

  it('is there only while a barn is open, and closes when another is opened', async () => {
    const user = userEvent.setup();
    show();
    await row();
    expect(screen.queryByRole('button', { name: 'Edit Barn' })).not.toBeInTheDocument();
    await open(user, 'Show String');
    expect(screen.getByRole('textbox', { name: 'Barn name' })).toHaveValue('Show String');
    await user.click(await pill('Sales Prospects'));
    expect(screen.queryByRole('textbox', { name: 'Barn name' })).not.toBeInTheDocument();
    expect(button('Edit Barn')).toHaveAttribute('aria-expanded', 'false');
    await user.click(await pill('Show String'));
    expect(screen.queryByRole('textbox', { name: 'Barn name' })).not.toBeInTheDocument();
  });

  it('renames the barn', async () => {
    const user = userEvent.setup();
    show();
    await open(user, 'Show String');
    const name = screen.getByRole('textbox', { name: 'Barn name' });
    await user.clear(name);
    expect(button('Rename')).toBeDisabled();
    await user.type(name, 'Champions');
    await user.click(button('Rename'));
    expect(await pill('Champions')).toHaveAttribute('aria-pressed', 'true');
    expect(calls).toEqual(['rename:21:Champions']);
  });

  it('makes the barn Active for shows, and clears it', async () => {
    const user = userEvent.setup();
    show();
    await open(user, 'Sales Prospects');
    await user.click(button('Make Active for Shows'));
    await waitFor(async () =>
      expect(await pill('Sales Prospects')).toHaveAccessibleName(/, Active$/)
    );
    expect(await pill('Show String')).not.toHaveAccessibleName(/Active/);
    await user.click(button('Clear Active Barn'));
    await waitFor(() => expect(button('Make Active for Shows')).toBeInTheDocument());
    expect(calls).toEqual(['active:20', 'active:none']);
  });

  it('takes a horse out with one press, and focus goes to the next horse', async () => {
    homes = { 1: 20, 2: 20, 3: 20 };
    const user = userEvent.setup();
    show();
    await open(user, 'Sales Prospects');
    await user.click(button('Take Storm Runner Out'));
    await waitFor(() => expect(button('Take Midnight Dream Out')).toHaveFocus());
    expect(screen.queryByRole('button', { name: 'Take Storm Runner Out' })).not.toBeInTheDocument();
    expect(calls).toEqual(['out:1']);
    await user.keyboard('{Enter}');
    await waitFor(() => expect(button('Take Aster Out')).toHaveFocus());
    await user.keyboard('{Enter}');
    await waitFor(() => expect(screen.getByRole('textbox', { name: 'Barn name' })).toHaveFocus());
    expect(shownHorses()).toEqual([]);
  });

  it('removes the open barn, keeps its horses, and goes back to All', async () => {
    const user = userEvent.setup();
    show();
    await open(user, 'Show String');
    expect(screen.getByText('Its horses stay in your stable.')).toBeInTheDocument();
    await user.click(button('Remove Barn'));
    await waitFor(() =>
      expect(screen.getByRole('tab', { name: 'All' })).toHaveAttribute('aria-selected', 'true')
    );
    expect(calls).toEqual(['remove:21']);
    expect(screen.queryByRole('button', { name: /^Show String/ })).not.toBeInTheDocument();
    expect(shownHorses()).toHaveLength(3);
    expect(window.location.search).toBe('');
    expect(screen.getByRole('heading', { name: 'Your Barns' })).toHaveFocus();
    expect(await row()).toHaveTextContent('1 of 3 barn spaces in use');
  });

  it('keeps the barn when the removal fails, and says so', async () => {
    server.use(http.delete(`${barnsAddress}/:barnId`, () => refused('No.', 409)));
    const user = userEvent.setup();
    show();
    await open(user, 'Show String');
    await user.click(button('Remove Barn'));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(await pill('Show String')).toHaveAttribute('aria-pressed', 'true');
    // A later step that works takes the message away.
    await user.click(button('Rename'));
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
  });

  it('sends one call however often it is pressed', async () => {
    const user = userEvent.setup();
    show();
    await open(user, 'Show String');
    await user.dblClick(button('Remove Barn'));
    await waitFor(() => expect(barns).toHaveLength(1));
    expect(calls).toEqual(['remove:21']);
  });
});

describe('Move a Horse', () => {
  it('moves one horse into any barn, saying where each stands', async () => {
    const user = userEvent.setup();
    show();
    await row();
    await user.click(button('Move a Horse'));
    const horse = screen.getByRole('combobox', { name: 'Horse' });
    expect(horse).toHaveFocus();
    expect(
      within(horse)
        .getAllByRole('option')
        .map((each) => each.textContent)
    ).toEqual([
      'Choose a horse',
      'Aster',
      'Midnight Dream (in Show String)',
      'Storm Runner (in Sales Prospects)',
    ]);
    expect(button('Move Horse')).toBeDisabled();
    await user.selectOptions(horse, 'Aster');
    expect(button('Move Horse')).toBeDisabled();
    await user.selectOptions(screen.getByRole('combobox', { name: 'To barn' }), 'Show String');
    await user.click(button('Move Horse'));
    expect(await screen.findByRole('button', { name: /^Show String, 2 horses/ })).toBeVisible();
    expect(calls).toEqual(['move:3:21']);
    // Ready for the next horse, to the same barn.
    await waitFor(() => expect(horse).toHaveFocus());
    expect(horse).toHaveValue('');
    expect(screen.getByRole('combobox', { name: 'To barn' })).toHaveValue('21');
  });

  it('starts with the open barn, and is not there without horses', async () => {
    const user = userEvent.setup();
    const page = show('?barn=20');
    await pill('Sales Prospects');
    await user.click(button('Move a Horse'));
    expect(screen.getByRole('combobox', { name: 'To barn' })).toHaveValue('20');
    page.unmount();

    server.use(http.get(barnsAddress, () => done({ ...roster(), horses: [] })));
    show();
    await row();
    expect(screen.queryByRole('button', { name: 'Move a Horse' })).not.toBeInTheDocument();
  });
});

describe('when the horses come back later than the barns', () => {
  // The form is gone from the page by then; what follows must still happen.
  beforeEach(() => {
    server.use(
      http.get(`${base}/api/v1/horses`, async () => {
        if (calls.length > 0) await delay(150);
        return HttpResponse.json({
          success: true,
          data: [],
          pageInfo: { hasMore: false, nextCursor: null },
        });
      })
    );
  });

  it('removing a barn still leaves its address, and the next action works', async () => {
    const user = userEvent.setup();
    show('?barn=21');
    await pill('Show String');
    await user.click(button('Edit Barn'));
    await user.click(button('Remove Barn'));
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /^Show String/ })).not.toBeInTheDocument()
    );
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Your Barns' })).toHaveFocus());
    expect(window.location.search).toBe('');
    await user.click(button('New Barn'));
    await user.type(screen.getByRole('textbox', { name: 'Name your new barn' }), 'Hay Loft{Enter}');
    expect(await pill('Hay Loft')).toBeInTheDocument();
  });

  it('filling the last space still hands focus to the new barn', async () => {
    const user = userEvent.setup();
    show();
    await row();
    await user.click(button('New Barn'));
    await user.type(screen.getByRole('textbox', { name: 'Name your new barn' }), 'Hay Loft{Enter}');
    await waitFor(async () => expect(await pill('Hay Loft')).toHaveFocus());
    await user.click(await pill('Hay Loft'));
    await user.click(button('Edit Barn'));
    await user.click(button('Make Active for Shows'));
    await waitFor(() => expect(calls).toHaveLength(2));
  });
});

/** Holds the answer to a call back until the test lets it through. */
function held() {
  let release = () => {};
  const until = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { until, release };
}
const settled = () => new Promise((resolve) => setTimeout(resolve, 100));

describe('leaving the page while a barn is being removed', () => {
  const pages: [string, () => ComponentType][] = [
    ['a page already there', () => () => <h1>The World</h1>],
    // The stable stays drawn until the next page has arrived.
    ['a page still on its way', () => lazy(() => new Promise<never>(() => {}))],
  ];

  it.each(pages)('does not pull the player back from %s', async (_, page) => {
    const answer = held();
    server.use(
      http.delete(`${barnsAddress}/:barnId`, async () => {
        await answer.until;
        calls.push('remove:21');
        barns = barns.filter((barn) => barn.id !== 21);
        return done({ deleted: true });
      })
    );
    window.history.replaceState(null, '', '/stable?barn=21');
    render(<ToolsPage horses={horses} assignments={[]} readsBarns elsewhere={page()} />);
    const user = userEvent.setup();
    await pill('Show String');
    await user.click(button('Edit Barn'));
    await user.click(button('Remove Barn'));
    await user.click(screen.getByRole('link', { name: 'World' }));
    expect(window.location.pathname).toBe('/world');
    answer.release();
    await waitFor(() => expect(calls).toEqual(['remove:21']));
    await settled();
    expect(window.location.pathname).toBe('/world');
  });

  it('keeps the sort order chosen after Back, before the remove ended', async () => {
    const answer = held();
    server.use(
      http.delete(`${barnsAddress}/:barnId`, async () => {
        await answer.until;
        barns = barns.filter((barn) => barn.id !== 21);
        return done({ deleted: true });
      })
    );
    window.history.replaceState(null, '', '/stable?barn=21');
    render(
      <ToolsPage horses={horses} assignments={[]} readsBarns elsewhere={() => <h1>The World</h1>} />
    );
    const user = userEvent.setup();
    await pill('Show String');
    await user.click(button('Edit Barn'));
    await user.click(button('Remove Barn'));
    await user.click(screen.getByRole('link', { name: 'World' }));
    await screen.findByRole('heading', { name: 'The World' });
    act(() => window.history.back());
    await user.selectOptions(
      await screen.findByRole('combobox', { name: 'Sort horses' }),
      'Sort: Name, Z–A'
    );
    expect(window.location.search).toContain('order=name-desc');
    answer.release();
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /^Show String/ })).not.toBeInTheDocument()
    );
    await settled();
    expect(window.location.search).toContain('order=name-desc');
    expect(screen.getByRole('tab', { name: 'All' })).toHaveAttribute('aria-selected', 'true');
    expect(shownHorses()).toEqual(['Storm Runner', 'Midnight Dream', 'Aster']);
  });
});

describe('a barn call that ends after the player has moved on', () => {
  const makeSlowly = () => {
    const answer = held();
    server.use(
      http.post(barnsAddress, async () => {
        await answer.until;
        barns = [...barns, { id: 32, name: 'Hay Loft', isActive: false }];
        return done(barns[2]);
      })
    );
    return answer;
  };
  const removeSlowly = () => {
    const answer = held();
    server.use(
      http.delete(`${barnsAddress}/:barnId`, async () => {
        await answer.until;
        barns = barns.filter((barn) => barn.id !== 21);
        return done({ deleted: true });
      })
    );
    return answer;
  };

  it.each(['Move a Horse', 'New Barn'])(
    'making a barn leaves %s, opened since, as it is',
    async (opened) => {
      slots = 4; // A space is still free afterwards, so New Barn stays.
      const answer = makeSlowly();
      const user = userEvent.setup();
      show();
      await row();
      await user.click(button('New Barn'));
      await user.type(screen.getByRole('textbox', { name: 'Name your new barn' }), 'Hay{Enter}');
      // Pressed once more, New Barn is closed first and opened again.
      if (opened === 'New Barn') await user.click(button('Close'));
      await user.click(button(opened));
      const field = () =>
        opened === 'New Barn'
          ? screen.getByRole('textbox', { name: 'Name your new barn' })
          : screen.getByRole('combobox', { name: 'Horse' });
      expect(field()).toHaveFocus();
      answer.release();
      await pill('Hay Loft');
      await settled();
      expect(field()).toHaveFocus();
    }
  );

  it('removing a barn leaves a form opened since, and still goes to All', async () => {
    const answer = removeSlowly();
    const user = userEvent.setup();
    show('?barn=21');
    await pill('Show String');
    await user.click(button('Edit Barn'));
    await user.click(button('Remove Barn'));
    await user.click(button('Move a Horse'));
    answer.release();
    await waitFor(() => expect(window.location.search).toBe(''));
    await settled();
    expect(screen.getByRole('combobox', { name: 'Horse' })).toHaveFocus();
  });

  it('removing a barn leaves focus on the pill of a barn pressed since', async () => {
    const answer = removeSlowly();
    const user = userEvent.setup();
    show('?barn=21');
    await pill('Show String');
    await user.click(button('Edit Barn'));
    await user.click(button('Remove Barn'));
    await user.click(await pill('Sales Prospects'));
    answer.release();
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /^Show String/ })).not.toBeInTheDocument()
    );
    await settled();
    expect(await pill('Sales Prospects')).toHaveFocus();
    expect(window.location.search).toBe('?barn=20');
  });

  it('taking a horse out leaves focus on another button pressed for since', async () => {
    homes = { 1: 20, 2: 20, 3: 20 };
    const answer = held();
    server.use(
      http.delete(`${barnsAddress}/horses/:horseId`, async () => {
        await answer.until;
        homes[1] = null;
        return done();
      })
    );
    const user = userEvent.setup();
    show('?barn=20');
    await pill('Sales Prospects');
    await user.click(button('Edit Barn'));
    await user.click(button('Take Storm Runner Out'));
    button('Take Aster Out').focus();
    answer.release();
    await waitFor(() =>
      expect(
        screen.queryByRole('button', { name: 'Take Storm Runner Out' })
      ).not.toBeInTheDocument()
    );
    await settled();
    expect(button('Take Aster Out')).toHaveFocus();
  });

  it('removing a barn leaves the player in another barn they opened since', async () => {
    const answer = removeSlowly();
    const user = userEvent.setup();
    show('?barn=21');
    await pill('Show String');
    await user.click(button('Edit Barn'));
    await user.click(button('Remove Barn'));
    await user.click(await pill('Sales Prospects'));
    await user.click(button('Edit Barn'));
    answer.release();
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /^Show String/ })).not.toBeInTheDocument()
    );
    await settled();
    expect(window.location.search).toBe('?barn=20');
    expect(screen.getByRole('textbox', { name: 'Barn name' })).toHaveValue('Sales Prospects');
  });
});

describe('Try Again from the keyboard', () => {
  async function press() {
    let answer = held();
    let isDown = true;
    let isFirst = true;
    server.use(
      http.get(barnsAddress, async () => {
        if (!isFirst) await answer.until;
        isFirst = false;
        return isDown ? refused('No.', 500) : done(roster());
      })
    );
    const user = userEvent.setup();
    show();
    await screen.findByText('Your barns could not be loaded.');
    button('Try Again').focus();
    await user.keyboard('{Enter}');
    await settled();
    return {
      user,
      fails: () => {
        answer.release();
        answer = held();
      },
      works: () => {
        isDown = false;
        answer.release();
      },
    };
  }

  it('keeps focus on the button while it reads and when it fails again', async () => {
    const { fails } = await press();
    expect(button('Try Again')).toHaveFocus();
    fails();
    await settled();
    expect(button('Try Again')).toHaveFocus();
  });

  it('hands focus to Your Barns once they are read', async () => {
    const { works } = await press();
    works();
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Your Barns' })).toHaveFocus());
  });

  it('hands focus to the open tab for a player without barn spaces', async () => {
    slots = 0;
    barns = [];
    const { works } = await press();
    works();
    await waitFor(() => expect(screen.getByRole('tab', { name: 'All' })).toHaveFocus());
    expect(screen.queryByRole('button', { name: 'Try Again' })).not.toBeInTheDocument();
  });

  it('leaves a player who has gone elsewhere where they are', async () => {
    const { user, works } = await press();
    await user.click(screen.getByRole('tab', { name: 'All' }));
    works();
    await row();
    await settled();
    expect(screen.getByRole('tab', { name: 'All' })).toHaveFocus();
  });
});

describe('its small forms', () => {
  it('open one at a time; Escape and Close give focus back', async () => {
    const user = userEvent.setup();
    show('?barn=20');
    await pill('Sales Prospects');
    for (const name of ['New Barn', 'Move a Horse', 'Edit Barn']) {
      await user.click(button(name));
      expect(button(name)).toHaveAttribute('aria-expanded', 'true');
      expect(screen.getAllByRole('button', { name: 'Close' })).toHaveLength(1);
      await user.keyboard('{Escape}');
      expect(screen.queryByRole('button', { name: 'Close' })).not.toBeInTheDocument();
      expect(button(name)).toHaveFocus();

      await user.click(button(name));
      await user.click(button('Close'));
      expect(button(name)).toHaveFocus();
      await user.click(button(name));
    }
  });

  it('close before Refine does when both are open', async () => {
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (query: string) =>
        ({
          matches: query.includes('min-width'),
          media: query,
          addEventListener: () => {},
          removeEventListener: () => {},
        }) as unknown as MediaQueryList
    );
    const user = userEvent.setup();
    show('?mode=portrait');
    await row();
    await user.click(button('Refine'));
    await screen.findByRole('region', { name: 'Refine' });
    await user.click(button('New Barn'));
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('textbox', { name: 'Name your new barn' })).not.toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Refine' })).toBeInTheDocument();
  });
});

describe('its look', () => {
  const read = (file: string) => readFileSync(path.resolve(process.cwd(), 'src', file), 'utf8');

  it('uses only settings that exist, and never slides sideways', () => {
    const css = read('pages/stable/stableBarns.css');
    const defined =
      css +
      read('pages/stable/stableTools.css') +
      read('pages/stable/stableScene.css') +
      read('styles/tokens.css');
    const settings = [...css.matchAll(/var\((--[\w-]+)/g)].map((match) => match[1]);
    expect(settings.length).toBeGreaterThan(5);
    expect(settings.filter((name) => !defined.includes(`${name}:`))).toEqual([]);
    expect(css).not.toMatch(/overflow(-x)?:\s*(auto|scroll)/);
  });
});
