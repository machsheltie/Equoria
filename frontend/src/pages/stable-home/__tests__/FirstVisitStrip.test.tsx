/** The strip under the yard on a player's first visits (Equoria-7ho8q.5). */
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { FirstVisitStrip } from '../FirstVisitStrip';
import { renderYard, serveYard } from './yardTestKit';

const links = () =>
  screen.getAllByRole('link').map((link) => [link.textContent, link.getAttribute('href')]);

describe('FirstVisitStrip', () => {
  it('welcomes a new player with one way into the world, and nothing to put away', () => {
    render(<FirstVisitStrip visit="welcome" />, { wrapper: MemoryRouter });
    expect(screen.getByRole('heading', { name: 'Your Adventure Begins' })).toBeInTheDocument();
    expect(screen.getByText(/^Welcome to Equoria, rider\./)).toBeInTheDocument();
    expect(links()).toEqual([['Explore the World', '/world']]);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('offers three things to start with, and is done after any of them or Dismiss', async () => {
    const user = userEvent.setup();
    const onDone = vi.fn();
    render(<FirstVisitStrip visit="firstDay" onDone={onDone} />, { wrapper: MemoryRouter });
    expect(screen.getByRole('heading', { name: 'Getting Started' })).toBeInTheDocument();
    expect(links()).toEqual([
      ['Train Your Horse', '/training'],
      ['Enter a Competition', '/competitions'],
      ['Hire a Groom', '/grooms'],
    ]);
    for (const link of screen.getAllByRole('link')) await user.click(link);
    expect(onDone).toHaveBeenCalledTimes(3);
    await user.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(onDone).toHaveBeenCalledTimes(4);
  });

  it('stands last in the yard, and only when there is a visit to mark', async () => {
    serveYard();
    const { unmount } = renderYard({ visit: 'firstDay' });
    await screen.findByRole('link', { name: /^Nightfall/ });
    expect(screen.getAllByRole('heading').at(-1)).toHaveTextContent('Getting Started');
    unmount();
    renderYard();
    expect(screen.queryByText('Getting Started')).not.toBeInTheDocument();
  });
});
