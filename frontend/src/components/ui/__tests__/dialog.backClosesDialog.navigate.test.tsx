/**
 * Dialog — a pop-up that navigates away on confirm must not leave a dead Back
 * press (Equoria-j37s6 fix round 1). Real BrowserRouter, real jsdom history.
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

function Confirming({ outer = false }: { outer?: boolean }) {
  const navigate = useNavigate();
  const [open, setOpen] = React.useState(false);
  const [inner, setInner] = React.useState(false);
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
                navigate('/news');
                setOpen(false);
              }}
            >
              go on
            </button>
            {outer && <button onClick={() => setInner(true)}>open inner</button>}
            {outer && (
              <Dialog open={inner} onOpenChange={setInner}>
                <DialogPortal>
                  <DialogContent>
                    <DialogTitle>Inner</DialogTitle>
                    <DialogDescription>Inner body</DialogDescription>
                    <button onClick={() => setOpen(false)}>close outer first</button>
                  </DialogContent>
                </DialogPortal>
              </Dialog>
            )}
          </DialogContent>
        </DialogPortal>
      </Dialog>
    </>
  );
}

const goBack = async () => {
  await act(async () => {
    window.history.back();
    await new Promise((r) => setTimeout(r, 60));
  });
};
const where = () => window.location.pathname;

describe('Dialog that navigates on confirm', () => {
  it('one Back from the new page returns to the page, the next Back leaves it', async () => {
    window.history.pushState(null, '', '/prev-a');
    window.history.pushState(null, '', '/hub-a');
    const user = userEvent.setup();
    render(
      <BrowserRouter>
        <Where />
        <Confirming />
      </BrowserRouter>
    );
    await user.click(screen.getByText('open it'));
    await screen.findByRole('dialog');
    await user.click(screen.getByText('go on'));
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/news'));

    await goBack();
    expect(where()).toBe('/hub-a');
    await goBack();
    expect(where()).toBe('/prev-a');
  });

  it('a lingering outer dialog entry (outer closed before inner) is not a dead Back press', async () => {
    window.history.pushState(null, '', '/prev-b');
    window.history.pushState(null, '', '/hub-b');
    const user = userEvent.setup();
    render(
      <BrowserRouter>
        <Where />
        <Confirming outer />
      </BrowserRouter>
    );
    await user.click(screen.getByText('open it'));
    await screen.findByRole('dialog');
    await user.click(screen.getByText('open inner'));
    await waitFor(() => expect(screen.getAllByRole('dialog').length).toBeGreaterThan(0));
    await new Promise((r) => setTimeout(r, 30));
    await user.click(screen.getByText('close outer first'));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await new Promise((r) => setTimeout(r, 100));

    await goBack();
    await waitFor(() => expect(where()).toBe('/prev-b'));
  });
});
