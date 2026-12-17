/**
 * useHorseTab — the horse page's open tab lives in the page link
 * (Equoria-j37s6, owner ruling Q-DESK-843 A).
 */
import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router';
import { describe, it, expect } from 'vitest';
import { useHorseTab } from '../useHorseTab';

function Probe() {
  const [tab, setTab] = useHorseTab();
  const location = useLocation();
  return (
    <div>
      <span data-testid="tab">{tab}</span>
      <span data-testid="url">{location.pathname + location.search}</span>
      <button onClick={() => setTab('genetics')}>genetics</button>
      <button onClick={() => setTab('overview')}>overview</button>
    </div>
  );
}

const renderAt = (entry: string) =>
  render(
    <MemoryRouter initialEntries={[entry]}>
      <Probe />
    </MemoryRouter>
  );

describe('useHorseTab', () => {
  it('opens the tab named in the link (refresh / shared link)', () => {
    renderAt('/horses/5?tab=pedigree');
    expect(screen.getByTestId('tab')).toHaveTextContent('pedigree');
  });

  it('falls back to overview for a missing or unknown tab', () => {
    renderAt('/horses/5?tab=nonsense');
    expect(screen.getByTestId('tab')).toHaveTextContent('overview');
  });

  it('choosing a tab writes it to the link; overview leaves it out', async () => {
    const user = userEvent.setup();
    renderAt('/horses/5');
    await user.click(screen.getByText('genetics'));
    expect(screen.getByTestId('url')).toHaveTextContent('/horses/5?tab=genetics');
    expect(screen.getByTestId('tab')).toHaveTextContent('genetics');
    await user.click(screen.getByText('overview'));
    expect(screen.getByTestId('url')).toHaveTextContent(/^\/horses\/5$/);
  });
});
