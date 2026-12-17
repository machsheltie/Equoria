/**
 * Dialog — Back after a page refresh (Equoria-j37s6 fix round 2, Q-DESK-843 A).
 * history.state survives a refresh, so a dialog entry left by an earlier page
 * load must never be mistaken for one owned by a dialog of this load. Real
 * jsdom history, real Dialog. (First test relies on being the first dialog of
 * this file's module instance.)
 */
import React from 'react';
import { render, screen, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect } from 'vitest';
import { Dialog, DialogPortal, DialogContent, DialogTitle, DialogDescription } from '../dialog';

function Harness({ startOpen = false }: { startOpen?: boolean }) {
  const [open, setOpen] = React.useState(startOpen);
  return (
    <>
      <button onClick={() => setOpen(true)}>open it</button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogPortal>
          <DialogContent>
            <DialogTitle>Pop-up</DialogTitle>
            <DialogDescription>Body</DialogDescription>
          </DialogContent>
        </DialogPortal>
      </Dialog>
    </>
  );
}

const marker = () => (window.history.state as Record<string, unknown> | null)?.equoriaDialogEntry;

const goBack = async () => {
  await act(async () => {
    window.history.back();
    await new Promise((r) => setTimeout(r, 30));
  });
};

// A page entry, then the dialog entry an earlier load left on top of it.
function seedLeftover(path: string, leftover: unknown) {
  window.history.pushState(null, '', '/leftover-prev');
  window.history.pushState(null, '', path); // the page itself
  window.history.pushState({ equoriaDialogEntry: leftover }, '', path); // its dialog entry
}

describe('Dialog — leftover history marker from an earlier page load', () => {
  it('a leftover {equoriaDialogEntry: 1} marker does not swallow Back', async () => {
    seedLeftover('/refresh/a', 1);
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByText('open it'));
    await screen.findByRole('dialog');
    await waitFor(() => expect(marker()).toBeTruthy());

    await goBack();

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(window.location.pathname).toBe('/refresh/a');
  });

  it('a leftover marker with a different id closes the dialog without leaving the page', async () => {
    seedLeftover('/refresh/b', 7);
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByText('open it'));
    await screen.findByRole('dialog');
    await waitFor(() => expect(marker()).toBeTruthy());

    await goBack();

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(window.location.pathname).toBe('/refresh/b');
  });

  it('a leftover marker from another load with the same id does not swallow Back', async () => {
    seedLeftover('/refresh/c', { load: 'an-earlier-load', id: 1 });
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByText('open it'));
    await screen.findByRole('dialog');
    await goBack();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(window.location.pathname).toBe('/refresh/c');
  });

  it('a dialog open on load reuses the leftover entry instead of growing history', async () => {
    seedLeftover('/refresh/d', { load: 'an-earlier-load', id: 3 });
    const before = window.history.length;
    render(<Harness startOpen />);
    await screen.findByRole('dialog');
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(window.history.length).toBe(before);

    await goBack();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(window.location.pathname).toBe('/refresh/d');
  });
});
