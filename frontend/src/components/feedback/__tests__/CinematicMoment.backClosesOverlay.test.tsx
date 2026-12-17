/**
 * CinematicMoment — Back dismisses the moment and the page stays put
 * (Equoria-j37s6, owner ruling Q-DESK-843 A). Real jsdom history.
 */
import React from 'react';
import { render, screen, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, afterEach } from 'vitest';
import CinematicMoment from '../CinematicMoment';

function Harness() {
  const [shown, setShown] = React.useState(false);
  return (
    <>
      <button onClick={() => setShown(true)}>show it</button>
      {shown && (
        <CinematicMoment variant="cup-win" title="Victory!" onDismiss={() => setShown(false)} />
      )}
    </>
  );
}

const entryMarked = () =>
  Boolean((window.history.state as Record<string, unknown> | null)?.equoriaDialogEntry);

afterEach(() => window.history.replaceState(null, '', '/'));

describe('CinematicMoment — Back dismisses it first', () => {
  it('Back dismisses the moment and the page URL stays the same', async () => {
    window.history.replaceState(null, '', '/horses/5?tab=genetics');
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByText('show it'));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    await waitFor(() => expect(entryMarked()).toBe(true));

    await act(async () => {
      window.history.back();
      await new Promise((r) => setTimeout(r, 30));
    });

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(window.location.pathname + window.location.search).toBe('/horses/5?tab=genetics');
  });
});
