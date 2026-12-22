/**
 * A Stable Rounds number is the number of horses its line opens
 * (Equoria-7ho8q.5): press each line and read the real roster's own note.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import StableView from '../../StableView';
import { newClient, serveYard, Yard } from './yardTestKit';

describe('Stable Rounds and the Horse Roster agree', () => {
  beforeEach(() => localStorage.clear());

  it.each([
    { label: 'Requires Care', count: 2, horses: ['Aster', 'Birch'] },
    { label: 'Can Train', count: 3, horses: ['Aster', 'Birch', 'Cedar'] },
    { label: 'Breedable Mares', count: 4, horses: ['Aster', 'Birch', 'Cedar', 'Dune'] },
  ])('$label, $count', async ({ label, count, horses }) => {
    const user = userEvent.setup();
    serveYard();
    render(
      <QueryClientProvider client={newClient()}>
        <MemoryRouter>
          <Routes>
            <Route path="/" element={<Yard />} />
            <Route path="/stable" element={<StableView />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    await user.click(await screen.findByRole('link', { name: `${label}, ${count}` }));
    await screen.findByText(horses[0]);
    expect(screen.getByTestId('roster-arrival')).toHaveTextContent(`${label}, ${count} of 5`);
    for (const name of horses) expect(screen.getByText(name)).toBeInTheDocument();
    expect(screen.queryByText('Elm')).not.toBeInTheDocument();
  });
});
