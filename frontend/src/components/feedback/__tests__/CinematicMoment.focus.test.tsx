/**
 * CinematicMoment — holds keyboard focus like a real dialog (Equoria-2no8y).
 * Focus moves in on open, Tab stays inside, Escape closes and focus returns to
 * the element that had it before. Real jsdom focus, no mocks.
 */
import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, afterEach } from 'vitest';
import CinematicMoment from '../CinematicMoment';

function Harness() {
  const [shown, setShown] = React.useState(false);
  return (
    <>
      <button onClick={() => setShown(true)}>show it</button>
      <button>another control</button>
      {shown && (
        <CinematicMoment
          variant="cup-win"
          title="Victory!"
          subtitle="Spring Cup"
          onDismiss={() => setShown(false)}
        />
      )}
    </>
  );
}

afterEach(() => window.history.replaceState(null, '', '/'));

describe('CinematicMoment — focus like a dialog', () => {
  it('is a modal dialog with an accessible name', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByText('show it'));
    const dialog = await screen.findByRole('dialog', { name: 'Competition victory notification' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
  });

  it('moves focus inside on open', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByText('show it'));
    const dialog = await screen.findByRole('dialog');
    await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));
  });

  it('keeps Tab and Shift+Tab inside', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByText('show it'));
    const dialog = await screen.findByRole('dialog');
    await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));
    await user.tab();
    expect(dialog.contains(document.activeElement)).toBe(true);
    await user.tab({ shift: true });
    expect(dialog.contains(document.activeElement)).toBe(true);
  });

  it('Escape closes it and returns focus to where it was', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const opener = screen.getByText('show it');
    await user.click(opener);
    await screen.findByRole('dialog');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(opener).toHaveFocus();
  });
});
