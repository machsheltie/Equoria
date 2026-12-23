/**
 * Tonight's Care and the Almanac on the stable page (Equoria-7ho8q.6.7), from
 * Stacey's approved pictures (Q-DESK-1108 A). No page uses them before
 * Equoria-7ho8q.6.9.
 */
import { useState, type ComponentProps } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BrowserRouter, MemoryRouter } from '@/test/utils';
import type { HorseListItemDto } from '@/lib/api-client';
import { CareSheet } from '../CareSheet';
import { CareSide } from '../CareSide';

type SideProps = ComponentProps<typeof CareSide>;

const day = 86_400_000;
const now = Date.now();
const ago = (days: number) => new Date(now - days * day).toISOString();
const dateAgo = (days: number) => `${ago(days).slice(0, 10)}T00:00:00.000Z`;

function horse(id: number, name: string, fields: Partial<HorseListItemDto> = {}) {
  return {
    id,
    name,
    sex: 'Mare',
    ageYears: 7,
    breed: { id: 1, name: 'Morgan' },
    displayedHealth: 'Good',
    vetHealth: 'Good',
    lastFedDate: ago(0),
    lastGroomed: ago(0),
    lastShod: ago(0),
    lastVettedDate: dateAgo(0),
    ...fields,
  } as HorseListItemDto;
}

const inNeed = [
  horse(11, 'Lady Marigold', { lastFedDate: ago(2) }),
  horse(12, "Nova's Echo", { lastGroomed: ago(4) }),
  horse(13, 'Juniper Jack', { lastShod: ago(9) }),
  horse(14, 'Midnight Sovereign', { lastVettedDate: dateAgo(10) }),
];

const props = (over: Partial<SideProps> = {}): SideProps => ({
  horses: inNeed,
  shows: [],
  now,
  onSeeAll: () => {},
  onRetryShows: () => {},
  ...over,
});
const renderSide = (over?: Partial<SideProps>) =>
  render(
    <MemoryRouter>
      <CareSide {...props(over)} />
    </MemoryRouter>
  );
const side = () => screen.getByRole('complementary', { name: "Tonight's Care" });
const countOf = (label: string) =>
  screen.getByText(label, { selector: 'dt' }).parentElement!.querySelector('dd')!;

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Tonight's Care", () => {
  it('counts each care and names the horses, with one link each to where it is given', () => {
    renderSide();
    for (const label of ['Unfed', 'Grooming', 'Farrier', 'Vet']) {
      expect(countOf(label)).toHaveTextContent('1');
    }
    const links = within(side()).getAllByRole('link');
    expect(links.map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      ['Feed Lady Marigold', '/horses/11'],
      ["Groom Nova's Echo", '/horses/12#care'],
      ['Shoe Juniper Jack', '/farrier?horseId=13'],
      ['Vet for Midnight Sovereign', '/vet?horseId=14'],
    ]);
    expect(screen.getByText('last fed 2 days ago')).toBeInTheDocument();
  });

  it('counts from the moment it is given, and names no horse before its time', () => {
    renderSide({ horses: [horse(1, 'Supper')], now: now + day });
    expect(countOf('Unfed')).toHaveTextContent('1');
    expect(within(side()).getByRole('link', { name: 'Feed Supper' })).toBeInTheDocument();
    expect(screen.queryByText('Everyone is cared for tonight.')).not.toBeInTheDocument();
  });

  it('is out of reach while Refine lies over it', () => {
    const { container, rerender } = renderSide({ inert: true });
    const aside = container.querySelector('.care-side');
    expect(aside).toHaveAttribute('inert');
    rerender(
      <MemoryRouter>
        <CareSide {...props({ inert: false })} />
      </MemoryRouter>
    );
    expect(aside).not.toHaveAttribute('inert');
  });

  it('turns on Needs Care from "See all", counting horses, not cares', async () => {
    const onSeeAll = vi.fn();
    const many = Array.from({ length: 32 }, (_, i) =>
      horse(i + 1, `Horse ${i + 1}`, { lastFedDate: ago(1), lastGroomed: ago(5) })
    );
    renderSide({ horses: [...many, horse(90, 'Well')], onSeeAll });
    await userEvent.click(screen.getByRole('button', { name: 'See all 32 horses that need care' }));
    expect(onSeeAll).toHaveBeenCalledOnce();
  });

  it('offers no "See all" when every one is already named', () => {
    renderSide();
    expect(screen.queryByRole('button', { name: /See all/ })).not.toBeInTheDocument();
  });

  it('says so when everyone is cared for', () => {
    renderSide({ horses: [horse(1, 'Well')] });
    expect(screen.getByText('Everyone is cared for tonight.')).toBeInTheDocument();
    expect(countOf('Unfed')).toHaveTextContent('0');
    expect(within(side()).queryByRole('link')).not.toBeInTheDocument();
  });

  it('shows a dash, never 0 or "cared for", until the horses are known', () => {
    renderSide({ horses: undefined, shows: undefined });
    expect(countOf('Unfed')).toHaveTextContent('–');
    expect(countOf('Unfed')).not.toHaveTextContent('0');
    expect(screen.queryByText(/cared for/)).not.toBeInTheDocument();
    expect(screen.queryByText('Nothing is coming up yet.')).not.toBeInTheDocument();
  });

  it('leaves the news of horses that cannot be read to the page', () => {
    const { container } = renderSide({ horses: undefined, horsesFailed: true, shows: [] });
    expect(countOf('Unfed')).toHaveTextContent('–');
    expect(container.querySelector('.care-row')).toBeNull();
    expect(screen.queryByRole('heading', { name: 'The Almanac' })).not.toBeInTheDocument();
  });

  it('is not there for a stable with no horses', () => {
    renderSide({ horses: [] });
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
  });
});

describe('the Almanac', () => {
  const foals = (days: number) => horse(1, 'Ivory Lullaby', { inFoalSinceDate: ago(7 - days) });
  const lines = () =>
    within(screen.getByRole('list', { name: 'The Almanac' }))
      .getAllByRole('listitem')
      .map((line) => line.textContent);

  it('says today, tomorrow or the days left', () => {
    const { unmount } = renderSide({ horses: [foals(0)] });
    expect(lines()[0]).toBe('Today Ivory Lullaby foals · Morgan');
    unmount();
    renderSide({ horses: [foals(1)] });
    expect(lines()[0]).toBe('Tomorrow Ivory Lullaby foals · Morgan');
    expect(lines()[1]).toBe('7dIn 7 days Farrier due · 1 horse');
  });

  it('keeps the other lines when the shows cannot be read, and tries again', async () => {
    const onRetryShows = vi.fn();
    renderSide({ shows: undefined, showsFailed: true, onRetryShows });
    expect(screen.getByText('Shows could not be loaded')).toBeInTheDocument();
    expect(lines()).toHaveLength(1);
    await userEvent.click(screen.getByRole('button', { name: 'Try Again' }));
    expect(onRetryShows).toHaveBeenCalledOnce();
  });

  it('says when nothing lies ahead, but not while the shows are still coming', () => {
    const retired = [horse(1, 'Old', { ageYears: 24 })];
    const { unmount } = renderSide({ horses: retired });
    expect(screen.getByText('Nothing is coming up yet.')).toBeInTheDocument();
    unmount();
    renderSide({ horses: retired, shows: undefined });
    expect(screen.queryByText('Nothing is coming up yet.')).not.toBeInTheDocument();
  });
});

describe('the care sheet', () => {
  function Page({ onSeeAll = () => {} }: { onSeeAll?: () => void }) {
    const [open, setOpen] = useState(false);
    return (
      <BrowserRouter>
        <button type="button" onClick={() => setOpen(true)}>
          78/99 Fed
        </button>
        <CareSheet {...props({ onSeeAll })} open={open} onClose={() => setOpen(false)} />
      </BrowserRouter>
    );
  }
  const many = () => screen.queryByRole('dialog', { name: "Tonight's Care" });
  async function openSheet(onSeeAll?: () => void) {
    render(<Page onSeeAll={onSeeAll} />);
    await userEvent.click(screen.getByRole('button', { name: '78/99 Fed' }));
    expect(many()).toBeInTheDocument();
    // The pop-up takes its place in history a tick after it opens.
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  const isGone = () =>
    waitFor(() => {
      expect(many()).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: '78/99 Fed' })).toHaveFocus();
    });

  it('holds the care rows and the Almanac, and starts at its title', async () => {
    await openSheet();
    expect(within(many()!).getByRole('link', { name: 'Feed Lady Marigold' })).toBeInTheDocument();
    expect(within(many()!).getByRole('list', { name: 'The Almanac' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: "Tonight's Care" })).toHaveFocus();
  });

  it('closes with Escape and gives focus back', async () => {
    await openSheet();
    await userEvent.keyboard('{Escape}');
    await isGone();
  });

  it('closes with its button and gives focus back', async () => {
    await openSheet();
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    await isGone();
  });

  it('closes with Back, on the same page, and gives focus back', async () => {
    const address = window.location.href;
    await openSheet();
    window.history.back();
    await isGone();
    expect(window.location.href).toBe(address);
  });

  it('is not open where the care side stands beside the horses', async () => {
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (query: string) =>
        ({
          matches: query === '(min-width: 1200px)',
          media: query,
          addEventListener: () => {},
          removeEventListener: () => {},
        }) as unknown as MediaQueryList
    );
    const onClose = vi.fn();
    render(
      <MemoryRouter>
        <CareSheet {...props()} open onClose={onClose} />
      </MemoryRouter>
    );
    expect(many()).not.toBeInTheDocument();
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });
});
