/**
 * The barn frame, rail and utility row (Equoria-1sx3d.4). Layout, contrast and
 * press areas are checked in a real browser; this covers names, keys, counts,
 * the three other states, and the promise that no stock styling creeps in.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { RosterBay, RosterBays, RosterFrame, type RosterFrameProps } from '../RosterFrame';

const counts = { all: 1204, mares: 22, stallions: 999, colts: 1, fillies: 0, retired: 5 };
const barnNames = ['View All', 'Mares', 'Stallions', 'Colts', 'Fillies', 'Retired'];

/** Holds the open barn and mode, as the page will. */
function Roster(props: Partial<RosterFrameProps>) {
  const [barn, setBarn] = React.useState(props.barn ?? 'all');
  const [mode, setMode] = React.useState(props.mode ?? 'portrait');
  return (
    <MemoryRouter>
      <RosterFrame
        status="ready"
        counts={counts}
        {...props}
        barn={barn}
        onBarnChange={(next) => {
          setBarn(next);
          props.onBarnChange?.(next);
        }}
        mode={mode}
        onModeChange={(next) => {
          setMode(next);
          props.onModeChange?.(next);
        }}
      >
        {props.children ?? <p>The horses in {barn}</p>}
      </RosterFrame>
    </MemoryRouter>
  );
}

const tab = (name: string) => screen.getByRole('tab', { name });

describe('the barn rail', () => {
  it('names the six barns as today, with the count as a description', () => {
    render(<Roster />);
    expect(screen.getAllByRole('tab')).toHaveLength(6);
    for (const name of barnNames) expect(tab(name)).toBeInTheDocument();
    expect(tab('View All')).toHaveAccessibleDescription('1,204 horses');
    expect(tab('Stallions')).toHaveAccessibleDescription('999 horses');
    expect(tab('Colts')).toHaveAccessibleDescription('1 horse');
    expect(tab('Fillies')).toHaveAccessibleDescription('0 horses');
  });

  it('moves with the arrow, Home and End keys, opening each barn it lands on', async () => {
    const user = userEvent.setup();
    render(<Roster />);
    await user.tab();
    expect(tab('View All')).toHaveFocus();

    await user.keyboard('{ArrowRight}');
    expect(tab('Mares')).toHaveFocus();
    expect(tab('Mares')).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tabpanel', { name: 'Mares' })).toHaveTextContent(
      'The horses in mares'
    );

    await user.keyboard('{End}');
    expect(tab('Retired')).toHaveFocus();
    await user.keyboard('{ArrowRight}');
    expect(tab('View All')).toHaveFocus();
    await user.keyboard('{ArrowLeft}');
    expect(tab('Retired')).toHaveFocus();
    await user.keyboard('{Home}');
    expect(tab('View All')).toHaveAttribute('aria-selected', 'true');
  });

  it("lights no fixture for one of the player's own barns, and stays reachable by keyboard", async () => {
    const user = userEvent.setup();
    render(<Roster barn="custom:7" ownBarnName="Show String" />);
    for (const name of barnNames) expect(tab(name)).toHaveAttribute('aria-selected', 'false');
    expect(screen.getByRole('region', { name: 'Show String' })).toHaveTextContent(
      'The horses in custom:7'
    );
    await user.tab();
    expect(tab('View All')).toHaveFocus();
    await user.click(tab('Colts'));
    expect(screen.getByRole('tabpanel', { name: 'Colts' })).toBeInTheDocument();
  });
});

describe('the title and utility row', () => {
  it('titles the page and counts the horses', () => {
    const { rerender } = render(<Roster banner={<span>Crest</span>} ownBarns={<p>Barns</p>} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Stable: Horse Roster' })).toBeVisible();
    expect(document.querySelector('.roster-title__count')).toHaveTextContent('1,204 horses');
    expect(screen.getByText('Crest')).toBeInTheDocument();
    expect(screen.getByText('Barns')).toBeInTheDocument();
    rerender(<Roster counts={{ ...counts, all: 1 }} />);
    expect(document.querySelector('.roster-title__count')).toHaveTextContent('1 horse');
  });

  it('switches between Portrait and Ledger, and ignores a press on the open one', async () => {
    const user = userEvent.setup();
    const onModeChange = vi.fn();
    render(<Roster onModeChange={onModeChange} />);
    const view = within(screen.getByRole('group', { name: 'Roster view' }));
    await user.click(view.getByRole('button', { name: 'Portrait' }));
    expect(onModeChange).not.toHaveBeenCalled();
    await user.click(view.getByRole('button', { name: 'Ledger' }));
    expect(onModeChange).toHaveBeenCalledExactlyOnceWith('ledger');
    expect(view.getByRole('button', { name: 'Ledger' })).toHaveAttribute('aria-pressed', 'true');
    expect(view.getByRole('button', { name: 'Portrait' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('searches, says the order in words, and opens Refine Roster', async () => {
    const user = userEvent.setup();
    const onSearch = vi.fn();
    const onToggle = vi.fn();
    const buttonRef = React.createRef<HTMLButtonElement>();
    render(
      <Roster
        search={{ value: '', onChange: onSearch }}
        sortWords="Sorted: Speed, high to low"
        refine={{ open: false, onToggle, buttonRef }}
        announcement="6 horses found"
      />
    );
    await user.type(screen.getByRole('searchbox', { name: 'Search horses' }), 'L');
    expect(onSearch).toHaveBeenCalledWith('L');
    expect(screen.getByText('Sorted: Speed, high to low')).toBeInTheDocument();
    const refine = screen.getByRole('button', { name: 'Refine Roster' });
    expect(refine).toHaveAttribute('aria-expanded', 'false');
    expect(buttonRef.current).toBe(refine);
    await user.click(refine);
    expect(onToggle).toHaveBeenCalledOnce();
    expect(screen.getByRole('status')).toHaveTextContent('6 horses found');
  });

  describe('after scrolling', () => {
    // jsdom has no layout, so the browser's report that the title left is sent by hand.
    let report: (titleInView: boolean) => void;
    beforeEach(() => {
      vi.stubGlobal(
        'IntersectionObserver',
        class {
          constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
            report = (isIntersecting) => callback([{ isIntersecting }]);
          }
          observe() {}
          disconnect() {}
        }
      );
    });
    afterEach(() => vi.unstubAllGlobals());

    it('shows the short title quietly, keeps all six barns, and takes it away again', () => {
      render(<Roster />);
      expect(screen.queryByText('Horse Roster · 1,204')).not.toBeInTheDocument();
      act(() => report(false));
      expect(screen.getByText('Horse Roster · 1,204')).toHaveAttribute('aria-hidden', 'true');
      for (const name of barnNames) expect(tab(name)).toBeInTheDocument();
      act(() => report(true));
      expect(screen.queryByText('Horse Roster · 1,204')).not.toBeInTheDocument();
    });
  });
});

describe('the measured heights', () => {
  // jsdom has no layout, so each height and the browser's report are given by hand.
  let resize: (() => void) | undefined;
  let heights = { pinned: 0, above: 0 };
  beforeEach(() => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          resize = callback;
        }
        observe() {}
        disconnect() {
          resize = undefined;
        }
      }
    );
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: Element
    ) {
      const isPinned = this.classList.contains('roster-pinned');
      return { height: isPinned ? heights.pinned : heights.above } as DOMRect;
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('follow the pinned rows and what is above them, so focus stays clear of both', () => {
    const { container, unmount } = render(<Roster sortWords="Sorted: Horse, A–Z" />);
    const frame = container.querySelector<HTMLElement>('.roster-frame')!;
    const read = () =>
      ['pinned', 'above'].map((name) => frame.style.getPropertyValue(`--roster-${name}-height`));
    heights = { pinned: 163.8, above: 36 };
    act(() => resize?.());
    expect(read()).toEqual(['164px', '36px']);
    heights = { pinned: 216, above: 80 };
    act(() => resize?.());
    expect(read()).toEqual(['216px', '80px']);
    unmount();
    expect(resize).toBeUndefined();
  });
});

describe('the top bar', () => {
  // jsdom has no layout: the bar's height and the browser's reports are given by hand.
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('is followed when its height changes, so the title leaves at its lower edge', () => {
    let barHeight = 75;
    const resizes: (() => void)[] = [];
    const margins: (string | undefined)[] = [];
    let watching = 0;
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          resizes.push(callback);
        }
        observe() {}
        disconnect() {}
      }
    );
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(_callback: unknown, options?: { rootMargin?: string }) {
          margins.push(options?.rootMargin);
        }
        observe() {
          watching += 1;
        }
        disconnect() {
          watching -= 1;
        }
      }
    );
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: Element
    ) {
      return { height: this.classList.contains('roster-pin-probe') ? barHeight : 0 } as DOMRect;
    });

    const { unmount } = render(<Roster />);
    expect(margins).toEqual(['-75px 0px 0px 0px']);
    // A second row in the top bar.
    barHeight = 123.5;
    act(() => resizes.forEach((resize) => resize()));
    expect(margins).toEqual(['-75px 0px 0px 0px', '-124px 0px 0px 0px']);
    expect(watching).toBe(1);
    unmount();
    expect(watching).toBe(0);
  });
});

describe('the other states', () => {
  const controls = {
    search: { value: '', onChange: () => {} },
    refine: { open: false, onToggle: () => {} },
  };

  it('loading: the barn is there at once, counts are unknown, one announcement', () => {
    render(<Roster status="loading" {...controls} />);
    expect(screen.getByRole('status', { name: 'Loading horses' })).toHaveAttribute(
      'aria-busy',
      'true'
    );
    expect(screen.getAllByText('Loading horses')).toHaveLength(1);
    expect(tab('Mares')).toHaveAccessibleDescription('— not counted yet');
    expect(document.querySelector('.roster-title__count')).toHaveTextContent(/^—$/);
    expect(document.querySelectorAll('.roster-bay').length).toBeGreaterThan(5);
    expect(screen.getByRole('button', { name: 'Ledger' })).toBeInTheDocument();
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
    expect(screen.queryByText(/The horses in/)).not.toBeInTheDocument();
  });

  it('failed: says so, never "empty" or 0, and Try Again keeps the place in the page', async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();
    render(
      <Roster status="failed" failure={{ message: 'Please try again.', onRetry }} {...controls} />
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Unable to Load HorsesPlease try again.');
    expect(tab('View All')).toHaveAccessibleDescription('— not counted yet');
    expect(screen.queryByText('Your stalls are ready')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Refine Roster' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try Again' }));
    expect(onRetry).toHaveBeenCalledOnce();
    expect(screen.getByRole('tabpanel')).toHaveFocus();
  });

  it('no horses: zeros, two ways to get one, and no control with nothing to act on', () => {
    render(<Roster status="noHorses" {...controls} />);
    for (const name of barnNames) expect(tab(name)).toHaveAccessibleDescription('0 horses');
    expect(screen.getByRole('heading', { name: 'Your stalls are ready' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Horse Trader' })).toHaveAttribute(
      'href',
      '/marketplace/horse-trader'
    );
    expect(screen.getByRole('link', { name: 'Horse Marketplace' })).toHaveAttribute(
      'href',
      '/marketplace/horses'
    );
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
  });
});

describe('authored, not stock', () => {
  it('uses only its own classes and the shared horse page ones, and no stock icon', () => {
    for (const status of ['ready', 'loading', 'failed', 'noHorses'] as const) {
      const { container, unmount } = render(
        <Roster
          status={status}
          search={{ value: '', onChange: () => {} }}
          refine={{ open: true, onToggle: () => {} }}
          failure={{ message: 'Please try again.', onRetry: () => {} }}
          sortWords="Sorted: Horse, A–Z"
        >
          <RosterBays>
            <RosterBay />
          </RosterBays>
        </Roster>
      );
      const classes = [...container.querySelectorAll('[class]')].flatMap((element) => [
        ...element.classList,
      ]);
      expect(classes.filter((name) => !/^(roster|horse-page)-/.test(name))).toEqual([]);
      expect(container.querySelector('svg')).toBeNull();
      unmount();
    }
  });

  it('defines every class and token it uses', () => {
    const read = (file: string) => readFileSync(path.resolve(process.cwd(), 'src', file), 'utf8');
    const folder = 'pages/stable-roster/';
    const css = read(`${folder}roster.css`);
    const defined = css + read('styles/horsePage.css');
    const markup = ['BarnRail.tsx', 'RosterFrame.tsx', 'RosterUtilityRow.tsx']
      .map((file) => read(folder + file))
      .join('\n');
    const attributes = [...markup.matchAll(/className=(?:"([^"]+)"|\{([^}]+)\})/g)].map(
      (match) => match[1] ?? match[2]
    );
    const used = attributes.join(' ').match(/\b(?:roster|horse-page)-[\w-]*\w/g) ?? [];
    expect(used.length).toBeGreaterThan(20);
    expect([...new Set(used)].filter((name) => !defined.includes(`.${name}`))).toEqual([]);

    const tokens = read('styles/tokens.css');
    const settings = [...css.matchAll(/var\((--[\w-]+)/g)].map((match) => match[1]);
    const unknown = settings.filter(
      (name) => !tokens.includes(`${name}:`) && !css.includes(`${name}:`)
    );
    expect(unknown).toEqual([]);
  });
});
