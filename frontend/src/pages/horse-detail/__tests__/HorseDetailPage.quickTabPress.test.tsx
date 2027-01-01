/**
 * The horse page keeps its open tab in the address (useHorseTab). A second press
 * made before the first is drawn must still count (Equoria-tce2d). In the two
 * press cases both presses sit in one act() so that nothing is redrawn between
 * them. The three press case needs a drawing between presses, so it leaves act()
 * and lets React draw as it does in a browser.
 */
import * as React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { act, render, screen, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import HorseDetailPage from '../../HorseDetailPage';
import { MockAuthProvider } from '../../../test/utils';

/** Shows the address; onDrawn hears each one once it is on screen. */
function Address({ onDrawn }: { onDrawn?: (search: string) => void }) {
  const { search } = useLocation();
  React.useLayoutEffect(() => onDrawn?.(search), [search, onDrawn]);
  return <div data-testid="address">{search}</div>;
}

/** Draws before the page does, and hears each address React starts to draw. */
function Drawing({ onStart }: { onStart?: (search: string) => void }) {
  onStart?.(useLocation().search);
  return null;
}

interface Watch {
  onStart?: (search: string) => void;
  onDrawn?: (search: string) => void;
}

async function openHorse(link: string, { onStart, onDrawn }: Watch = {}) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <MockAuthProvider>
        <MemoryRouter initialEntries={[link]}>
          <Drawing onStart={onStart} />
          <Routes>
            <Route path="/horses/:id" element={<HorseDetailPage />} />
          </Routes>
          <Address onDrawn={onDrawn} />
        </MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
  await screen.findByRole('tablist', { name: 'Horse details tabs' });
}

const tab = (name: RegExp) => screen.getByRole('tab', { name });

/**
 * Press there; press back while React is still part way through drawing there;
 * press there again as soon as it is on screen, with back still to be drawn.
 * To stop React part way, the clock jumps once as it starts the drawing.
 */
async function pressThereBackThere(there: RegExp, back: RegExp, search: string) {
  const now = performance.now.bind(performance);
  let jump = 0;
  let armed = false;
  const presses: string[] = [];
  /** Presses a tab, noting which of the two was on screen at that moment. */
  const press = (name: RegExp) => {
    presses.push(tab(there).getAttribute('aria-selected') === 'true' ? 'there' : 'back');
    tab(name).click();
  };

  await openHorse('/horses/1', {
    onStart: (drawing) => {
      if (!armed || drawing !== search || jump > 0) return;
      jump = 1000;
      // Queued ahead of React's next slice of work.
      setImmediate(() => press(back));
    },
    onDrawn: (drawn) => {
      if (!armed || drawn !== search) return;
      armed = false;
      press(there);
    },
  });

  const environment = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
  const actEnvironment = environment.IS_REACT_ACT_ENVIRONMENT;
  environment.IS_REACT_ACT_ENVIRONMENT = false;
  const clock = vi.spyOn(performance, 'now').mockImplementation(() => now() + jump);
  try {
    armed = true;
    press(there);
    await new Promise((resolve) => setTimeout(resolve, 300));
    // The three presses happened as meant: the second before there was drawn.
    expect(presses).toEqual(['back', 'back', 'there']);
  } finally {
    clock.mockRestore();
    environment.IS_REACT_ACT_ENVIRONMENT = actEnvironment;
  }
}

function pressTwiceBeforeARedraw(first: RegExp, back: RegExp) {
  act(() => {
    fireEvent.click(tab(first));
    // Still the old tab on screen: this is the moment the fault needs.
    expect(tab(back)).toHaveAttribute('aria-selected', 'true');
    fireEvent.click(tab(back));
  });
}

describe('HorseDetailPage: a quick press back to the tab just left', () => {
  it('stays on Overview', async () => {
    await openHorse('/horses/1');

    pressTwiceBeforeARedraw(/disciplines/i, /overview/i);

    expect(tab(/overview/i)).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('address')).toHaveTextContent(/^$/);
  });

  it('stays on Disciplines after Disciplines, Overview, Disciplines', async () => {
    await pressThereBackThere(/disciplines/i, /overview/i, '?tab=disciplines');

    expect(tab(/disciplines/i)).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('address')).toHaveTextContent('?tab=disciplines');
  });

  it('stays on a tab named in the link', async () => {
    await openHorse('/horses/1?tab=disciplines');

    pressTwiceBeforeARedraw(/overview/i, /disciplines/i);

    expect(tab(/disciplines/i)).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('address')).toHaveTextContent('?tab=disciplines');
  });
});
