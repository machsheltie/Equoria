/**
 * The top of the horse page put together (Equoria-mz0at.3): the stall with the
 * horse, its plate, tags and rosettes, and the strip of records under it. Real
 * hooks and apiClient; MSW only at the HTTP boundary.
 */

import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';
import type { HorseVisit } from '@/lib/api/studs';
import { isUnnamed, unnamedHorseName } from '@/lib/horseNamePolicy';
import { forgetRosterPlace, saveRosterPlace } from '@/lib/rosterPlace';
import { server } from '@/test/msw/server';
import { HorseVisitContext } from '../horseVisitContext';
import StallFront, { EmptyStall } from '../StallFront';

type FrontProps = React.ComponentProps<typeof StallFront>;

const stats = {
  precision: 31,
  strength: 32,
  speed: 33,
  agility: 34,
  intelligence: 36,
  stamina: 37,
  balance: 38,
  flexibility: 40,
  obedience: 41,
  focus: 42,
};

const thunder = {
  id: 7,
  name: 'Thunder',
  breed: 'American Saddlebred',
  imageUrl: '/images/breeds/american_saddlebred/goldenbay.webp',
  age: 5,
  ageYears: 5,
  gender: 'Stallion',
  dateOfBirth: '2020-03-15',
  displayedHealth: 'Good',
  stats,
  disciplineScores: {},
};

type HorseOverrides = Record<string, unknown>;

function stubRecord(wins: number, secondPlaces: number, thirdPlaces: number) {
  server.use(
    http.get('*/api/v1/horses/:horseId/competition-history', () =>
      HttpResponse.json({
        horseId: 7,
        horseName: 'Thunder',
        statistics: { wins, secondPlaces, thirdPlaces, totalPrizeMoney: 1300 },
        competitions: [],
        pageInfo: { nextCursor: null, hasMore: false },
      })
    )
  );
}

beforeEach(() => {
  stubRecord(2, 1, 1);
  server.use(
    http.get('*/api/v1/horses/:horseId/xp', () =>
      HttpResponse.json({ success: true, data: { horseId: 7, currentXP: 2350 } })
    ),
    http.get('*/api/v1/competition/active-types/:horseId', () =>
      HttpResponse.json({ success: true, data: { activeDisciplineTypes: ['Dressage'] } })
    )
  );
});

const visitOf = (visit: object) =>
  ({ owner: { username: 'Alder Hollow' }, ...visit }) as unknown as HorseVisit;

/** Owns the rename field exactly as the horse page does. */
function Page({
  horse,
  visit = null,
  ...props
}: Partial<Omit<FrontProps, 'horse'>> & { horse: HorseOverrides; visit?: HorseVisit | null }) {
  const [isEditing, setIsEditing] = React.useState(false);
  const [editName, setEditName] = React.useState('');
  const shown = { ...thunder, ...horse } as unknown as FrontProps['horse'];
  return (
    <HorseVisitContext.Provider value={visit}>
      <StallFront
        horse={shown}
        sireName={null}
        isEditing={isEditing}
        editName={editName}
        onStartEdit={() => {
          setEditName(isUnnamed(shown.name) ? '' : shown.name);
          setIsEditing(true);
        }}
        onCancelEdit={() => setIsEditing(false)}
        onChangeEditName={setEditName}
        refetch={() => {}}
        {...props}
      />
    </HorseVisitContext.Provider>
  );
}

function renderFront(
  horse: HorseOverrides = {},
  props: Omit<React.ComponentProps<typeof Page>, 'horse'> = {}
) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const tree = (next: HorseOverrides) => (
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <Page horse={next} {...props} />
      </MemoryRouter>
    </QueryClientProvider>
  );
  const view = render(tree(horse));
  return { ...view, rerenderWith: (next: HorseOverrides) => view.rerender(tree(next)) };
}

const recordRead = (words: string) =>
  waitFor(() => expect(screen.getByTestId('record-placings')).toHaveTextContent(words));

const rosettes = () =>
  ['gold', 'blue', 'red', 'yellow'].flatMap((color) => {
    const hung = screen.queryByTestId(`stall-rosette-${color}`);
    return hung ? [`${color} ${hung.textContent}`.trim()] : [];
  });

const rows = (container: HTMLElement) => [
  ...container.querySelectorAll<HTMLElement>('.horse-page-strip__row'),
];

describe('StallFront: the record and the rosettes', () => {
  it("agree on the player's own horse", async () => {
    renderFront();
    await recordRead('2/1/1');
    expect(rosettes()).toEqual(['blue 2', 'red 1', 'yellow 1']);
    expect(await screen.findByTestId('active-discipline-types')).toHaveTextContent(
      'Showing in Dressage.'
    );
  });

  it("agree on another player's horse", () => {
    renderFront(
      {},
      { visit: visitOf({ showRecord: { wins: 2, secondPlaces: 1, thirdPlaces: 1 } }) }
    );
    expect(screen.getByTestId('record-placings')).toHaveTextContent('2/1/1');
    expect(rosettes()).toEqual(['blue 2', 'red 1', 'yellow 1']);
  });

  it('hang no blue rosette without a win', async () => {
    stubRecord(0, 1, 0);
    renderFront();
    await recordRead('0/1/0');
    expect(rosettes()).toEqual(['red 1']);
  });

  it('show a title only when it has points behind it, on the wall and as a tag', () => {
    const visit = visitOf({});
    const { unmount } = renderFront({ currentTitle: 'Noteworthy', titlePoints: 0 }, { visit });
    expect(rosettes()).toEqual([]);
    expect(screen.queryByTestId('horse-detail-title-ribbon')).toBeNull();
    unmount();

    renderFront(
      { currentTitle: 'Noteworthy', titlePoints: 30, breedingValueBoost: 0.05 },
      { visit }
    );
    expect(rosettes()).toEqual(['gold']);
    const tag = screen.getByTestId('horse-detail-title-ribbon');
    expect(tag).toHaveTextContent('Noteworthy');
    expect(tag).toHaveAttribute('title', 'Noteworthy — Breeding value +5%');
  });
});

describe('StallFront: naming', () => {
  it('opens an empty field for an unnamed horse, says why a name is refused, and gives focus back', () => {
    renderFront({ name: unnamedHorseName });
    expect(screen.getByTestId('horse-unnamed-title')).toHaveTextContent('unnamed');
    fireEvent.click(screen.getByRole('button', { name: 'Name this horse' }));

    const field = screen.getByLabelText('Horse name');
    expect(field).toHaveValue('');
    fireEvent.change(field, { target: { value: 'Fred <3' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByRole('alert')).toHaveTextContent('cannot contain the "<"');
    expect(field).toHaveValue('Fred <3');

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.getByRole('button', { name: 'Name this horse' })).toHaveFocus();
  });
});

describe('StallFront: a visitor', () => {
  it('reads whose horse it is, with nothing of the owner', () => {
    renderFront({ name: unnamedHorseName }, { visit: visitOf({}) });
    expect(screen.getByTestId('horse-owner-line')).toHaveTextContent('Owned by Alder Hollow');
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByText(/the pencil is yours/)).toBeNull();
    expect(screen.queryByTestId('active-discipline-types')).toBeNull();
    expect(screen.getByTestId('record-placings')).toHaveTextContent('—');
  });
});

describe('StallFront: tags', () => {
  it('says Bad health once on the door, and why it matters once in the strip', () => {
    const { container } = renderFront({ displayedHealth: 'Bad' });
    expect(screen.getAllByTestId('health-badge')).toHaveLength(1);
    const warning = screen.getByTestId('bad-health-warning');
    const door = container.querySelector('.stall-door') as HTMLElement;
    expect(within(door).getByTestId('health-badge')).toHaveTextContent('Bad');
    expect(door).not.toContainElement(warning);
  });

  it('calls a retired horse Retired, with no warning', () => {
    renderFront({ displayedHealth: 'retired' });
    expect(screen.getByTestId('health-badge')).toHaveTextContent('Retired');
    expect(screen.queryByTestId('bad-health-warning')).toBeNull();
  });

  it('names the price of a horse for sale, and no price when it has none', () => {
    const { rerenderWith } = renderFront({ forSale: true, salePrice: 12500 });
    expect(screen.getByText('For Sale — 12,500 EQ')).toBeInTheDocument();
    rerenderWith({ forSale: true });
    expect(screen.getByText('For Sale')).toBeInTheDocument();
  });

  it('leaves no empty box where there is no tag', () => {
    const { container } = renderFront({ displayedHealth: undefined });
    expect(container.querySelector('.stall-door__tags')).toBeNull();
  });
});

describe('StallFront: the strip', () => {
  it('is the record and the stats when there is nothing else to say', async () => {
    const { container } = renderFront();
    await recordRead('2/1/1');
    expect(rows(container)).toHaveLength(2);
    expect(screen.queryByTestId('pregnancy-feeding-panel')).toBeNull();
    expect(screen.queryByTestId('stall-picture-note')).toBeNull();
  });

  it('adds the mare in foal, the line about the picture, and what the page hands it', () => {
    const { container } = renderFront(
      { inFoalSinceDate: new Date().toISOString(), imageUrl: undefined, breed: 'Friesian' },
      { sireName: 'Midnight Ledger', stripExtras: <a href="#parents">View Parents</a> }
    );
    expect(screen.getByTestId('pregnancy-sire-name')).toHaveTextContent('Midnight Ledger');
    const note = screen.getByTestId('stall-picture-note');
    expect(note).toHaveTextContent('stands in until');
    expect(screen.getByRole('img', { name: 'Thunder' })).toHaveAccessibleDescription(
      note.textContent as string
    );
    expect(screen.getByRole('link', { name: 'View Parents' })).toBeInTheDocument();
    expect(rows(container)).toHaveLength(5);
    for (const row of rows(container)) expect(row).not.toBeEmptyDOMElement();
  });

  it.each([
    ['is not painted yet', { breed: 'Shire' }, 'still being painted'],
    ['did not load', {}, 'did not load'],
  ])('leaves the line to the empty stall when the picture %s', (_why, horse, words) => {
    const { container } = renderFront({ imageUrl: undefined, ...horse });
    const picture = screen.queryByRole('img', { name: 'Thunder' });
    if (picture) fireEvent.error(picture);
    const note = screen.getByTestId('stall-picture-note');
    expect(note).toHaveTextContent(words);
    expect(container.querySelector('.horse-stall__scene')).toContainElement(note);
    expect(rows(container)).toHaveLength(2);
  });

  it('writes each of the ten stats under its own id, and a raised one changes alone', () => {
    const { rerenderWith } = renderFront();
    const shown = () =>
      Object.fromEntries(
        Object.keys(stats).map((stat) => [
          stat,
          Number(screen.getByTestId(`horse-quick-stat-${stat}`).textContent),
        ])
      );
    expect(shown()).toEqual(stats);
    expect(screen.getByLabelText('Stats').querySelectorAll('dt')).toHaveLength(10);
    rerenderWith({ stats: { ...stats, speed: 34 } });
    expect(shown()).toEqual({ ...stats, speed: 34 });
  });

  it('has no row for stats that are not there', () => {
    const { container } = renderFront({ stats: {} });
    expect(screen.queryByLabelText('Stats')).toBeNull();
    expect(rows(container)).toHaveLength(1);
  });
});

describe('StallFront: the page around it', () => {
  it('reads back link, name, tags, buttons, record, stats', () => {
    const { container } = renderFront({}, { actions: <button type="button">Feed</button> });
    const order = [
      screen.getByRole('link', { name: 'Back to Horse List' }),
      screen.getByRole('heading', { level: 1, name: 'Thunder' }),
      screen.getByTestId('health-badge'),
      screen.getByRole('button', { name: 'Feed' }),
      screen.getByTestId('show-record'),
      screen.getByLabelText('Stats'),
    ];
    const all = [...container.querySelectorAll('*')];
    const places = order.map((part) => all.indexOf(part));
    expect(places).toEqual([...places].sort((a, b) => a - b));
  });

  it('stands a foal smaller than a grown horse, and lays a layer over the horse', () => {
    const born = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
    const { container, rerenderWith } = renderFront(
      { ageYears: 0, dateOfBirth: born(4) },
      { horseLayers: <i data-testid="shine" /> }
    );
    expect(container.querySelector('.horse-stall__horse--young')).toContainElement(
      screen.getByTestId('shine')
    );
    rerenderWith({ ageYears: 4, dateOfBirth: born(30) });
    expect(container.querySelector('.horse-stall__horse--young')).toBeNull();
    // No birth date at all: a grown horse, not a crash.
    rerenderWith({ dateOfBirth: undefined, ageYears: undefined });
    expect(container.querySelector('.horse-stall__horse--young')).toBeNull();
  });

  it('puts nothing hidden and no code name anywhere in the page', async () => {
    const phenotype = {
      colorName: 'Golden Bay',
      genotype: 'markerGenotypeEeAa',
      hiddenTraits: ['markerHiddenTrait'],
      markerCamelKey: true,
    };
    const { container } = renderFront({
      phenotype,
      genotype: 'markerGenotypeEeAa',
      epigeneticFlags: ['markerHiddenTrait'],
    });
    await recordRead('2/1/1');
    expect(container.innerHTML).not.toMatch(/marker/i);
    expect(container.innerHTML).not.toContain('phenotype');
  });

  it('goes back to the place the roster was left', () => {
    forgetRosterPlace();
    saveRosterPlace({ search: 'barn=mares', page: 3, scroll: 640 });
    function Landing() {
      const { pathname, search, state } = useLocation();
      return <p data-testid="landing">{`${pathname}${search} ${JSON.stringify(state)}`}</p>;
    }
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={['/horses/7']}>
          <Routes>
            <Route path="/horses/7" element={<Page horse={{}} />} />
            <Route path="*" element={<Landing />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );
    const back = screen.getByRole('link', { name: 'Back to Horse List' });
    expect(back.getAttribute('href')).toContain('barn=mares');
    fireEvent.click(back);
    expect(screen.getByTestId('landing')).toHaveTextContent('barn=mares');
    expect(screen.getByTestId('landing')).not.toHaveTextContent('null');
    forgetRosterPlace();
  });
});

describe('EmptyStall', () => {
  it('puts the board where the buttons stand, in the first view, and no strip', () => {
    const { container } = render(
      <MemoryRouter>
        <EmptyStall board={<button type="button">Retry</button>} />
      </MemoryRouter>
    );
    const board = screen.getByRole('button', { name: 'Retry' }).closest('.stall-board');
    expect(board?.closest('.horse-stall__actions')).not.toBeNull();
    expect(container.querySelector('.horse-page-strip')).toBeNull();
  });

  it('has the way back and what the page says, but no horse, name or pencil', () => {
    const { container } = render(
      <MemoryRouter>
        <EmptyStall>
          <p>Opening the stall…</p>
        </EmptyStall>
      </MemoryRouter>
    );
    expect(screen.getByRole('link', { name: 'Back to Horse List' })).toBeInTheDocument();
    expect(screen.getByText('Opening the stall…').closest('.horse-page-strip')).not.toBeNull();
    expect(container.querySelector('.stall-nameplate')?.closest('[aria-hidden="true"]')).not.toBe(
      null
    );
    expect(container.querySelector('.stall-nameplate')).toBeEmptyDOMElement();
    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.queryByRole('heading')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });
});
