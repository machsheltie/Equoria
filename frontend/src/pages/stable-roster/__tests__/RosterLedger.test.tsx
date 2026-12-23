/**
 * Ledger mode (Equoria-1sx3d.7): a real table, its headings and sorting, what an
 * unknown value says, and that all the horses are sorted before some are drawn.
 * The frozen column, pinned headings and focus are checked in a real browser.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import type { HorseCardData } from '@/lib/api-client';
import { ledgerColumns, ledgerSortWords, type LedgerOrder } from '@/lib/rosterOrder';
import { rosterStates, type RosterStateRanks, type RosterStates } from '@/lib/rosterStates';
import { RosterFrame } from '../RosterFrame';
import { RosterLedger } from '../RosterLedger';

const computerHeadings = [
  ...['Horse', 'Breed', 'Sex', 'Age', 'Care', 'Training', 'Breeding', 'Color', 'Temperament'],
  ...['Precision', 'Strength', 'Speed', 'Agility', 'Intelligence', 'Stamina', 'Balance'],
  ...['Flexibility', 'Obedience', 'Focus', 'Earnings'],
];
const phoneHeadings = [
  ...['Horse', 'Care', 'Training', 'Breeding'],
  ...['Precision', 'Strength', 'Speed', 'Agility', 'Intelligence', 'Stamina', 'Balance'],
  ...['Flexibility', 'Obedience', 'Focus'],
  ...['Breed', 'Color', 'Temperament', 'Sex', 'Age', 'Earnings'],
];

function makeHorse(changes: Partial<HorseCardData> = {}): HorseCardData {
  return {
    id: 7,
    name: 'Emberdawn',
    breed: { id: 3, name: 'American Saddlebred' },
    age: 49,
    ageYears: 7,
    sex: 'Mare',
    dateOfBirth: '2026-11-03T05:00:00.000Z',
    healthStatus: 'Excellent',
    displayedHealth: 'Excellent',
    feedHealth: 'Excellent',
    imageUrl: '/images/breeds/american_saddlebred/bloodbay.webp',
    precision: 18,
    strength: 14,
    speed: 21,
    agility: 22,
    intelligence: 16,
    stamina: 15,
    balance: 1204,
    flexibility: 12,
    obedience: 13,
    focus: 0,
    totalEarnings: 9480,
    temperament: 'Spirited',
    phenotype: { colorName: 'Blood Bay', shade: 'standard' },
    ...changes,
  };
}

const states: RosterStates = { care: 'Well', training: 'Ready', breeding: 'Breedable' };
const ranks: RosterStateRanks = { care: 1, training: 0, breeding: 0 };

interface LedgerProps {
  horses: HorseCardData[];
  start?: LedgerOrder;
  statesOf?: (horse: HorseCardData) => RosterStates;
  ranksOf?: (horse: HorseCardData) => RosterStateRanks;
}

/** Holds the order and says it in the frame, as the page will. */
function Ledger({ horses, start, statesOf = () => states, ranksOf = () => ranks }: LedgerProps) {
  const [order, setOrder] = React.useState<LedgerOrder>(
    start ?? { column: 'horse', direction: 'ascending' }
  );
  return (
    <RosterFrame
      status="ready"
      barn="all"
      onBarnChange={() => {}}
      counts={null}
      mode="ledger"
      onModeChange={() => {}}
      sortWords={ledgerSortWords(order)}
    >
      <RosterLedger
        horses={horses}
        statesOf={statesOf}
        ranksOf={ranksOf}
        order={order}
        onOrderChange={setOrder}
      />
    </RosterFrame>
  );
}

function renderLedger(props: LedgerProps) {
  return render(
    <MemoryRouter initialEntries={['/stable']}>
      <Routes>
        <Route path="/stable" element={<Ledger {...props} />} />
        <Route path="/horses/:id" element={<p>The horse page</p>} />
      </Routes>
    </MemoryRouter>
  );
}

const heading = (name: string) => screen.getByRole('columnheader', { name });
const press = (name: string) =>
  userEvent.click(within(heading(name)).getByRole('button', { name }));
const horseNames = () =>
  [...document.querySelectorAll('.roster-ledger__name')].map((name) => name.textContent);
const cell = (name: string) => {
  const index = screen.getAllByRole('columnheader').indexOf(heading(name));
  return screen.getAllByRole('row')[1].children[index];
};

const onComputer = () =>
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (query) =>
      ({
        matches: query === '(min-width: 1024px)',
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
      }) as unknown as MediaQueryList
  );
afterEach(() => vi.restoreAllMocks());

describe('the table', () => {
  it('has the computer columns in order, by their full names, with ten stats', () => {
    onComputer();
    renderLedger({ horses: [makeHorse()] });
    const table = screen.getByRole('table', { name: 'Horse ledger' });
    const headings = within(table).getAllByRole('columnheader');
    expect(headings).toHaveLength(computerHeadings.length);
    headings.forEach((column, index) =>
      expect(column).toHaveAccessibleName(computerHeadings[index])
    );
    for (const short of ['PRC', 'STR', 'SPD', 'AGI', 'INT', 'STA', 'BAL', 'FLX', 'OBD', 'FCS']) {
      expect(screen.getByText(short)).toHaveAttribute('aria-hidden', 'true');
    }
    expect(table).not.toHaveTextContent(/END|BOL|Endurance|Boldness/);
  });

  it('has the phone columns in order: the three states first, Earnings last', () => {
    renderLedger({ horses: [makeHorse()] });
    screen
      .getAllByRole('columnheader')
      .forEach((column, index) => expect(column).toHaveAccessibleName(phoneHeadings[index]));
    expect(screen.getAllByRole('columnheader')).toHaveLength(phoneHeadings.length);
  });

  it('writes each fact under its own heading', () => {
    renderLedger({ horses: [makeHorse()] });
    const written = Object.fromEntries(
      phoneHeadings.slice(1).map((name) => [name, cell(name).textContent])
    );
    expect(written).toEqual({
      Care: 'Well',
      Training: 'Ready',
      Breeding: 'Breedable',
      Precision: '18',
      Strength: '14',
      Speed: '21',
      Agility: '22',
      Intelligence: '16',
      Stamina: '15',
      Balance: '1,204',
      Flexibility: '12',
      Obedience: '13',
      Focus: '0',
      Breed: 'American Saddlebred',
      Color: 'Blood Bay',
      Temperament: 'Spirited',
      Sex: 'Mare',
      Age: '7',
      Earnings: '9,480',
    });
  });

  it('names each row by its horse, whose name is the only link', () => {
    renderLedger({ horses: [makeHorse()] });
    expect(screen.getByRole('rowheader', { name: 'Emberdawn' })).toBeInTheDocument();
    const table = screen.getByRole('table');
    expect(within(table).getAllByRole('link')).toEqual([
      screen.getByRole('link', { name: 'Emberdawn' }),
    ]);
    expect(screen.getByRole('link', { name: 'Emberdawn' })).toHaveAttribute('href', '/horses/7');
    // Nothing to tick, and no button but the headings.
    expect(within(table).queryByRole('checkbox')).toBeNull();
    expect(within(table).getAllByRole('button')).toHaveLength(phoneHeadings.length);
  });

  it('opens the horse from anywhere on its row, but not while text is being marked', () => {
    renderLedger({ horses: [makeHorse()] });
    const marking = vi
      .spyOn(window, 'getSelection')
      .mockReturnValue({ isCollapsed: false } as Selection);
    fireEvent.click(cell('Speed'));
    expect(screen.getByRole('table')).toBeInTheDocument();
    marking.mockRestore();
    fireEvent.click(cell('Speed'));
    expect(screen.getByText('The horse page')).toBeInTheDocument();
  });

  it('can be reached and scrolled by keyboard', () => {
    renderLedger({ horses: [makeHorse()] });
    expect(screen.getByRole('region', { name: 'Horse ledger' })).toHaveAttribute('tabindex', '0');
  });

  it('draws nothing at all with no horses: the page says why', () => {
    renderLedger({ horses: [] });
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.queryByRole('region', { name: 'Horse ledger' })).toBeNull();
  });
});

describe('what is not known', () => {
  it('says so with a dash, never a word, a zero or good news', () => {
    const nothing = makeHorse({
      breed: null,
      sex: '',
      phenotype: null,
      temperament: null,
      totalEarnings: undefined,
      ...Object.fromEntries(ledgerColumns.slice(9, 19).map((stat) => [stat, undefined])),
    });
    renderLedger({
      horses: [nothing],
      statesOf: () => ({ care: null, training: null, breeding: null }),
    });
    for (const name of phoneHeadings.slice(1).filter((column) => column !== 'Age')) {
      expect(cell(name)).toHaveTextContent('—not known yet');
      expect(within(cell(name) as HTMLElement).getByText('—')).toHaveAttribute(
        'aria-hidden',
        'true'
      );
    }
  });

  it('still shows a real zero, and a foal not yet a year old', () => {
    renderLedger({ horses: [makeHorse({ totalEarnings: 0, ageYears: 0 })] });
    expect(cell('Earnings')).toHaveTextContent(/^0$/);
    expect(cell('Age')).toHaveTextContent(/^0$/);
  });
});

describe('sorting', () => {
  it('starts at Horse, A to Z, says so in words, and turns round when pressed again', async () => {
    const names = ['Iron Vale', 'ashen Reed', 'Brightwater'];
    renderLedger({ horses: names.map((name, index) => makeHorse({ id: index + 1, name })) });
    expect(horseNames()).toEqual(['ashen Reed', 'Brightwater', 'Iron Vale']);
    expect(heading('Horse')).toHaveAttribute('aria-sort', 'ascending');
    expect(screen.getByText('Sorted: Horse, A–Z')).toHaveAttribute('aria-live', 'polite');
    await press('Horse');
    expect(horseNames()).toEqual(['Iron Vale', 'Brightwater', 'ashen Reed']);
    expect(heading('Horse')).toHaveAttribute('aria-sort', 'descending');
    expect(screen.getByText('Sorted: Horse, Z–A')).toBeInTheDocument();
  });

  it('marks one column only, on its heading and its values', async () => {
    renderLedger({ horses: [makeHorse()] });
    await press('Speed');
    const marked = screen
      .getAllByRole('columnheader')
      .filter((column) => column.hasAttribute('aria-sort'));
    expect(marked).toEqual([heading('Speed')]);
    expect(heading('Speed')).toHaveAttribute('aria-sort', 'descending');
    expect(screen.getByText('Sorted: Speed, high to low')).toBeInTheDocument();
    expect(document.querySelectorAll('tbody [data-sorted]')).toHaveLength(1);
    expect(cell('Speed')).toHaveAttribute('data-sorted');
  });

  it('sorts by every heading, both ways, with the unknown last each time', async () => {
    const stats = ledgerColumns.slice(9, 19);
    const low = makeHorse({
      id: 1,
      name: 'Aaa',
      breed: { id: 1, name: 'Arabian' },
      sex: 'Colt',
      ageYears: 2,
      phenotype: { colorName: 'Bay' },
      temperament: 'Calm',
      totalEarnings: 0,
      ...Object.fromEntries(stats.map((stat) => [stat, 9])),
    });
    const high = makeHorse({
      id: 2,
      name: 'Bbb',
      breed: { id: 2, name: 'Shire' },
      sex: 'Mare',
      ageYears: 12,
      phenotype: { colorName: 'Silver' },
      temperament: 'Willing',
      totalEarnings: 100,
      ...Object.fromEntries(stats.map((stat) => [stat, 10])),
    });
    // Named first in the alphabet, so only "unknown last" can put it at the end.
    const unknown = makeHorse({
      id: 3,
      name: 'A',
      breed: null,
      sex: '',
      ageYears: undefined,
      phenotype: null,
      temperament: null,
      totalEarnings: undefined,
      ...Object.fromEntries(stats.map((stat) => [stat, undefined])),
    });
    const rank = (value: number | null) => ({ care: value, training: value, breeding: value });
    renderLedger({
      horses: [unknown, high, low],
      ranksOf: ({ id }) => rank(id === 3 ? null : id),
    });
    const ids = () =>
      within(screen.getByRole('table'))
        .getAllByRole('link')
        .map((link) => Number(link.getAttribute('href')?.split('/').pop()));
    for (const name of phoneHeadings.slice(1)) {
      await press(name);
      const first = heading(name).getAttribute('aria-sort');
      expect([name, ids()]).toEqual([name, first === 'ascending' ? [1, 2, 3] : [2, 1, 3]]);
      await press(name);
      expect(heading(name).getAttribute('aria-sort')).not.toBe(first);
      expect([name, ids()]).toEqual([name, first === 'ascending' ? [2, 1, 3] : [1, 2, 3]]);
    }
  });
});

describe('a stable of 300', () => {
  // jsdom has no layout, so "the end came near" is sent by hand.
  let reachEnd: (() => void) | undefined;
  beforeEach(() => {
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        private readonly send: () => void;
        constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
          this.send = () => callback([{ isIntersecting: true }]);
        }
        observe(element: Element) {
          if (element.classList.contains('roster-ledger__end')) reachEnd = this.send;
        }
        disconnect() {
          if (reachEnd === this.send) reachEnd = undefined;
        }
      }
    );
  });
  afterEach(() => {
    reachEnd = undefined;
    vi.unstubAllGlobals();
  });

  it('sorts all of them, draws a hundred at a time, and always gives the true count', async () => {
    // The fastest horse is the last of all by name.
    const horses = Array.from({ length: 300 }, (_, index) =>
      makeHorse({ id: index + 1, name: `Horse ${index + 1}`, speed: index + 1 })
    );
    renderLedger({ horses });
    const rows = () => screen.getAllByRole('rowheader').length;
    expect(screen.getByRole('table')).toHaveAttribute('aria-rowcount', '301');
    expect(rows()).toBe(100);
    act(() => reachEnd?.());
    expect(rows()).toBe(200);

    await press('Speed');
    expect(rows()).toBe(100);
    expect(horseNames().slice(0, 2)).toEqual(['Horse 300', 'Horse 299']);

    act(() => reachEnd?.());
    act(() => reachEnd?.());
    expect(rows()).toBe(300);
    expect(reachEnd).toBeUndefined();
    const last = screen.getAllByRole('row')[300];
    expect(last).toHaveAttribute('aria-rowindex', '301');
    expect(last).toHaveTextContent('Horse 1');
  }, 30_000);
});

describe('bad health', () => {
  // Contract changed by the owner's review (Equoria-1sx3d.7 review-3, bead 7ho8q.6.8).
  // Old: the sentence stood in the line twice, seen under the name and unseen in Care.
  // New: once, where it is seen; the link's description points at it.
  it('is said once, in the approved words and with the link, and only then', () => {
    // Every care date is today, so only the health itself stands against "Well".
    const today = new Date().toISOString();
    const cared = {
      lastFedDate: today,
      lastShod: today,
      lastGroomed: today,
      lastVettedDate: today,
    };
    renderLedger({
      horses: [
        makeHorse({
          ...cared,
          id: 1,
          name: 'Moonflower',
          displayedHealth: 'Bad',
          feedHealth: 'Bad',
        }),
        makeHorse({ ...cared, id: 2, name: 'Oakhollow', displayedHealth: 'Fair' }),
      ],
      statesOf: (horse) => rosterStates(horse, undefined),
    });
    const sentence = 'Moonflower is in bad health and needs to be vetted and fed.';
    expect(screen.getByRole('link', { name: 'Moonflower' })).toHaveAccessibleDescription(sentence);
    expect(cell('Care')).toHaveTextContent(/^Needs Care$/);
    // What find-in-page and copy meet.
    expect(screen.getByRole('table').textContent?.split(sentence)).toHaveLength(2);
    expect(document.querySelector('.roster-ledger__bad-health')).toHaveTextContent(sentence);
    expect(screen.getByRole('link', { name: 'Oakhollow' })).not.toHaveAccessibleDescription();
  });
});

describe('the words that take a color', () => {
  it('are Needs Care, Ready and In Foal, and no others', () => {
    const words: Record<number, RosterStates> = {
      1: { care: 'Needs Care', training: 'Ready', breeding: 'In Foal, 3 days' },
      2: { care: 'Well', training: '5 days', breeding: 'Breedable' },
      3: { care: null, training: null, breeding: null },
    };
    renderLedger({
      horses: [1, 2, 3].map((id) => makeHorse({ id, name: `Horse ${id}` })),
      statesOf: ({ id }) => words[id],
    });
    const colored = [...document.querySelectorAll('[data-tone]')].map((node) => [
      node.getAttribute('data-tone'),
      node.textContent,
    ]);
    expect(colored).toEqual([
      ['care', 'Needs Care'],
      ['ready', 'Ready'],
      ['foal', 'In Foal, 3 days'],
    ]);
  });
});

describe('the picture', () => {
  // Owner ruling 2026-12-23 (Equoria-6877c; authorises this change). Old: the cut-out beside a portrait on white.
  // New: her one transparent portrait.
  it('is her transparent portrait, and gives way to the initial when it cannot load', () => {
    renderLedger({ horses: [makeHorse()] });
    const picture = document.querySelector('.roster-ledger__picture img');
    expect(picture).toHaveAttribute('src', '/images/breeds/american_saddlebred/bloodbay.webp');
    fireEvent.error(picture!);
    expect(document.querySelector('.roster-ledger__picture img')).toBeNull();
    expect(document.querySelector('.roster-ledger__crest')).toHaveTextContent(/^E$/);
    expect(screen.getByRole('link', { name: 'Emberdawn' })).toBeInTheDocument();
  });

  it('is tried again when the connection comes back', () => {
    renderLedger({ horses: [makeHorse()] });
    fireEvent.error(document.querySelector('.roster-ledger__picture img')!);
    expect(document.querySelector('.roster-ledger__picture img')).toBeNull();
    fireEvent(window, new Event('online'));
    expect(document.querySelector('.roster-ledger__picture img')).toBeInTheDocument();
  });
});

describe('authored, not stock', () => {
  it('uses only the roster classes, defines each one, and names only real tokens', () => {
    const { container } = renderLedger({
      horses: [
        makeHorse({ id: 1, displayedHealth: 'Bad' }),
        makeHorse({ id: 2, name: 'unnamed', imageUrl: undefined, breed: null }),
      ],
    });
    const ledger = container.querySelector('.roster-ledger')!;
    const used = [...ledger.querySelectorAll('[class]')].flatMap((node) => [...node.classList]);
    expect(used.filter((name) => !name.startsWith('roster-'))).toEqual([]);
    expect(ledger.querySelector('svg')).toBeNull();

    const read = (file: string) => readFileSync(path.resolve(process.cwd(), 'src', file), 'utf8');
    // Without roster.css: the stable page has no barn frame round the list.
    const css = read('pages/stable-roster/ledger.css') + read('pages/stable/stableScene.css');
    expect(used).toContain('roster-ledger__name--unnamed');
    // `--words` cells need no rule of their own.
    const plain = ['roster-ledger__cell--words', 'roster-ledger__heading--words'];
    expect(
      [...new Set(used)].filter((name) => !plain.includes(name) && !css.includes(`.${name}`))
    ).toEqual([]);

    const tokens = read('styles/tokens.css') + read('styles/fullWidthPage.css') + css;
    const settings = [...css.matchAll(/var\((--[\w-]+)/g)].map((match) => match[1]);
    // RosterLedger sets the first; the others come from what is round the list, if it has them.
    const given = [
      ...['--roster-ledger-facts', '--shell-actions-height'],
      ...['--stable-bar-height', '--roster-pinned-cover'],
    ];
    expect(
      settings.filter((name) => !tokens.includes(`${name}:`) && !given.includes(name))
    ).toEqual([]);
  });

  it('wears the night colors of the stable page, with no barn timber left', () => {
    const file = path.resolve(process.cwd(), 'src/pages/stable-roster/ledger.css');
    const css = readFileSync(file, 'utf8');
    expect(css).toContain('var(--stable-line)');
    expect(css).not.toMatch(/--roster-(?:canopy|post|sill|bay|gutter)|--horse-page|-slate/);
  });
});
