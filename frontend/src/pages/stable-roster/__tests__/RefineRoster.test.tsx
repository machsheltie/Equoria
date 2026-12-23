/**
 * Refine Roster (Equoria-1sx3d.8; wireframe F4, Q-DESK-849 A) on the real frame,
 * with the page's real memory. Sizes, contrast and what covers what are checked
 * in a real browser (tests/e2e/roster-refine.spec.ts).
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { HorseListItemDto } from '@/lib/api-client';
import type { RiderAssignment } from '@/lib/api/types';
import { RefinePage, type RefineStable } from './rosterRefinePage';

const today = new Date().toISOString();
const horse = (id: number, name: string, facts: Record<string, unknown> = {}) => ({
  ...{ id, name, sex: 'Mare', ageYears: 6, temperament: 'Calm', healthStatus: 'Good' },
  ...{ lastFedDate: today, lastShod: today, lastGroomed: today, lastVettedDate: today },
  breed: { id: 1, name: 'Arabian' },
  ...facts,
});
const horses = [
  horse(1, 'Aster'),
  horse(2, 'Birch', { lastFedDate: null, temperament: 'Bold' }),
  horse(3, 'Cedar', { lastFedDate: null, ageYears: 12 }),
  horse(4, 'Dune', { ageYears: 1, sex: 'Filly', breed: { id: 2, name: 'Shire' } }),
] as unknown as HorseListItemDto[];
const assignments = [
  { id: 1, riderId: 7, horseId: 1, riderName: 'Mira', isActive: true },
] as unknown as RiderAssignment[];

function screenIs(kind: 'computer' | 'phone') {
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (query) =>
      ({
        matches: kind === 'computer' && query.includes('min-width'),
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
      }) as unknown as MediaQueryList
  );
}

const show = (link = '', riders?: RefineStable['riders']) => {
  window.history.replaceState(null, '', `/stable${link}`);
  return render(
    <RefinePage horses={horses} trainable={{}} assignments={assignments} riders={riders} />
  );
};
const refine = () => screen.getByRole('button', { name: 'Refine Roster' });
const board = () => screen.getByRole('region', { name: 'Refine Roster' });
const isClosed = () =>
  waitFor(() =>
    expect(screen.queryByRole('region', { name: 'Refine Roster' })).not.toBeInTheDocument()
  );
/** The horses on the page, also under a phone's view. */
const names = () =>
  [...document.querySelectorAll('.roster-portrait__name')].map((name) => name.textContent);
const countOf = (choice: HTMLElement) =>
  Number(
    document.getElementById(choice.getAttribute('aria-describedby')!)!.textContent!.split(' ')[0]
  );

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});
afterEach(() => {
  vi.restoreAllMocks();
  window.history.replaceState(null, '', '/');
});

describe('on a computer', () => {
  beforeEach(() => screenIs('computer'));

  it('has exactly the five filters, the order, and no discipline', async () => {
    const user = userEvent.setup();
    show();
    await user.click(refine());
    const boxes = within(board()).getAllByRole('combobox');
    expect(boxes.map((box) => (box as HTMLSelectElement).labels[0].textContent)).toEqual([
      'Order',
      'Breed',
      'Temperament',
      'Rider',
    ]);
    const groups = within(board()).getAllByRole('group');
    expect(groups.map((group) => group.querySelector('legend')?.textContent)).toEqual([
      'Age',
      'Health and care',
    ]);
    expect(within(board()).queryByRole('checkbox')).not.toBeInTheDocument();
    expect(within(board()).queryByRole('searchbox')).not.toBeInTheDocument();
    expect(board()).not.toHaveTextContent(/discipline/i);
  });

  it('changes the horses at once, and every count is what the choice gives', async () => {
    const user = userEvent.setup();
    show('?refine=open');
    for (const choice of within(board()).getAllByRole('radio')) {
      const promised = countOf(choice);
      await user.click(choice);
      expect(names(), (choice as HTMLInputElement).value).toHaveLength(promised);
      await user.click(within(board()).getByRole('button', { name: 'Clear All' }));
      expect(names()).toHaveLength(4);
    }
    for (const label of ['Breed', 'Temperament', 'Rider']) {
      const box = within(board()).getByLabelText<HTMLSelectElement>(label);
      for (const { value, text } of [...box.options]) {
        await user.selectOptions(box, value);
        expect(text).toBe(`${text.split(' (')[0]} (${names().length})`);
      }
      await user.click(within(board()).getByRole('button', { name: 'Clear All' }));
    }
  });

  it('reads a choice as its words, then its count', () => {
    show('?refine=open');
    const choice = within(board()).getByRole('radio', { name: 'Needs care' });
    expect(choice).toHaveAccessibleDescription('2 horses');
    expect(within(board()).getByRole('radio', { name: 'Under 3' })).toHaveAccessibleDescription(
      '1 horse'
    );
  });

  it('moves focus to its title, and back to the control however it is closed', async () => {
    const user = userEvent.setup();
    show();
    const ways = [
      () => user.click(within(board()).getByRole('button', { name: 'Close Board' })),
      () => user.keyboard('{Escape}'),
      () => user.click(refine()),
      () => act(() => window.history.back()),
    ];
    for (const close of ways) {
      await user.click(refine());
      expect(screen.getByRole('heading', { name: 'Refine Roster' })).toHaveFocus();
      expect(refine()).toHaveAttribute('aria-expanded', 'true');
      await close();
      await isClosed();
      expect(refine()).toHaveFocus();
    }
  });

  it('leaves Escape to a search field with words in it', async () => {
    const user = userEvent.setup();
    show('?refine=open&search=a');
    await user.click(screen.getByRole('searchbox'));
    await user.keyboard('{Escape}');
    expect(board()).toBeInTheDocument();
  });

  it('has no order in the Ledger, whose headings sort it', () => {
    show('?refine=open&mode=ledger');
    expect(within(board()).queryByLabelText('Order')).not.toBeInTheDocument();
  });

  it('says what is on after it closes, and Clear All lifts it', async () => {
    const user = userEvent.setup();
    show('?barn=mares');
    await user.click(refine());
    await user.click(within(board()).getByRole('radio', { name: 'Needs care' }));
    act(() => window.history.back());
    await isClosed();
    expect(screen.getByText('Mares · Needs care: 2 of 3')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Clear All' }));
    expect(screen.queryByText(/Needs care:/)).not.toBeInTheDocument();
    expect(names()).toEqual(['Aster', 'Birch', 'Cedar']);
    expect(refine()).toHaveFocus();
  });
});

describe('when nothing matches', () => {
  beforeEach(() => screenIs('computer'));

  it('lets a choice with a 0 be pressed, names the reason, and the fix works', async () => {
    const user = userEvent.setup();
    show('?barn=mares&refine=open&health=needsCare');
    const none = within(board()).getByRole('radio', { name: 'Under 3' });
    expect(countOf(none)).toBe(0);
    expect(none).toBeEnabled();
    await user.click(none);

    expect(screen.getByRole('heading', { name: 'No mares match these 2 filters' })).toBeVisible();
    expect(
      screen.getByText('You have 3 mares: 2 need care and none are under 3.')
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Remove Under 3' }));
    expect(names()).toEqual(['Birch', 'Cedar']);
    expect(screen.getByRole('tabpanel')).toHaveFocus();
  });

  it('clears everything, the search too', async () => {
    const user = userEvent.setup();
    show('?search=zeph&breed=Arabian');
    await user.click(screen.getByRole('button', { name: 'Clear Search and Filters' }));
    expect(names()).toHaveLength(4);
    expect(window.location.search).toBe('');
  });
});

describe('on a phone', () => {
  beforeEach(() => screenIs('phone'));
  const apply = () => within(board()).getByRole('button', { name: /^Show/ });

  it('changes nothing until it is applied, and then everything at once', async () => {
    const user = userEvent.setup();
    show();
    await user.click(refine());
    expect(apply()).toHaveTextContent('Show all 4 horses');
    await user.selectOptions(within(board()).getByLabelText('Breed'), 'Arabian');
    await user.selectOptions(within(board()).getByLabelText('Order'), 'Oldest first');
    await user.type(within(board()).getByLabelText('Find a horse'), 'e');
    expect(names()).toEqual(['Aster', 'Birch', 'Cedar', 'Dune']);
    expect(window.location.search).toBe('?refine=open');
    expect(apply()).toHaveTextContent('Show 2 of 4 horses');

    await user.click(apply());
    await isClosed();
    expect(names()).toEqual(['Cedar', 'Aster']);
    expect(refine()).toHaveFocus();
    await waitFor(() =>
      expect(Object.fromEntries(new URLSearchParams(window.location.search))).toEqual({
        breed: 'Arabian',
        order: 'oldest',
        search: 'e',
      })
    );
  });

  it('gives everything back on Cancel, Back to Roster and the Back button', async () => {
    const user = userEvent.setup();
    show('?breed=Arabian&order=oldest');
    const before = names();
    const ways = [
      () => user.click(within(board()).getByRole('button', { name: 'Cancel' })),
      () => user.click(within(board()).getByRole('button', { name: 'Back to Roster' })),
      () => act(() => window.history.back()),
    ];
    for (const leave of ways) {
      await user.click(refine());
      expect(within(board()).getByLabelText('Breed')).toHaveValue('Arabian');
      await user.click(within(board()).getByRole('button', { name: /^Clear/ }));
      await user.click(within(board()).getByRole('radio', { name: 'Under 3' }));
      expect(apply()).toHaveTextContent('Show 1 of 4 horses');
      await leave();
      await isClosed();
      expect(names()).toEqual(before);
      expect(window.location.search).toBe('?breed=Arabian&order=oldest');
      expect(refine()).toHaveFocus();
    }
  });

  it('covers the roster: nothing under it can be reached', async () => {
    const user = userEvent.setup();
    show();
    expect(document.querySelectorAll('[inert]')).toHaveLength(0);
    await user.click(refine());
    for (const part of ['.roster-title', '.roster-pinned', '.roster-panel']) {
      expect(document.querySelector(part)!.closest('[inert]'), part).not.toBeNull();
    }
    expect(board().closest('[inert]')).toBeNull();
  });
});

describe('the riders', () => {
  beforeEach(() => screenIs('computer'));

  it('are never counted before they are known', () => {
    show('?refine=open', { assignments: undefined });
    expect(board()).toHaveTextContent('Fetching your riders…');
    expect(within(board()).queryByLabelText('Rider')).not.toBeInTheDocument();
  });

  it('say so when they could not load, and can be tried again', async () => {
    const user = userEvent.setup();
    const onRetryRiders = vi.fn();
    show('?refine=open', { assignments: undefined, ridersFailed: true, onRetryRiders });
    expect(board()).toHaveTextContent('Your riders could not load.');
    await user.click(within(board()).getByRole('button', { name: 'Try Again' }));
    expect(onRetryRiders).toHaveBeenCalledOnce();
  });
});

describe('its look', () => {
  it('uses only authored classes and known settings', () => {
    const read = (file: string) => readFileSync(path.resolve(process.cwd(), 'src', file), 'utf8');
    const folder = 'pages/stable-roster/';
    const css = read(`${folder}refine.css`);
    const rosterCss = read(`${folder}roster.css`); // sets the heights the frame measures
    const defined = css + rosterCss + read('styles/horsePage.css');
    const markup = ['RefineRoster.tsx', 'RefineControls.tsx', 'RosterNoMatch.tsx']
      .map((file) => read(folder + file))
      .join('\n');
    const used = [...markup.matchAll(/className="([^"]+)"/g)].flatMap(([, names]) =>
      names.split(' ')
    );
    expect(used.length).toBeGreaterThan(20);
    expect([...new Set(used)].filter((name) => !defined.includes(`.${name}`))).toEqual([]);
    const settings = [...css.matchAll(/var\((--[\w-]+)/g)].map((match) => match[1]);
    const tokens = read('styles/tokens.css') + rosterCss + css;
    expect(settings.filter((name) => !tokens.includes(`${name}:`))).toEqual([]);
  });
});
