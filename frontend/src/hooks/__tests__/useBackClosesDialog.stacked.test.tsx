/**
 * Back/Forward with two pop-ups open, and with a close and a navigation in
 * separate ticks (Equoria-h66pl, review round 6 of Equoria-j37s6). Real
 * BrowserRouter over jsdom's real history.
 */
import React from 'react';
import { render, screen, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, afterEach } from 'vitest';
import { BrowserRouter, Link, useNavigate, useLocation } from 'react-router';
import { useBackClosesDialog, closeMenuOnLinkClick } from '../useBackClosesDialog';

const settleMs = 80;
const settle = () => act(async () => void (await new Promise((r) => setTimeout(r, settleMs))));
const travel = async (go: () => void) => {
  await act(async () => {
    go();
    await new Promise((r) => setTimeout(r, settleMs));
  });
};
const hasMarker = () =>
  Boolean((window.history.state as Record<string, unknown> | null)?.equoriaDialogEntry);

function Where() {
  const loc = useLocation();
  return <p data-testid="where">{loc.pathname + loc.hash}</p>;
}

function Popup({
  open,
  label,
  children,
}: {
  open: boolean;
  label: string;
  children?: React.ReactNode;
}) {
  useBackClosesDialog(open, () => undefined);
  return open ? (
    <div role="dialog" aria-label={label}>
      {children}
    </div>
  ) : null;
}

function TwoPopups() {
  const navigate = useNavigate();
  const [lower, setLower] = React.useState(false);
  const [upper, setUpper] = React.useState(false);
  return (
    <>
      <button onClick={() => setLower(true)}>open lower</button>
      <button onClick={() => setUpper(true)}>open upper</button>
      <Popup open={lower} label="lower" />
      <Popup open={upper} label="upper">
        <button
          onClick={() => {
            navigate('/b-go');
            setUpper(false);
            setLower(false);
          }}
        >
          follow link
        </button>
      </Popup>
    </>
  );
}

function SplitTicks() {
  const navigate = useNavigate();
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)}>open it</button>
      <button
        onClick={() => {
          setOpen(false);
          window.setTimeout(() => navigate('/split-go'), 0);
        }}
      >
        close then go
      </button>
      <Popup open={open} label="menu" />
    </>
  );
}

function HashMenu() {
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)}>open it</button>
      <Popup open={open} label="menu">
        <Link to="/hub-h#section" onClick={closeMenuOnLinkClick(() => setOpen(false))}>
          same page, other hash
        </Link>
      </Popup>
    </>
  );
}

function SelfNavigatingSpotlightAndMenu() {
  const navigate = useNavigate();
  const [spot, setSpot] = React.useState(false);
  const [menu, setMenu] = React.useState(false);
  return (
    <>
      <button onClick={() => setSpot(true)}>open spotlight</button>
      <button onClick={() => setMenu(true)}>open menu</button>
      <Popup open={spot} label="spotlight">
        <button onClick={() => navigate('/b-step')}>next step</button>
      </Popup>
      <Popup open={menu} label="menu">
        <button
          onClick={() => {
            navigate('/c-go');
            setMenu(false);
          }}
        >
          menu link
        </button>
      </Popup>
    </>
  );
}

function LowerClosesFirst() {
  const navigate = useNavigate();
  const [lower, setLower] = React.useState(false);
  const [upper, setUpper] = React.useState(false);
  return (
    <>
      <button onClick={() => setLower(true)}>open lower</button>
      <button onClick={() => setUpper(true)}>open upper</button>
      <button onClick={() => setLower(false)}>close lower</button>
      <Popup open={lower} label="lower" />
      <Popup open={upper} label="upper">
        <button
          onClick={() => {
            navigate('/d-go');
            setUpper(false);
          }}
        >
          upper link
        </button>
      </Popup>
    </>
  );
}

afterEach(() => window.history.replaceState(null, '', '/'));

describe('useBackClosesDialog — stacked pop-ups and split ticks', () => {
  it('two pop-ups open, link from the top one: Back then Forward reach the page and the new page; history grows by one', async () => {
    window.history.pushState(null, '', '/prev-n');
    window.history.pushState(null, '', '/hub-n');
    const lengthBefore = window.history.length;
    const user = userEvent.setup();
    render(
      <BrowserRouter>
        <Where />
        <TwoPopups />
      </BrowserRouter>
    );
    await user.click(screen.getByText('open lower'));
    await screen.findByRole('dialog', { name: 'lower' });
    await waitFor(() => expect(hasMarker()).toBe(true));
    await user.click(screen.getByText('open upper'));
    await screen.findByRole('dialog', { name: 'upper' });
    await settle();
    await user.click(screen.getByText('follow link'));
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/b-go'));
    await settle();
    expect(window.location.pathname).toBe('/b-go');
    expect(hasMarker()).toBe(false);
    expect(window.history.length).toBe(lengthBefore + 1);

    await travel(() => window.history.back());
    expect(window.location.pathname).toBe('/hub-n');
    expect(screen.getByTestId('where')).toHaveTextContent('/hub-n');
    await travel(() => window.history.forward());
    expect(window.location.pathname).toBe('/b-go');
    expect(screen.getByTestId('where')).toHaveTextContent('/b-go');
    await travel(() => window.history.back());
    await travel(() => window.history.back());
    expect(window.location.pathname).toBe('/prev-n');
  });

  it('close, then navigate in a later tick: no dead Back or Forward press', async () => {
    window.history.pushState(null, '', '/prev-s');
    window.history.pushState(null, '', '/hub-s');
    const lengthBefore = window.history.length;
    const user = userEvent.setup();
    render(
      <BrowserRouter>
        <Where />
        <SplitTicks />
      </BrowserRouter>
    );
    await user.click(screen.getByText('open it'));
    await screen.findByRole('dialog');
    await waitFor(() => expect(hasMarker()).toBe(true));
    await user.click(screen.getByText('close then go'));
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/split-go'));
    await settle();
    expect(window.location.pathname).toBe('/split-go');
    expect(screen.getByTestId('where')).toHaveTextContent('/split-go');
    expect(window.history.length).toBe(lengthBefore + 1);

    await travel(() => window.history.back());
    expect(window.location.pathname).toBe('/hub-s');
    await travel(() => window.history.forward());
    expect(window.location.pathname).toBe('/split-go');
    await travel(() => window.history.back());
    await travel(() => window.history.back());
    expect(window.location.pathname).toBe('/prev-s');
  });

  it('a menu link to the same page with only another hash is followed, not prevented', async () => {
    window.history.pushState(null, '', '/hub-h');
    const user = userEvent.setup();
    render(
      <BrowserRouter>
        <Where />
        <HashMenu />
      </BrowserRouter>
    );
    await user.click(screen.getByText('open it'));
    await screen.findByRole('dialog');
    await waitFor(() => expect(hasMarker()).toBe(true));
    await user.click(screen.getByText('same page, other hash'));
    await settle();
    expect(window.location.hash).toBe('#section');
    expect(screen.getByTestId('where')).toHaveTextContent('/hub-h#section');
  });

  it('a pop-up that navigates itself and stays open does not make a later menu link step back too far', async () => {
    window.history.pushState(null, '', '/prev-t');
    window.history.pushState(null, '', '/hub-t');
    const lengthBefore = window.history.length;
    const user = userEvent.setup();
    render(
      <BrowserRouter>
        <Where />
        <SelfNavigatingSpotlightAndMenu />
      </BrowserRouter>
    );
    await user.click(screen.getByText('open spotlight'));
    await screen.findByRole('dialog', { name: 'spotlight' });
    await waitFor(() => expect(hasMarker()).toBe(true));
    await user.click(screen.getByText('next step'));
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/b-step'));
    await user.click(screen.getByText('open menu'));
    await screen.findByRole('dialog', { name: 'menu' });
    await settle();
    await user.click(screen.getByText('menu link'));
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/c-go'));
    await settle();
    expect(hasMarker()).toBe(false);
    expect(window.history.length).toBe(lengthBefore + 2);

    await travel(() => window.history.back());
    expect(window.location.pathname).toBe('/b-step');
    await travel(() => window.history.back());
    expect(window.location.pathname).toBe('/hub-t');
  });

  it('the lower pop-up closed first while the upper stays open: a link from the upper leaves no marker behind', async () => {
    window.history.pushState(null, '', '/prev-l');
    window.history.pushState(null, '', '/hub-l');
    const lengthBefore = window.history.length;
    const user = userEvent.setup();
    render(
      <BrowserRouter>
        <Where />
        <LowerClosesFirst />
      </BrowserRouter>
    );
    await user.click(screen.getByText('open lower'));
    await screen.findByRole('dialog', { name: 'lower' });
    await waitFor(() => expect(hasMarker()).toBe(true));
    await user.click(screen.getByText('open upper'));
    await screen.findByRole('dialog', { name: 'upper' });
    await settle();
    await user.click(screen.getByText('close lower'));
    await settle();
    await user.click(screen.getByText('upper link'));
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/d-go'));
    await settle();
    expect(hasMarker()).toBe(false);
    expect(window.history.length).toBe(lengthBefore + 1);

    await travel(() => window.history.back());
    expect(window.location.pathname).toBe('/hub-l');
    await travel(() => window.history.forward());
    expect(window.location.pathname).toBe('/d-go');
    await travel(() => window.history.back());
    await travel(() => window.history.back());
    expect(window.location.pathname).toBe('/prev-l');
  });
});
