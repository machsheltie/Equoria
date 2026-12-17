/**
 * Dialog — Back closes an open pop-up before leaving the page
 * (Equoria-j37s6, owner ruling Q-DESK-843 A). Real jsdom history, real Dialog.
 */
import React from 'react';
import { render, screen, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect } from 'vitest';
import {
  Dialog,
  DialogPortal,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogClose,
} from '../dialog';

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
            <DialogClose>close it</DialogClose>
          </DialogContent>
        </DialogPortal>
      </Dialog>
    </>
  );
}

const entryMarked = () =>
  Boolean((window.history.state as Record<string, unknown> | null)?.equoriaDialogEntry);

const goBack = async () => {
  await act(async () => {
    window.history.back();
    await new Promise((r) => setTimeout(r, 30));
  });
};

describe('Dialog — Back closes the pop-up first', () => {
  it('Back closes the open dialog and the page URL stays the same', async () => {
    window.history.replaceState(null, '', '/horses/5?tab=genetics');
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByText('open it'));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    await waitFor(() => expect(entryMarked()).toBe(true));

    await goBack();

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(window.location.pathname + window.location.search).toBe('/horses/5?tab=genetics');
    expect(entryMarked()).toBe(false);
  });

  it('closing with its own button removes the extra history entry again', async () => {
    window.history.replaceState(null, '', '/horses/6');
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByText('open it'));
    await screen.findByRole('dialog');
    await waitFor(() => expect(entryMarked()).toBe(true));

    await user.click(screen.getByText('close it'));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(entryMarked()).toBe(false));
    expect(window.location.pathname).toBe('/horses/6');
  });

  it('a dialog opened a second time still closes on Back', async () => {
    window.history.replaceState(null, '', '/horses/7');
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByText('open it'));
    await screen.findByRole('dialog');
    await waitFor(() => expect(entryMarked()).toBe(true));
    await user.click(screen.getByText('close it'));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(entryMarked()).toBe(false));

    await user.click(screen.getByText('open it'));
    await screen.findByRole('dialog');
    await waitFor(() => expect(entryMarked()).toBe(true));
    await goBack();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});
