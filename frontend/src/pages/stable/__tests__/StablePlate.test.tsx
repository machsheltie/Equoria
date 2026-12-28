/**
 * The stable's name plate and painting (Equoria-7ho8q.6.4), built from Stacey's
 * approved pictures (Q-DESK-1108 A).
 *
 * 'the night ground', changed by Equoria-7ho8q.6.15. Old: the plain night
 * (--stable-night) comes with the page shell. New: the stars (--stable-stars) do;
 * Stacey's painting stands where the night was (Q-DESK-1217 A).
 *
 * Equoria-erliz (owner ruling 2026-12-28: name the stable "right there on the
 * page"). Old: with no name, "Name your stable" was a link to /profile. New: it
 * is a button that opens a field on the plate (StableName.test.tsx); no link. A
 * named plate now has a rename button too, so the Fed pill is asked for by name.
 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from '@/test/utils';
import { StablePlate, type StablePlateProps } from '../StablePlate';
import { StableScene } from '../StableScene';
import { stableArt } from '../stableArt';

/** A real width for the page's own media question; jsdom has no layout. */
function screenIs(width: number) {
  vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => {
    const least = Number(/min-width:\s*(\d+)px/.exec(query)?.[1] ?? 0);
    return {
      matches: width >= least,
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

function renderPlate(props: Partial<StablePlateProps> = {}) {
  const onOpenCare = vi.fn();
  const view = render(
    <MemoryRouter>
      <StablePlate
        stableName="Starlight Meadows"
        level={18}
        horseCount={108}
        fed={{ fedToday: 78, canBeFed: 99 }}
        onOpenCare={onOpenCare}
        {...props}
      />
    </MemoryRouter>
  );
  return { ...view, onOpenCare };
}

const heading = () => screen.getByRole('heading', { level: 1 });
const meterFill = (container: HTMLElement) =>
  container.querySelector<HTMLElement>('.stable-plate__fill');

afterEach(() => {
  vi.restoreAllMocks();
});

describe('the night ground', () => {
  it('comes with the page shell, before the page itself has loaded', () => {
    const read = (file: string) => readFileSync(path.resolve(process.cwd(), 'src', file), 'utf8');
    const shell = read('styles/fullWidthPage.css');
    expect(shell).toContain('--stable-stars:');
    const drawn = ['pages/stable/stableCard.css', 'pages/stable/stableScene.css'].map(read);
    const used = [...drawn.join('').matchAll(/var\((--stable-(?:stars|night))\b/g)].map(
      (match) => match[1]
    );
    expect(used).toContain('--stable-stars');
    expect(used.filter((name) => !shell.includes(`${name}:`))).toEqual([]);
    // Said in one place only.
    expect(read('pages/stable/stableScene.css')).not.toMatch(/--stable-(night|stars):/);
  });
});

describe('StablePlate name', () => {
  it('shows the stable name, and says "stable" in the top heading', () => {
    renderPlate();
    expect(screen.getByText('Starlight Meadows')).toBeInTheDocument();
    expect(heading()).toHaveAccessibleName('Starlight Meadows stable');
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('does not say "stable" twice when the name has it', () => {
    renderPlate({ stableName: 'Moonrise Stables' });
    expect(heading()).toHaveAccessibleName('Moonrise Stables');
  });

  it.each([null, undefined, '', '   '])('with no name yet (%j) offers to name it', (stableName) => {
    renderPlate({ stableName });
    expect(heading()).toHaveAccessibleName('My Stable');
    expect(screen.getByRole('button', { name: 'Name your stable' })).toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('shows a 40-letter name whole, in the smaller lettering', () => {
    const name = 'Wildflower Hollow Moonlit Meadows Stable';
    expect(name).toHaveLength(40);
    renderPlate({ stableName: name });
    expect(heading()).toHaveAccessibleName(name);
    expect(heading()).toHaveAttribute('data-name-length', 'veryLong');
  });

  it('keeps the drawn lettering for a name as long as the drawn one', () => {
    renderPlate();
    expect(heading()).toHaveAttribute('data-name-length', 'short');
  });
});

describe('StablePlate portrait and level', () => {
  it('shows the level on the portrait cut from her picture', () => {
    const { container } = renderPlate();
    expect(screen.getByText('Lvl 18')).toBeInTheDocument();
    expect(container.querySelector('img')).toHaveAttribute('src', stableArt.playerPortrait.src);
  });

  it("shows the player's own picture when the server sends one", () => {
    const { container } = renderPlate({ avatarUrl: '/uploads/me.webp' });
    expect(container.querySelector('img')).toHaveAttribute('src', '/uploads/me.webp');
  });

  it('shows no level mark when there is no level', () => {
    renderPlate({ level: undefined });
    expect(screen.queryByText(/Lvl/)).not.toBeInTheDocument();
  });
});

describe('StablePlate counts', () => {
  it('shows the whole stable and how many are fed today', () => {
    const { container } = renderPlate();
    expect(container.querySelector('.stable-plate__count')).toHaveTextContent('108 horses');
    expect(screen.getByText('78/99 Fed')).toBeInTheDocument();
    expect(meterFill(container)?.style.width).toBe(`${(78 / 99) * 100}%`);
  });

  it('says "1 horse"', () => {
    const { container } = renderPlate({ horseCount: 1, fed: { fedToday: 0, canBeFed: 1 } });
    expect(container.querySelector('.stable-plate__count')).toHaveTextContent(/^1 horse$/);
  });

  it('shows a dash, never 0, for numbers that have not arrived', () => {
    const { container } = renderPlate({ horseCount: undefined, fed: undefined });
    expect(container.querySelector('.stable-plate__count')).toHaveTextContent('–');
    expect(container.querySelector('.stable-plate__fed')).toHaveTextContent('– Fed');
    expect(container).not.toHaveTextContent('0');
    expect(meterFill(container)).toBeNull();
  });

  it('leaves the bar and pill out of a stable with no horses', () => {
    const { container } = renderPlate({ horseCount: 0, fed: { fedToday: 0, canBeFed: 0 } });
    expect(container.querySelector('.stable-plate__count')).toHaveTextContent('0 horses');
    expect(container.querySelector('.stable-plate__meter')).toBeNull();
    expect(container.querySelector('.stable-plate__fed')).toBeNull();
  });

  it('says so when every horse is retired and none can be fed', () => {
    screenIs(390);
    const { container } = renderPlate({ horseCount: 2, fed: { fedToday: 0, canBeFed: 0 } });
    expect(screen.getByRole('button', { name: /None to feed/ })).toBeInTheDocument();
    expect(container.querySelector('.stable-plate__meter')).toBeNull();
  });
});

describe('StablePlate Fed pill', () => {
  it.each([320, 390, 1199])('opens the care sheet at %i px', async (width) => {
    screenIs(width);
    const { onOpenCare } = renderPlate();
    const pill = screen.getByRole('button', {
      name: "78/99 Fed today. Open Tonight's Care",
    });
    expect(pill).toHaveAttribute('aria-haspopup', 'dialog');
    await userEvent.click(pill);
    expect(onOpenCare).toHaveBeenCalledTimes(1);
  });

  it.each([1200, 1920])('is plain text at %i px, beside the open care list', (width) => {
    screenIs(width);
    const { container } = renderPlate();
    expect(screen.queryByRole('button', { name: /Fed/ })).not.toBeInTheDocument();
    expect(container.querySelector('.stable-plate__fed')).toHaveTextContent('78/99 Fed');
    expect(container).not.toHaveTextContent('Open Tonight');
  });
});

describe('StableScene', () => {
  it('is scenery: the painting has no words for a screen reader', () => {
    const { container } = render(<StableScene />);
    const painting = container.querySelector('img');
    expect(painting).toHaveAttribute('alt', '');
    expect(painting).toHaveAttribute('src', stableArt.wideScene.src);
    expect(container.querySelector('source')).toHaveAttribute('srcset', stableArt.phoneScene.src);
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  it.each(Object.entries(stableArt))('%s is a real WebP of the size it says', (_name, art) => {
    const file = path.resolve(process.cwd(), 'public', art.src.slice(1));
    expect(existsSync(file)).toBe(true);
    const bytes = readFileSync(file);
    expect(bytes.toString('latin1', 8, 16)).toBe('WEBPVP8 ');
    expect([bytes.readUInt16LE(26) & 0x3fff, bytes.readUInt16LE(28) & 0x3fff]).toEqual([
      art.width,
      art.height,
    ]);
  });
});
