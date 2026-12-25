/**
 * The stable page's tabs and tools (Equoria-7ho8q.6.6), built from Stacey's
 * approved pictures (Q-DESK-1108 A), with Refine and phone search beside them.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { HorseListItemDto } from '@/lib/api-client';
import type { RiderAssignment } from '@/lib/api/types';
import { ToolsPage } from './stableToolsHarness';

/** A real width for the page's own media questions; jsdom has no layout. */
function screenIs(width: number) {
  vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => {
    const size = (kind: string) =>
      new RegExp(`${kind}-width:\\s*([\\d.]+)(px|em)`).exec(query) ?? undefined;
    const px = (found: RegExpExecArray) => Number(found[1]) * (found[2] === 'em' ? 16 : 1);
    const least = size('min');
    const most = size('max');
    return {
      matches:
        (!!least || !!most) && (!least || width >= px(least)) && (!most || width <= px(most)),
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    };
  });
}

const today = new Date().toISOString();

function horse(id: number, name: string, sex: string, ageYears: number, cared = true) {
  return {
    id,
    name,
    sex,
    ageYears,
    breed: { id: id % 2, name: id % 2 ? 'Arabian' : 'Morgan' },
    healthStatus: 'Good',
    displayedHealth: 'Good',
    feedHealth: 'Good',
    lastFedDate: cared ? today : null,
    lastShod: today,
    lastGroomed: today,
    lastVettedDate: today,
  } as unknown as HorseListItemDto;
}

const horses = [
  horse(1, 'Bramble', 'Mare', 7),
  horse(2, 'Aster', 'Stallion', 9, false),
  horse(3, 'Dune', 'Filly', 1),
  horse(4, 'Cinder', 'Colt', 2, false),
  horse(5, 'Elder', 'Mare', 22),
];
const assignments: RiderAssignment[] = [];

function show(link = '', width = 1440, stable: HorseListItemDto[] | null = horses) {
  screenIs(width);
  window.history.replaceState(null, '', `/stable${link}`);
  return render(<ToolsPage horses={stable ?? undefined} assignments={assignments} />);
}

const names = () =>
  within(screen.getByRole('list', { name: 'Horses' }))
    .queryAllByRole('listitem')
    .map((item) => item.textContent);
const tab = (name: string) => screen.getByRole('tab', { name });
/** What is seen on each tab, without the words only a screen reader gets. */
const tabWords = () =>
  screen.getAllByRole('tab').map((each) => {
    const seen = each.cloneNode(true) as HTMLElement;
    seen.querySelectorAll('.stable-spoken').forEach((spoken) => spoken.remove());
    return seen.textContent;
  });
const careButton = () => screen.getByRole('button', { name: 'Needs Care' });
const refine = () => screen.getByRole('button', { name: /^Refine(,|$)/ });
const board = () => screen.getByRole('region', { name: 'Refine' });
const noBoard = () =>
  waitFor(() => expect(screen.queryByRole('region', { name: 'Refine' })).not.toBeInTheDocument());

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});
afterEach(() => {
  vi.restoreAllMocks();
  window.history.replaceState(null, '', '/');
});

describe('the tabs', () => {
  const whole = [
    'All (5)',
    'Stallions (1)',
    'Mares (1)',
    'Colts (1)',
    'Fillies (1)',
    'Retired (1)',
  ];

  it('stand in the drawn order, each with its count of the whole stable', () => {
    show();
    expect(tabWords()).toEqual(whole);
    expect(tab('Mares')).toHaveAccessibleDescription('1 horse');
    expect(tab('All')).toHaveAccessibleDescription('5 horses');
    expect(tab('All')).toHaveAttribute('aria-selected', 'true');
  });

  it('keep those counts under Needs Care, a search and a tab', async () => {
    const user = userEvent.setup();
    show();
    await user.click(careButton());
    await user.type(screen.getByRole('searchbox', { name: 'Find a horse' }), 'ast');
    await user.click(tab('Mares'));
    expect(tabWords()).toEqual(whole);
  });

  it('move and choose with the arrow keys, Home and End', async () => {
    const user = userEvent.setup();
    show();
    tab('All').focus();
    await user.keyboard('{ArrowRight}');
    expect(tab('Stallions')).toHaveFocus();
    expect(tab('Stallions')).toHaveAttribute('aria-selected', 'true');
    await waitFor(() => expect(names()).toEqual(['Aster']));
    await user.keyboard('{End}');
    expect(tab('Retired')).toHaveFocus();
    await user.keyboard('{ArrowRight}');
    expect(tab('All')).toHaveFocus();
    await user.keyboard('{ArrowLeft}');
    expect(tab('Retired')).toHaveFocus();
  });

  it('show a dash, never 0, before the horses have arrived', () => {
    show('', 1440, null);
    expect(tabWords()).toEqual(
      ['All', 'Stallions', 'Mares', 'Colts', 'Fillies', 'Retired'].map((name) => `${name} (–)`)
    );
    expect(tab('All')).toHaveAccessibleDescription('not counted yet');
  });
});

describe('the sort, on a computer', () => {
  const sort = () => screen.getByRole('combobox', { name: 'Sort horses' });

  it('is by age, youngest first, until the player says otherwise', () => {
    show();
    expect(sort()).toHaveDisplayValue('Sort: Age');
    expect(names()).toEqual(['Dune', 'Cinder', 'Bramble', 'Aster', 'Elder']);
  });

  it('goes by age and by name, both ways', async () => {
    const user = userEvent.setup();
    show();
    await user.selectOptions(sort(), 'Sort: Age, oldest first');
    expect(names()).toEqual(['Elder', 'Aster', 'Bramble', 'Cinder', 'Dune']);
    await user.selectOptions(sort(), 'Sort: Name');
    expect(names()).toEqual(['Aster', 'Bramble', 'Cinder', 'Dune', 'Elder']);
    await user.selectOptions(sort(), 'Sort: Name, Z–A');
    expect(names()).toEqual(['Elder', 'Dune', 'Cinder', 'Bramble', 'Aster']);
    expect(window.location.search).toBe('?order=name-desc');
  });

  it("sorts the list view by the list's own order, and names another column", async () => {
    const user = userEvent.setup();
    show('?mode=ledger');
    expect(sort()).toHaveDisplayValue('Sort: Name');
    expect(screen.getByText('Sorted: Horse, A–Z')).toBeInTheDocument();
    expect(screen.getByText('Tap a heading to sort')).toBeInTheDocument();
    await user.selectOptions(sort(), 'Sort: Age, oldest first');
    expect(window.location.search).toBe('?mode=ledger&column=age&direction=descending');
    expect(screen.getByText('Sorted: Age, oldest first')).toHaveAttribute('aria-live', 'polite');
  });

  it('says which column a heading chose', () => {
    show('?mode=ledger&column=speed');
    expect(sort()).toHaveDisplayValue('Sort: Speed');
  });
});

describe('the sort, on a phone', () => {
  const age = () => screen.getByRole('button', { name: /^Sort: Age/ });
  const name = () => screen.getByRole('button', { name: /^Sort: Name/ });

  it('has two pills that turn their own order round', async () => {
    const user = userEvent.setup();
    show('', 390);
    expect(screen.queryByRole('combobox', { name: 'Sort horses' })).not.toBeInTheDocument();
    expect(age()).toHaveAccessibleName('Sort: Age, youngest first');
    expect(age()).toHaveAttribute('aria-pressed', 'true');
    expect(name()).toHaveAttribute('aria-pressed', 'false');

    await user.click(age());
    expect(age()).toHaveAccessibleName('Sort: Age, oldest first');
    expect(names()?.[0]).toBe('Elder');
    await user.click(name());
    expect(name()).toHaveAccessibleName('Sort: Name, A to Z');
    expect(names()?.[0]).toBe('Aster');
    await user.click(name());
    expect(name()).toHaveAccessibleName('Sort: Name, Z to A');
    expect(names()?.[0]).toBe('Elder');
    await user.click(age());
    expect(age()).toHaveAccessibleName('Sort: Age, youngest first');
  });
});

describe('Needs Care and Clear All', () => {
  it('narrows to the horses that need care, says so, and lets go', async () => {
    const user = userEvent.setup();
    show();
    expect(careButton()).toHaveAttribute('aria-pressed', 'false');
    expect(screen.queryByRole('button', { name: 'Clear All' })).not.toBeInTheDocument();

    await user.click(careButton());
    expect(careButton()).toHaveAttribute('aria-pressed', 'true');
    expect(names()).toEqual(['Cinder', 'Aster']);
    expect(document.querySelector('.stable-summary__words')).toHaveTextContent(
      'Needs care: 2 of 5'
    );
    expect(screen.getByRole('status')).toHaveTextContent('2 horses found');

    await user.click(careButton());
    expect(names()).toHaveLength(5);
    expect(screen.queryByRole('button', { name: 'Clear All' })).not.toBeInTheDocument();
  });

  it('clears every filter and the search, and keeps the order', async () => {
    const user = userEvent.setup();
    show('?health=needsCare&age=under3&search=cin&order=name-desc');
    expect(document.querySelector('.stable-summary__words')).toHaveTextContent(
      'All horses · Under 3 · Needs care · “cin”: 1 of 5'
    );
    await user.click(screen.getByRole('button', { name: 'Clear All' }));
    await waitFor(() => expect(window.location.search).toBe('?order=name-desc'));
    expect(names()).toHaveLength(5);
    expect(refine()).toHaveFocus();
  });
});

describe('Find a horse and the view switch', () => {
  it('finds by name as it is typed', async () => {
    const user = userEvent.setup();
    show();
    await user.type(screen.getByRole('searchbox', { name: 'Find a horse' }), 'ast');
    expect(names()).toEqual(['Aster']);
  });

  it('says how many were found, and that none were, in the one status region', async () => {
    const user = userEvent.setup();
    show();
    const status = screen.getByRole('status');
    const search = screen.getByRole('searchbox', { name: 'Find a horse' });
    await user.type(search, 'aster');
    expect(screen.getByRole('status')).toBe(status);
    expect(status).toHaveTextContent('1 horse found');
    expect(search).toHaveFocus();

    await user.type(search, '9');
    expect(screen.getByRole('status')).toBe(status);
    expect(status).toHaveTextContent('0 horses found');
    expect(search).toHaveFocus();
  });

  it('switches between grid and list', async () => {
    const user = userEvent.setup();
    show();
    const view = screen.getByRole('group', { name: 'Stable view' });
    const grid = within(view).getByRole('button', { name: 'Grid view' });
    const list = within(view).getByRole('button', { name: 'List view' });
    expect(grid).toHaveAttribute('aria-pressed', 'true');
    await user.click(list);
    expect(list).toHaveAttribute('aria-pressed', 'true');
    expect(window.location.search).toBe('?mode=ledger');
  });
});

describe('Refine', () => {
  it('wears the number of filters that are on', async () => {
    const user = userEvent.setup();
    show('?breed=Arabian&age=under3');
    expect(refine()).toHaveAccessibleName('Refine, 2 filters on');
    expect(refine()).toHaveTextContent('Refine2');
    await user.click(screen.getByRole('button', { name: 'Clear All' }));
    expect(refine()).toHaveAccessibleName('Refine');
    expect(refine()).toHaveTextContent(/^Refine$/);
  });

  it('opens the five filters without a second sort, and gives focus back', async () => {
    const user = userEvent.setup();
    show();
    await user.click(refine());
    expect(refine()).toHaveAttribute('aria-expanded', 'true');
    expect(
      within(board())
        .getAllByRole('combobox')
        .map((box) => (box as HTMLSelectElement).labels[0].textContent)
    ).toEqual(['Breed', 'Temperament', 'Rider']);
    expect(within(board()).getAllByRole('group')).toHaveLength(2);
    await user.keyboard('{Escape}');
    await noBoard();
    expect(refine()).toHaveFocus();
  });

  it('on a phone is a view of its own, with nothing behind it in reach', async () => {
    const user = userEvent.setup();
    show('', 390);
    await user.click(refine());
    for (const part of ['.stable-bar', '.stable-find', '.stable-harness__panel']) {
      expect(document.querySelector(part)!.closest('[inert]'), part).not.toBeNull();
    }
    expect(board().closest('[inert]')).toBeNull();
    await user.click(within(board()).getByRole('button', { name: 'Cancel' }));
    await noBoard();
    expect(document.querySelectorAll('[inert]')).toHaveLength(0);
    expect(refine()).toHaveFocus();
  });

  it('has the approved words on its buttons (Q-DESK-1108 A)', () => {
    const { unmount } = show('?refine=open');
    expect(within(board()).getByRole('heading', { name: 'Refine' })).toBeInTheDocument();
    expect(within(board()).getByRole('button', { name: 'Close' })).toBeInTheDocument();
    expect(board()).not.toHaveTextContent(/roster|board/i);
    unmount();
    show('?refine=open', 390);
    expect(within(board()).getByRole('heading', { name: 'Refine' })).toBeInTheDocument();
    expect(within(board()).getByRole('button', { name: 'Back' })).toHaveTextContent('← Back');
    expect(board()).not.toHaveTextContent(/roster|board/i);
  });

  it('is a panel only where Tonight’s Care stands for it to lie over', () => {
    const { unmount } = show('?refine=open', 1199);
    expect(within(board()).getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    expect(document.querySelector('.stable-bar')!.closest('[inert]')).not.toBeNull();
    unmount();
    show('?refine=open', 1200);
    expect(within(board()).getByRole('button', { name: 'Close' })).toBeInTheDocument();
    expect(document.querySelectorAll('[inert]')).toHaveLength(0);
  });

  it('is a view of its own in the list view, which has no care side', () => {
    show('?refine=open&mode=ledger', 1440);
    expect(within(board()).getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    expect(document.querySelector('.stable-bar')!.closest('[inert]')).not.toBeNull();
  });

  it.each(['', '?mode=portrait'])(
    'closes for List view pressed beside the panel, and keeps the filters (%s)',
    async (link) => {
      const user = userEvent.setup();
      show(link);
      await user.click(refine());
      await user.selectOptions(within(board()).getByLabelText('Breed'), 'Morgan');
      await user.click(screen.getByRole('button', { name: 'List view' }));
      await noBoard();
      // Closing Refine steps back in history; the page then writes the filters into that entry.
      await waitFor(() => {
        expect(window.location.search).not.toContain('refine');
        expect(window.location.search).toContain('breed=Morgan');
      });
      expect(screen.getByRole('button', { name: 'List view' })).toHaveAttribute(
        'aria-pressed',
        'true'
      );
      expect(screen.getByRole('button', { name: 'List view' })).toHaveFocus();
      expect(window.location.search).toContain('breed=Morgan');
      await user.click(refine());
      expect(within(board()).getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    }
  );

  it.each([390, 1440])('never says 0 before the horses have arrived, at %i px', async (width) => {
    const user = userEvent.setup();
    show('?refine=open', width, null);
    expect(board()).not.toHaveTextContent(/\b0\b/);
    expect(within(board()).getByRole('radio', { name: 'Under 3' })).toHaveAccessibleDescription(
      'not counted yet'
    );
    expect(board().querySelector('[data-none]')).toBeNull();
    if (width < 1200) {
      expect(board()).toHaveTextContent('All horses · not counted yet');
      await user.click(within(board()).getByRole('radio', { name: 'Under 3' }));
      await user.click(within(board()).getByRole('button', { name: 'Show horses' }));
      await waitFor(() => expect(window.location.search).toBe('?age=under3'));
    }
  });

  it('says why nothing matches, without the old barn signboard', () => {
    show('?age=under3&search=zzz');
    expect(
      screen.getByRole('heading', { name: 'No horses match your search and this filter' })
    ).toBeInTheDocument();
    expect(document.querySelector('.roster-board')).toBeNull();
  });
});

describe('the phone rows', () => {
  const bar = () => document.querySelector<HTMLElement>('.stable-bar')!;

  it('puts Find a horse and Refine in a row of their own, above what stays pinned', () => {
    show('', 390);
    const search = screen.getByRole('searchbox', { name: 'Find a horse' });
    expect(bar()).not.toContainElement(search);
    expect(bar()).not.toContainElement(refine());
    expect(search.compareDocumentPosition(bar()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(bar()).toContainElement(screen.getByRole('tablist'));
    expect(bar()).toContainElement(careButton());
    expect(screen.getAllByRole('searchbox')).toHaveLength(1);
  });

  it('keeps them in the one bar on a computer and a tablet', () => {
    show('', 768);
    expect(bar()).toContainElement(screen.getByRole('searchbox', { name: 'Find a horse' }));
    expect(bar()).toContainElement(refine());
  });
});

describe('its look', () => {
  const read = (file: string) => readFileSync(path.resolve(process.cwd(), 'src', file), 'utf8');

  it('never scrolls sideways: the tabs fit, in two rows of three when very narrow', () => {
    const css = read('pages/stable/stableTools.css');
    expect(css).not.toMatch(/overflow(-x)?:\s*(auto|scroll)/);
    expect(css).toMatch(
      /@container[^{]*max-width[^{]*\{[\s\S]*grid-template-columns:\s*repeat\(3,/
    );
  });

  it('uses only settings that exist', () => {
    const css = read('pages/stable/stableTools.css');
    const defined =
      css +
      read('pages/stable/stableScene.css') +
      read('pages/stable-roster/refine.css') +
      read('styles/tokens.css');
    const settings = [...css.matchAll(/var\((--[\w-]+)/g)].map((match) => match[1]);
    expect(settings.length).toBeGreaterThan(5);
    expect(settings.filter((name) => !defined.includes(`${name}:`))).toEqual([]);
  });

  it('dresses Refine in the night colors, without slate, timber or straps', () => {
    const css = read('pages/stable-roster/refine.css');
    expect(css).not.toMatch(/--roster-(board|strap|canopy|bay-wall)|--horse-page-(slate|ground)/);
  });
});
