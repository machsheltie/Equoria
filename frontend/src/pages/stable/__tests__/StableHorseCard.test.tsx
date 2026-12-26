/**
 * The stable page's horse card (Equoria-7ho8q.6.5), built from Stacey's approved
 * pictures (Q-DESK-1108 A).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from '@/test/utils';
import type { HorseListItemDto } from '@/lib/api-client';
import type { RosterTrainableHorse } from '@/lib/rosterStates';
import { archCrop } from '../archCrop';
import { StableHorseCard } from '../StableHorseCard';
import { statePill } from '../statePill';

/** 3 p.m. Eastern. */
const now = Date.parse('2026-12-23T20:00:00Z');
const daysAgo = (days: number) => new Date(now - days * 86_400_000).toISOString();
const vettedDaysAgo = (days: number) => `${daysAgo(days).slice(0, 10)}T00:00:00.000Z`;

const storm: HorseListItemDto = {
  id: 7,
  name: "Storm's Whisper",
  breed: { id: 1, name: 'Morgan' },
  age: 8,
  ageYears: 8,
  sex: 'Stallion',
  dateOfBirth: '2026-10-28T00:00:00.000Z',
  healthStatus: 'Good',
  displayedHealth: 'Good',
  imageUrl: '/images/breeds/morgan/dapplegrey.webp',
  phenotype: { colorName: 'Dapple Grey' },
  lastFedDate: daysAgo(0),
  lastGroomed: daysAgo(0),
  lastShod: daysAgo(0),
  lastVettedDate: vettedDaysAgo(0),
  breedingState: 'breedable',
} as HorseListItemDto;

const ready: RosterTrainableHorse = { age: 8, canTrain: true };

function renderCard(
  changes: Partial<HorseListItemDto> = {},
  trainable: RosterTrainableHorse | undefined = undefined
) {
  return render(
    <MemoryRouter>
      <StableHorseCard horse={{ ...storm, ...changes }} trainable={trainable} now={now} />
    </MemoryRouter>
  );
}

const card = () => screen.getByRole('link');
const dots = (container: HTMLElement) =>
  Object.fromEntries(
    [...container.querySelectorAll<HTMLElement>('.stable-card__mark')].map((mark) => [
      mark.textContent,
      mark.querySelector<HTMLElement>('.stable-card__dots')!.dataset.dots,
    ])
  );

beforeEach(() => {
  vi.useFakeTimers({ now, toFake: ['Date'] });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('the state pill', () => {
  const words = (
    changes: Partial<HorseListItemDto>,
    trainable: RosterTrainableHorse | undefined = undefined
  ) => statePill({ ...storm, ...changes }, trainable, now)?.words ?? null;

  it.each([
    ['In Foal · 3d', { breedingState: 'inFoal', inFoalSinceDate: daysAgo(4) }],
    ['Foaling Imminent', { breedingState: 'inFoal', inFoalSinceDate: daysAgo(7) }],
    ['In Foal', { breedingState: 'inFoal', inFoalSinceDate: undefined }],
    ['Request Waiting', { breedingState: 'requestWaiting' }],
    ['At Stud', { breedingState: 'atStud' }],
    ['Resting · 4d', { breedingState: 'resting', breedingCooldownEndsAt: daysAgo(-4) }],
    ['Retired', { breedingState: 'retired', ageYears: 21 }],
  ] as [string, Partial<HorseListItemDto>][])('says %s', (expected, changes) => {
    expect(words(changes)).toBe(expected);
  });

  it('says Ready to Train when the server says so', () => {
    expect(words({}, ready)).toBe('Ready to Train');
  });

  it('puts In Foal and Request Waiting before Ready to Train, and that before the rest', () => {
    expect(words({ breedingState: 'inFoal', inFoalSinceDate: daysAgo(4) }, ready)).toBe(
      'In Foal · 3d'
    );
    expect(words({ breedingState: 'requestWaiting' }, ready)).toBe('Request Waiting');
    expect(words({ breedingState: 'atStud' }, ready)).toBe('Ready to Train');
    expect(words({ breedingState: 'resting', breedingCooldownEndsAt: daysAgo(-4) }, ready)).toBe(
      'Ready to Train'
    );
  });

  it('puts In Foal before Retired for a retired mare in foal', () => {
    expect(
      words({ breedingState: 'inFoal', inFoalSinceDate: daysAgo(1), ageYears: 22, sex: 'Mare' })
    ).toBe('In Foal · 6d');
  });

  it.each([
    ['a foal', { ageYears: 1, breedingState: 'tooYoung' }, { age: 1, canTrain: true }],
    ['a horse with no trainer', {}, { age: 8, canTrain: false, ineligibleCode: 'trainerRequired' }],
    ['a horse in Bad health', { displayedHealth: 'Bad' }, ready],
    ['a resting trainee', {}, { age: 8, canTrain: false, nextEligibleAt: daysAgo(-2) }],
    ['a horse with no answer yet', {}, undefined],
  ] as [string, Partial<HorseListItemDto>, RosterTrainableHorse | undefined][])(
    'shows none for %s',
    (_who, changes, trainable) => {
      expect(words(changes, trainable)).toBeNull();
    }
  );

  it('says Retired, never Ready to Train, from 21', () => {
    expect(words({ ageYears: 21, breedingState: 'retired' }, { age: 21, canTrain: true })).toBe(
      'Retired'
    );
  });

  it('shows none for a breeding rest that is over or has no end, or a state it does not know', () => {
    expect(words({ breedingState: 'resting', breedingCooldownEndsAt: daysAgo(1) })).toBeNull();
    expect(words({ breedingState: 'resting', breedingCooldownEndsAt: null })).toBeNull();
    expect(words({ breedingState: 'somethingNew' as never })).toBeNull();
    expect(words({ breedingState: null })).toBeNull();
  });
});

describe('the card as one link', () => {
  it('leads to the horse, and nothing else in it can be pressed', () => {
    renderCard();
    expect(card()).toHaveAttribute('href', '/horses/7');
    expect(card()).toHaveAttribute('data-testid', 'horse-card');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(card().querySelectorAll('a, button, input, [tabindex]')).toHaveLength(0);
  });

  it('is named by the horse, its facts, its state and what it needs', () => {
    renderCard({ lastShod: daysAgo(8), lastFedDate: daysAgo(1) }, ready);
    expect(card()).toHaveAccessibleName(
      "Storm's Whisper, stallion, 8 years, Morgan, Dapple Grey, Ready to Train, needs feed, shoes"
    );
  });

  it('says the days to foaling in full', () => {
    renderCard({ sex: 'Mare', breedingState: 'inFoal', inFoalSinceDate: daysAgo(6) });
    expect(card()).toHaveAccessibleName(
      "Storm's Whisper, mare, 8 years, Morgan, Dapple Grey, In Foal, 1 day left"
    );
  });

  it('says a foal is close in the words of the list and the horse page', () => {
    renderCard({ sex: 'Mare', breedingState: 'inFoal', inFoalSinceDate: daysAgo(7) });
    expect(card()).toHaveAccessibleName(
      "Storm's Whisper, mare, 8 years, Morgan, Dapple Grey, In Foal, foaling imminent"
    );
    expect(screen.getByText('Foaling Imminent')).toBeInTheDocument();
  });

  it.each([
    ['Foaling Imminent', { breedingState: 'inFoal', inFoalSinceDate: daysAgo(7) }, true],
    ['Request Waiting', { breedingState: 'requestWaiting' }, true],
    ['Ready to Train', {}, false],
  ] as [string, Partial<HorseListItemDto>, boolean][])(
    'draws the two longest pills smaller, to fit their arch: %s',
    (words, changes, isLong) => {
      renderCard(changes, ready);
      expect(screen.getByText(words).hasAttribute('data-long')).toBe(isLong);
    }
  );

  it('says what each row of dots means', () => {
    renderCard({ lastGroomed: daysAgo(2), lastShod: daysAgo(1), lastFedDate: undefined });
    expect(card()).toHaveAccessibleDescription('Not fed yet. Groomed 2 days ago. Shod yesterday.');
  });

  it('gives a show winner the gold edge and says so', () => {
    const { unmount } = renderCard({ hasChampionship: true });
    expect(card()).toHaveClass('stable-card--winner');
    expect(card()).toHaveAccessibleName(/, Show winner/);
    unmount();
    renderCard();
    expect(card()).not.toHaveClass('stable-card--winner');
  });
});

describe('the care marks', () => {
  it('shows five dots on the day, fewer as days pass and none when due', () => {
    const { container } = renderCard({ lastGroomed: daysAgo(1), lastShod: daysAgo(7) });
    expect(dots(container)).toEqual({ Fed: '5', Groomed: '4', Shod: '0' });
  });

  it('shows none for care never given', () => {
    const { container } = renderCard({
      lastFedDate: undefined,
      lastGroomed: undefined,
      lastShod: undefined,
    });
    expect(dots(container)).toEqual({ Fed: '0', Groomed: '0', Shod: '0' });
  });

  it('has a quiet star in place of marks for a retired horse', () => {
    const { container } = renderCard({ ageYears: 24, breedingState: 'retired' });
    expect(dots(container)).toEqual({});
    expect(container.querySelector('.stable-card__quiet')).toBeInTheDocument();
    expect(card()).not.toHaveAccessibleDescription();
  });

  it('has no Shod mark for a retired mare in foal, whom the farrier never lists', () => {
    const { container } = renderCard({
      sex: 'Mare',
      ageYears: 22,
      breedingState: 'inFoal',
      inFoalSinceDate: daysAgo(1),
      lastShod: undefined,
    });
    expect(Object.keys(dots(container))).toEqual(['Fed', 'Groomed']);
  });
});

describe('the blue heart', () => {
  const heart = (container: HTMLElement) => container.querySelector('.stable-card__heart');

  it('shows only when the horse needs care', () => {
    const { container, unmount } = renderCard();
    expect(heart(container)).not.toBeInTheDocument();
    unmount();
    expect(heart(renderCard({ lastFedDate: daysAgo(1) }).container)).toBeInTheDocument();
  });

  it('covers a vet visit, which has no mark of its own', () => {
    const { container } = renderCard({ lastVettedDate: vettedDaysAgo(8) });
    expect(heart(container)).toBeInTheDocument();
    expect(card()).toHaveAccessibleName(/, needs a vet visit$/);
  });

  it('covers Bad health when no care is due', () => {
    const { container } = renderCard({ displayedHealth: 'Bad' });
    expect(heart(container)).toBeInTheDocument();
    expect(card()).toHaveAccessibleName(/, Bad health$/);
  });

  it('comes at the Eastern midnight the card is given, with the dots', () => {
    const midnight = Date.parse('2026-12-24T05:00:00Z');
    const cardAt = (moment: number) =>
      render(
        <MemoryRouter>
          <StableHorseCard horse={storm} now={moment} />
        </MemoryRouter>
      );
    const before = cardAt(midnight - 1);
    expect(heart(before.container)).not.toBeInTheDocument();
    expect(dots(before.container).Fed).toBe('5');
    before.unmount();
    const { container } = cardAt(midnight);
    expect(heart(container)).toBeInTheDocument();
    expect(dots(container).Fed).toBe('0');
  });

  it('is not on a retired horse', () => {
    const { container } = renderCard({
      ageYears: 24,
      breedingState: 'retired',
      lastFedDate: undefined,
    });
    expect(heart(container)).not.toBeInTheDocument();
  });
});

describe('the words', () => {
  it('writes breed and age, then the named color', () => {
    renderCard({ phenotype: { colorName: 'Standard Bay', shade: 'standard', E: 'E/e' } });
    expect(screen.getByText('Morgan · 8y')).toBeInTheDocument();
    expect(screen.getByText('Bay')).toBeInTheDocument();
    expect(card().textContent).not.toContain('E/e');
  });

  it('counts a newborn in days, not "0y"', () => {
    renderCard({ ageYears: 0, dateOfBirth: vettedDaysAgo(2), breedingState: 'tooYoung' });
    expect(screen.getByText('Morgan · 2 days')).toBeInTheDocument();
    expect(card()).toHaveAccessibleName(/, 2 days, Morgan/);
  });

  it('gives a horse a week old its year when the list was sent before midnight', () => {
    renderCard({ ageYears: 0, dateOfBirth: vettedDaysAgo(7), breedingState: 'tooYoung' });
    expect(screen.getByText('Morgan · 1y')).toBeInTheDocument();
    expect(card()).toHaveAccessibleName(/, 1 year, Morgan/);
  });

  it('leaves out a breed or color that is not recorded', () => {
    renderCard({ breed: null, phenotype: null });
    expect(screen.getByText('8y')).toBeInTheDocument();
    expect(card()).toHaveAccessibleName("Storm's Whisper, stallion, 8 years");
    expect(card().textContent).not.toMatch(/unknown|not recorded|undefined|null/i);
  });

  it('keeps the whole of the longest name', () => {
    const name = 'Her Royal Highness Countess Marigold III';
    expect(name).toHaveLength(40);
    renderCard({ name });
    const shown = screen.getByText(name);
    expect(Number(shown.style.getPropertyValue('--name-width'))).toBeGreaterThan(20);
  });
});

describe('the horse in the arch', () => {
  const picture = (container: HTMLElement) => container.querySelector('img');

  it('is her own color picture, late to load and silent', () => {
    const { container } = renderCard();
    expect(picture(container)).toHaveAttribute('src', '/images/breeds/morgan/dapplegrey.webp');
    expect(picture(container)).toHaveAttribute('loading', 'lazy');
    expect(picture(container)).toHaveAttribute('alt', '');
  });

  it('is her initial when her breed has no picture', () => {
    const { container } = renderCard({ imageUrl: undefined, breed: { id: 9, name: 'Shire' } });
    expect(picture(container)).not.toBeInTheDocument();
    expect(container.querySelector('.stable-arch__crest')).toHaveTextContent('S');
  });

  it.each([
    ['’Tis Élan', 'T'],
    ['élan', 'É'],
    ['42nd Street', '4'],
    ['★', ''],
  ])('puts the first letter or number of %s on the crest, unspoken', (name, initial) => {
    const { container } = renderCard({
      name,
      imageUrl: undefined,
      breed: { id: 9, name: 'Shire' },
    });
    const crest = container.querySelector('.stable-arch__crest');
    expect(crest?.textContent).toBe(initial);
    expect(crest?.closest('[aria-hidden="true"]')).toBeInTheDocument();
  });

  it('is her initial when the picture does not load', () => {
    const { container } = renderCard();
    fireEvent.error(picture(container)!);
    expect(picture(container)).not.toBeInTheDocument();
    expect(container.querySelector('.stable-arch__crest')).toHaveTextContent('S');
  });

  it('frames each breed by its own neck, and the rest alike', () => {
    expect(archCrop('/images/breeds/abaga/fadingblack.webp')).toEqual({
      neck: 0.5,
      faces: 'right',
    });
    expect(archCrop('/images/breeds/akhal-teke/perlino.webp').neck).toBe(0.54);
    expect(archCrop('/images/breeds/hackneyPony/blueroan.webp').neck).toBe(0.6);
    expect(archCrop('/images/breeds/shire/blueroan.webp')).toEqual({ neck: 0.54, faces: 'right' });
  });

  it('frames the breed pictures that look left from the left', () => {
    expect(archCrop('/images/breeds/cutout/arabian.webp').faces).toBe('left');
    expect(archCrop('/images/breeds/cutout/friesian.webp').faces).toBe('right');
  });
});
