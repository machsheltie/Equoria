/**
 * Portrait mode (Equoria-1sx3d.6): what a bay says, which picture it uses, what
 * it leaves out, and that every horse is in the page. Columns, sizes and what is
 * drawn off screen are checked in a real browser.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import type { HorseListItemDto } from '@/lib/api-client';
import { stallStandIns } from '@/lib/horseStallImage';
import { PortraitGallery } from '../PortraitGallery';
import type { PortraitStates } from '../PortraitBay';

const portrait = '/images/breeds/american_saddlebred/bloodbay.webp';

/** A whole list row, so a field that must stay off the bay has a value to leak. */
function makeHorse(changes: Partial<HorseListItemDto> = {}): HorseListItemDto {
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
    imageUrl: portrait,
    precision: 811,
    strength: 812,
    speed: 813,
    agility: 814,
    intelligence: 815,
    stamina: 816,
    balance: 817,
    flexibility: 818,
    obedience: 819,
    focus: 820,
    bondScore: 821,
    totalEarnings: 822,
    forSale: true,
    salePrice: 823,
    studStatus: 'Public Stud',
    studFee: 824,
    temperament: 'Spirited',
    phenotype: { colorName: 'Blood Bay' },
    currentTitle: 'Champion',
    hasChampionship: false,
    ...changes,
  };
}

const wellStates: PortraitStates = { care: 'Well', training: 'Ready', breeding: 'Breedable' };

function renderHorses(horses: HorseListItemDto[], states: PortraitStates = wellStates) {
  return render(
    <MemoryRouter>
      <PortraitGallery horses={horses} statesOf={() => states} />
    </MemoryRouter>
  );
}

const bay = () => screen.getByTestId('horse-card');
const picture = () => bay().querySelector('img');

describe('a bay', () => {
  it('is one link to the horse, with no other control in it', () => {
    renderHorses([makeHorse()]);
    expect(screen.getAllByRole('link')).toEqual([bay()]);
    expect(bay()).toHaveAttribute('href', '/horses/7');
    const list = screen.getByRole('list', { name: 'Horses' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(1);
    expect(
      list.querySelectorAll('button, input, select, textarea, [tabindex], [role="button"]')
    ).toHaveLength(0);
  });

  it('reads as name, facts, then the three states', () => {
    renderHorses([makeHorse()]);
    expect(bay()).toHaveAccessibleName(
      'Emberdawn Mare, 7 years old, American Saddlebred Care: Well Training: Ready Breeding: Breedable'
    );
    expect(bay()).toHaveTextContent('Mare · 7y · American Saddlebred');
  });

  it('writes all three states with a picture, without one, and while they are unknown', () => {
    const states = { care: 'Needs Care', training: '18h 40m', breeding: 'In Foal, 5 days' };
    const { unmount } = renderHorses([makeHorse()], states);
    expect(picture()).not.toBeNull();
    for (const words of Object.values(states)) expect(screen.getByText(words)).toBeVisible();
    unmount();

    const second = renderHorses([makeHorse({ imageUrl: undefined, breed: null })], states);
    expect(picture()).toBeNull();
    for (const words of Object.values(states)) expect(screen.getByText(words)).toBeVisible();
    expect(bay()).toHaveTextContent('Mare · 7y · breed not recorded');
    second.unmount();

    renderHorses([makeHorse()], { care: null, training: null, breeding: null });
    expect(screen.getAllByText('—')).toHaveLength(3);
    expect(bay()).toHaveAccessibleName(/Care: not known yet Training: not known yet Breeding: not/);
    expect(bay()).not.toHaveTextContent(/Well|Ready|Breedable/);
  });

  it('shows no stat, price, title, color, temperament or stored word', () => {
    renderHorses([makeHorse()]);
    expect(bay().textContent).not.toMatch(
      /8[12]\d|Champion|Blood Bay|bloodbay|Spirited|Public|Excellent|49/
    );
  });
});

describe('the picture', () => {
  // Owner ruling 2026-12-23 (Equoria-6877c; authorises this change). Old: the portrait was on white and the bay
  // showed its cut-out instead. New: the one portrait is transparent and stands in the bay itself.
  it('is her one transparent portrait, and waits until it is near', () => {
    renderHorses([makeHorse()]);
    expect(picture()).toHaveAttribute('src', portrait);
    expect(picture()).toHaveAttribute('loading', 'lazy');
    expect(picture()).toHaveAttribute('alt', '');
  });

  it('gives way to a crest with the initial when it cannot load, and comes back when it changes', () => {
    const { rerender } = renderHorses([makeHorse()]);
    expect(bay().querySelector('.roster-portrait__crest')).toBeNull();
    fireEvent.error(picture()!);
    expect(picture()).toBeNull();
    expect(bay().querySelector('.roster-portrait__crest')).toHaveTextContent(/^E$/);

    const repainted = makeHorse({ imageUrl: portrait.replace('bloodbay', 'copperbay') });
    rerender(
      <MemoryRouter>
        <PortraitGallery horses={[repainted]} statesOf={() => wellStates} />
      </MemoryRouter>
    );
    expect(picture()).toHaveAttribute('src', portrait.replace('bloodbay', 'copperbay'));
  });

  it.each([
    ['’Tis Élan', 'T'],
    ['élan', 'É'],
    ['42nd Street', '4'],
    ['★', ''],
  ])('puts the first letter or number of %s on the crest', (name, initial) => {
    renderHorses([makeHorse({ name, imageUrl: undefined, breed: { id: 9, name: 'Shire' } })]);
    const crest = bay().querySelector('.roster-portrait__crest');
    expect(crest?.textContent).toBe(initial);
    expect(crest).toHaveAttribute('aria-hidden', 'true');
    expect(crest?.closest('.roster-bay__opening')).not.toBeNull();
  });
});

describe('a stand-in shape for a breed not painted yet (Q-DESK-984)', () => {
  const before = { ...stallStandIns };
  afterEach(() => Object.assign(stallStandIns, before));

  it('stands behind the initial, and the initial stays if it cannot load', () => {
    for (const shape of Object.keys(stallStandIns) as (keyof typeof stallStandIns)[]) {
      stallStandIns[shape] = '/images/shape.webp';
    }
    renderHorses([makeHorse({ imageUrl: undefined, breed: { id: 9, name: 'Shire' } })]);
    expect(picture()).toHaveAttribute('src', '/images/shape.webp');
    expect(picture()).toHaveClass('roster-portrait__horse--stand-in');
    expect(bay().querySelector('.roster-portrait__crest')).toHaveTextContent(/^E$/);
    fireEvent.error(picture()!);
    expect(picture()).toBeNull();
    expect(bay().querySelector('.roster-portrait__crest')).toHaveTextContent(/^E$/);
  });
});

describe('winners', () => {
  it('frames only a horse that has won, and says so', () => {
    renderHorses([
      makeHorse({ id: 1, hasChampionship: true }),
      makeHorse({ id: 2, hasChampionship: false }),
      makeHorse({ id: 3, hasChampionship: undefined }),
    ]);
    const frame = screen.getByTestId('horse-card-champion-frame-1');
    expect(within(screen.getAllByTestId('horse-card')[0]).getByText('Show winner')).toBeVisible();
    expect(frame.querySelector('img')).toHaveAttribute('src', portrait);
    // Its four gold corners, drawn over the opening.
    expect(frame.querySelectorAll('.roster-portrait__winner > [aria-hidden="true"]')).toHaveLength(
      4
    );
    expect(screen.getAllByTestId(/^horse-card-champion-frame-/)).toEqual([frame]);
    expect(screen.getAllByText('Show winner')).toHaveLength(1);
  });

  // Old contract (q28): a bay said "<name> is in bad health and needs to be vetted
  // (and fed)." New contract (Stacey, 2026-12-23, Equoria-bp06u): no horse card
  // on the stable page says it; what the horse needs is told in its Care words.
  it('does not spell out bad health, and still says what care is needed', () => {
    renderHorses([
      makeHorse({ id: 1, name: 'Moonflower', displayedHealth: 'Bad' }),
      makeHorse({ id: 2, name: 'Iron Vale', displayedHealth: 'Bad', feedHealth: 'Bad' }),
    ]);
    expect(screen.queryByText(/bad health/i)).not.toBeInTheDocument();
    for (const bay of screen.getAllByTestId('horse-card')) {
      expect(bay).toHaveTextContent(`Care: ${wellStates.care}`);
    }
  });
});

describe('the gallery', () => {
  it('has a bay for every one of 300 horses, in the order given, with no pages', () => {
    const horses = Array.from({ length: 300 }, (_, index) =>
      makeHorse({ id: 1000 - index, name: `Horse ${index}` })
    );
    renderHorses(horses);
    const bays = screen.getAllByTestId('horse-card');
    expect(bays.map((link) => link.getAttribute('href'))).toEqual(
      horses.map((horse) => `/horses/${horse.id}`)
    );
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('gives each horse its own states', () => {
    render(
      <MemoryRouter>
        <PortraitGallery
          horses={[makeHorse({ id: 1 }), makeHorse({ id: 2 })]}
          statesOf={(horse) => ({ ...wellStates, training: `${horse.id} days` })}
        />
      </MemoryRouter>
    );
    const [first, second] = screen.getAllByTestId('horse-card');
    expect(first).toHaveTextContent('1 days');
    expect(second).toHaveTextContent('2 days');
  });

  // Opening Refine waited for all 300 bays to be drawn again (Equoria-ky6lx).
  it('draws a bay again only when its horse or its words change', () => {
    const drawn: number[] = [];
    // A bay that is drawn reads its horse's name.
    const watched = (id: number, name = `Horse ${id}`) =>
      Object.defineProperty(makeHorse({ id }), 'name', {
        get: () => {
          drawn.push(id);
          return name;
        },
      });
    const stable = [watched(1), watched(2), watched(3)];
    const page = (horses: HorseListItemDto[], restingId?: number) => (
      <MemoryRouter>
        <PortraitGallery
          horses={horses}
          statesOf={({ id }) => ({
            ...wellStates,
            training: id === restingId ? '3 days' : 'Ready',
          })}
        />
      </MemoryRouter>
    );
    const { rerender } = render(page(stable));
    expect(new Set(drawn)).toEqual(new Set([1, 2, 3]));

    // The page makes the list and the words anew each time it draws.
    drawn.length = 0;
    rerender(page([...stable]));
    expect(drawn).toEqual([]);

    rerender(page([...stable], 2));
    expect(new Set(drawn)).toEqual(new Set([2]));
    expect(screen.getAllByTestId('horse-card')[1]).toHaveTextContent('3 days');

    drawn.length = 0;
    rerender(page([watched(1, 'Emberdawn'), stable[1], stable[2]], 2));
    expect(new Set(drawn)).toEqual(new Set([1]));
    expect(screen.getAllByTestId('horse-card')[0]).toHaveTextContent('Emberdawn');
  });
});

describe('authored, not stock', () => {
  it('uses only the roster classes, defines each one, and names only real tokens', () => {
    const { container } = renderHorses(
      [
        makeHorse({ id: 1, displayedHealth: 'Bad' }),
        makeHorse({ id: 2, name: 'unnamed', imageUrl: undefined, breed: null }),
      ],
      { ...wellStates, care: null }
    );
    const used = [...container.querySelectorAll('[class]')].flatMap((node) => [...node.classList]);
    expect(used.filter((name) => !name.startsWith('roster-'))).toEqual([]);
    expect(container.querySelector('svg')).toBeNull();

    const read = (file: string) => readFileSync(path.resolve(process.cwd(), 'src', file), 'utf8');
    const folder = 'pages/stable-roster/';
    const css = read(`${folder}portrait.css`);
    const defined = css + read(`${folder}roster.css`);
    const markup = read(`${folder}PortraitBay.tsx`) + read(`${folder}PortraitGallery.tsx`);
    // The three marks are written with their state's key.
    const written = [...markup.matchAll(/\broster-(?:portrait|bay|gallery|spoken)[\w-]*\w/g)].map(
      (match) => match[0]
    );
    expect(written).toContain('roster-portrait__winner');
    const names = [...new Set([...used, ...written])];
    expect(names.filter((name) => !defined.includes(`.${name}`))).toEqual([]);

    const tokens = read('styles/tokens.css');
    const settings = [...css.matchAll(/var\((--[\w-]+)/g)].map((match) => match[1]);
    expect(
      settings.filter((name) => !tokens.includes(`${name}:`) && !css.includes(`${name}:`))
    ).toEqual([]);
  });
});
