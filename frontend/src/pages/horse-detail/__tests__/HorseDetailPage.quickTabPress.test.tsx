/**
 * The horse page keeps its open tab in the address (useHorseTab). A second press
 * made before the first is drawn must still count (Equoria-tce2d). Both presses
 * sit in one act() so that nothing is redrawn between them.
 */
import { describe, it, expect } from 'vitest';
import { act, render, screen, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import HorseDetailPage from '../../HorseDetailPage';
import { MockAuthProvider } from '../../../test/utils';

function Address() {
  return <div data-testid="address">{useLocation().search}</div>;
}

async function openHorse(link: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <MockAuthProvider>
        <MemoryRouter initialEntries={[link]}>
          <Routes>
            <Route path="/horses/:id" element={<HorseDetailPage />} />
          </Routes>
          <Address />
        </MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
  await screen.findByRole('tablist', { name: 'Horse details tabs' });
}

const tab = (name: RegExp) => screen.getByRole('tab', { name });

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

  it('stays on a tab named in the link', async () => {
    await openHorse('/horses/1?tab=disciplines');

    pressTwiceBeforeARedraw(/overview/i, /disciplines/i);

    expect(tab(/disciplines/i)).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('address')).toHaveTextContent('?tab=disciplines');
  });
});
