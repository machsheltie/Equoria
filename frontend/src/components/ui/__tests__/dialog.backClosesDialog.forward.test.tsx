/**
 * Dialog that navigates on confirm — the destination replaces the dialog's
 * marked history entry: Back lands on the page, Forward on the new page, and
 * history grows by exactly one entry (Equoria-j37s6 fix round 5).
 */
import React from 'react';
import { render, screen, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect } from 'vitest';
import { BrowserRouter, useNavigate, useLocation } from 'react-router';
import { Dialog, DialogPortal, DialogContent, DialogTitle, DialogDescription } from '../dialog';

function Where() {
  return <p data-testid="where">{useLocation().pathname}</p>;
}

function Confirming() {
  const navigate = useNavigate();
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)}>open it</button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogPortal>
          <DialogContent>
            <DialogTitle>Pop-up</DialogTitle>
            <DialogDescription>Body</DialogDescription>
            <button
              onClick={() => {
                navigate('/news-f');
                setOpen(false);
              }}
            >
              go on
            </button>
          </DialogContent>
        </DialogPortal>
      </Dialog>
    </>
  );
}

const travel = async (go: () => void) => {
  await act(async () => {
    go();
    await new Promise((r) => setTimeout(r, 60));
  });
};

describe('Dialog that navigates on confirm — Forward', () => {
  it('Back returns to the page, Forward reaches the new page, history grows by one', async () => {
    window.history.pushState(null, '', '/prev-f');
    window.history.pushState(null, '', '/hub-f');
    const lengthBefore = window.history.length;
    const user = userEvent.setup();
    render(
      <BrowserRouter>
        <Where />
        <Confirming />
      </BrowserRouter>
    );
    await user.click(screen.getByText('open it'));
    await screen.findByRole('dialog');
    await waitFor(() =>
      expect(
        (window.history.state as Record<string, unknown> | null)?.equoriaDialogEntry
      ).toBeTruthy()
    );
    await user.click(screen.getByText('go on'));
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/news-f'));
    await new Promise((r) => setTimeout(r, 60));
    expect(window.history.length).toBe(lengthBefore + 1);

    await travel(() => window.history.back());
    expect(window.location.pathname).toBe('/hub-f');
    await travel(() => window.history.forward());
    expect(window.location.pathname).toBe('/news-f');
  });
});
