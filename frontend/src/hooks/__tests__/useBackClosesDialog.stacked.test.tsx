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
  onClose,
  children,
}: {
  open: boolean;
  label: string;
  onClose?: () => void;
  children?: React.ReactNode;
}) {
  useBackClosesDialog(open, onClose ?? (() => undefined));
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

// A pop-up that stays open while the page replaces its own URL (the
// non-modal spotlight across a search-params replace), then a second pop-up's
// link (review-2 of Equoria-h66pl).
function StaysOpenAcrossReplace() {
  const navigate = useNavigate();
  const [first, setFirst] = React.useState(false);
  const [second, setSecond] = React.useState(false);
  return (
    <>
      <button onClick={() => setFirst(true)}>open first</button>
      <button onClick={() => setSecond(true)}>open second</button>
      <Popup open={first} label="first">
        <button onClick={() => navigate('/s-rep', { replace: true })}>replace step</button>
      </Popup>
      <Popup open={second} label="second">
        <button
          onClick={() => {
            navigate('/z-go');
            setSecond(false);
          }}
        >
          second link
        </button>
      </Popup>
    </>
  );
}

// A pop-up that navigates with replace and closes in the same handler, then a
// second pop-up's link (review-2 of Equoria-h66pl).
function ReplaceAndClose() {
  const navigate = useNavigate();
  const [first, setFirst] = React.useState(false);
  const [second, setSecond] = React.useState(false);
  return (
    <>
      <button onClick={() => setFirst(true)}>open first</button>
      <button onClick={() => setSecond(true)}>open second</button>
      <Popup open={first} label="first">
        <button
          onClick={() => {
            navigate('/x-rep', { replace: true });
            setFirst(false);
          }}
        >
          replace and close
        </button>
      </Popup>
      <Popup open={second} label="second">
        <button
          onClick={() => {
            navigate('/z2-go');
            setSecond(false);
          }}
        >
          second link
        </button>
      </Popup>
    </>
  );
}

// Two pop-ups open; the top one's handler navigates with replace, or navigates
// twice, and closes both.
function TwoPopupsThen({ go }: { go: (navigate: ReturnType<typeof useNavigate>) => void }) {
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
            go(navigate);
            setUpper(false);
            setLower(false);
          }}
        >
          go
        </button>
      </Popup>
    </>
  );
}

// Close, then navigate two ticks later: after the close's history.back() has
// started but before it lands.
function CloseThenGoLater() {
  const navigate = useNavigate();
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)}>open it</button>
      <button
        onClick={() => {
          setOpen(false);
          window.setTimeout(() => window.setTimeout(() => navigate('/late-go'), 0), 0);
        }}
      >
        close then go later
      </button>
      <Popup open={open} label="menu" />
    </>
  );
}

// One handler closes a pop-up and opens another.
function SwapPopups() {
  const [first, setFirst] = React.useState(false);
  const [second, setSecond] = React.useState(false);
  return (
    <>
      <button onClick={() => setFirst(true)}>open first</button>
      <button
        onClick={() => {
          setFirst(false);
          setSecond(true);
        }}
      >
        swap
      </button>
      <Popup open={first} label="first" onClose={() => setFirst(false)} />
      <Popup open={second} label="second" onClose={() => setSecond(false)} />
    </>
  );
}

async function openBothPopups(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByText('open lower'));
  await screen.findByRole('dialog', { name: 'lower' });
  await waitFor(() => expect(hasMarker()).toBe(true));
  await user.click(screen.getByText('open upper'));
  await screen.findByRole('dialog', { name: 'upper' });
  await settle();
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

  // Regression guard, not a red-on-base test: the hook before this bead
  // (2601167d5) already handled this case. It fails on 5c6d79e3f, an
  // intermediate commit of this bead that counted the replaced entry twice.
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

  it('a pop-up that stays open across a replace navigation: a later pop-up link keeps the replaced page in history', async () => {
    window.history.pushState(null, '', '/prev-q');
    window.history.pushState(null, '', '/hub-q');
    const lengthBefore = window.history.length;
    const user = userEvent.setup();
    render(
      <BrowserRouter>
        <Where />
        <StaysOpenAcrossReplace />
      </BrowserRouter>
    );
    await user.click(screen.getByText('open first'));
    await screen.findByRole('dialog', { name: 'first' });
    await waitFor(() => expect(hasMarker()).toBe(true));
    await user.click(screen.getByText('replace step'));
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/s-rep'));
    await settle();
    expect(screen.getByRole('dialog', { name: 'first' })).toBeInTheDocument();
    await user.click(screen.getByText('open second'));
    await screen.findByRole('dialog', { name: 'second' });
    await settle();
    await user.click(screen.getByText('second link'));
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/z-go'));
    await settle();
    expect(hasMarker()).toBe(false);
    // [prev, hub, s-rep (the first pop-up's entry, replaced), z-go]
    expect(window.history.length).toBe(lengthBefore + 2);

    await travel(() => window.history.back());
    expect(window.location.pathname).toBe('/s-rep');
    expect(screen.getByTestId('where')).toHaveTextContent('/s-rep');
    await travel(() => window.history.back());
    expect(window.location.pathname).toBe('/hub-q');
  });

  it('a pop-up that navigates with replace and closes in one handler: a later pop-up link keeps the replaced page in history', async () => {
    window.history.pushState(null, '', '/prev-r');
    window.history.pushState(null, '', '/hub-r');
    const lengthBefore = window.history.length;
    const user = userEvent.setup();
    render(
      <BrowserRouter>
        <Where />
        <ReplaceAndClose />
      </BrowserRouter>
    );
    await user.click(screen.getByText('open first'));
    await screen.findByRole('dialog', { name: 'first' });
    await waitFor(() => expect(hasMarker()).toBe(true));
    await user.click(screen.getByText('replace and close'));
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/x-rep'));
    await settle();
    expect(screen.queryByRole('dialog', { name: 'first' })).toBeNull();
    expect(window.location.pathname).toBe('/x-rep');
    await user.click(screen.getByText('open second'));
    await screen.findByRole('dialog', { name: 'second' });
    await settle();
    await user.click(screen.getByText('second link'));
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/z2-go'));
    await settle();
    expect(hasMarker()).toBe(false);
    // [prev, hub, x-rep (the first pop-up's entry, replaced), z2-go]
    expect(window.history.length).toBe(lengthBefore + 2);

    await travel(() => window.history.back());
    expect(window.location.pathname).toBe('/x-rep');
    expect(screen.getByTestId('where')).toHaveTextContent('/x-rep');
    await travel(() => window.history.back());
    expect(window.location.pathname).toBe('/hub-r');
  });

  it('two pop-ups open, a replace navigation from the top one: no marker left, Back reaches the page and Forward the new page', async () => {
    window.history.pushState(null, '', '/prev-p');
    window.history.pushState(null, '', '/hub-p');
    const lengthBefore = window.history.length;
    const user = userEvent.setup();
    render(
      <BrowserRouter>
        <Where />
        <TwoPopupsThen go={(navigate) => navigate('/rep-go', { replace: true })} />
      </BrowserRouter>
    );
    await openBothPopups(user);
    await user.click(screen.getByText('go'));
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/rep-go'));
    await settle();
    expect(window.location.pathname).toBe('/rep-go');
    expect(hasMarker()).toBe(false);
    // Same end as a replace from one pop-up: [prev, hub, rep-go]
    expect(window.history.length).toBe(lengthBefore + 1);

    await travel(() => window.history.back());
    expect(window.location.pathname).toBe('/hub-p');
    expect(screen.getByTestId('where')).toHaveTextContent('/hub-p');
    await travel(() => window.history.forward());
    expect(window.location.pathname).toBe('/rep-go');
    expect(screen.getByTestId('where')).toHaveTextContent('/rep-go');
    await travel(() => window.history.back());
    await travel(() => window.history.back());
    expect(window.location.pathname).toBe('/prev-p');
  });

  it('two pop-ups open, the top one navigates twice in one handler: both pages are in history in order', async () => {
    window.history.pushState(null, '', '/prev-w');
    window.history.pushState(null, '', '/hub-w');
    const lengthBefore = window.history.length;
    const user = userEvent.setup();
    render(
      <BrowserRouter>
        <Where />
        <TwoPopupsThen
          go={(navigate) => {
            navigate('/first-w');
            navigate('/second-w');
          }}
        />
      </BrowserRouter>
    );
    await openBothPopups(user);
    await user.click(screen.getByText('go'));
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/second-w'));
    await settle();
    expect(window.location.pathname).toBe('/second-w');
    expect(hasMarker()).toBe(false);
    expect(window.history.length).toBe(lengthBefore + 2);

    await travel(() => window.history.back());
    expect(window.location.pathname).toBe('/first-w');
    expect(screen.getByTestId('where')).toHaveTextContent('/first-w');
    await travel(() => window.history.back());
    expect(window.location.pathname).toBe('/hub-w');
  });

  it("close, then navigate while the close's Back is still travelling: the navigation is kept, no dead press", async () => {
    window.history.pushState(null, '', '/prev-v');
    window.history.pushState(null, '', '/hub-v');
    const lengthBefore = window.history.length;
    const user = userEvent.setup();
    render(
      <BrowserRouter>
        <Where />
        <CloseThenGoLater />
      </BrowserRouter>
    );
    await user.click(screen.getByText('open it'));
    await screen.findByRole('dialog');
    await waitFor(() => expect(hasMarker()).toBe(true));
    await user.click(screen.getByText('close then go later'));
    await settle();
    expect(window.location.pathname).toBe('/late-go');
    expect(screen.getByTestId('where')).toHaveTextContent('/late-go');
    expect(hasMarker()).toBe(false);
    expect(window.history.length).toBe(lengthBefore + 1);

    await travel(() => window.history.back());
    expect(window.location.pathname).toBe('/hub-v');
    await travel(() => window.history.forward());
    expect(window.location.pathname).toBe('/late-go');
    await travel(() => window.history.back());
    await travel(() => window.history.back());
    expect(window.location.pathname).toBe('/prev-v');
  });

  it('one handler closes a pop-up and opens another: the new one stays open, owns one entry, and Back closes it', async () => {
    window.history.pushState(null, '', '/prev-x');
    window.history.pushState(null, '', '/hub-x');
    const lengthBefore = window.history.length;
    const user = userEvent.setup();
    render(
      <BrowserRouter>
        <Where />
        <SwapPopups />
      </BrowserRouter>
    );
    await user.click(screen.getByText('open first'));
    await screen.findByRole('dialog', { name: 'first' });
    await waitFor(() => expect(hasMarker()).toBe(true));
    await user.click(screen.getByText('swap'));
    await settle();
    expect(screen.getByRole('dialog', { name: 'second' })).toBeInTheDocument();
    expect(hasMarker()).toBe(true);
    expect(window.location.pathname).toBe('/hub-x');

    await travel(() => window.history.back());
    expect(screen.queryByRole('dialog', { name: 'second' })).toBeNull();
    expect(window.location.pathname).toBe('/hub-x');
    expect(hasMarker()).toBe(false);
    await travel(() => window.history.back());
    expect(window.location.pathname).toBe('/prev-x');
    expect(window.history.length).toBe(lengthBefore + 1);
  });
});

// Equoria-5ran1: edge cases left after Equoria-h66pl (review-3 minors 1-3).

// Upper pop-up closes first; then the lower one's link is followed.
function UpperClosesFirst() {
  const navigate = useNavigate();
  const [lower, setLower] = React.useState(false);
  const [upper, setUpper] = React.useState(false);
  return (
    <>
      <button onClick={() => setLower(true)}>open lower</button>
      <button onClick={() => setUpper(true)}>open upper</button>
      <button onClick={() => setUpper(false)}>close upper</button>
      <Popup open={lower} label="lower">
        <button
          onClick={() => {
            navigate('/e-go');
            setLower(false);
          }}
        >
          lower link
        </button>
      </Popup>
      <Popup open={upper} label="upper" onClose={() => setUpper(false)} />
    </>
  );
}

// Browser Back and a close in one task.
function BackAndClose({ closeFirst }: { closeFirst: boolean }) {
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)}>open it</button>
      <button
        onClick={() => {
          if (closeFirst) {
            setOpen(false);
            window.history.back();
          } else {
            window.history.back();
            setOpen(false);
          }
        }}
      >
        back and close
      </button>
      <Popup open={open} label="menu" onClose={() => setOpen(false)} />
    </>
  );
}

const routerIdx = () => (window.history.state as { idx?: number } | null)?.idx;

describe('useBackClosesDialog — Equoria-5ran1 edge cases', () => {
  it('the top pop-up closes first, then a link from the lower one: history ends [prev, page, new] and Forward does not bounce', async () => {
    window.history.pushState(null, '', '/prev-e');
    window.history.pushState(null, '', '/hub-e');
    const lengthBefore = window.history.length;
    const user = userEvent.setup();
    render(
      <BrowserRouter>
        <Where />
        <UpperClosesFirst />
      </BrowserRouter>
    );
    await user.click(screen.getByText('open lower'));
    await screen.findByRole('dialog', { name: 'lower' });
    await waitFor(() => expect(hasMarker()).toBe(true));
    await user.click(screen.getByText('open upper'));
    await screen.findByRole('dialog', { name: 'upper' });
    await settle();
    await user.click(screen.getByText('close upper'));
    await settle();
    expect(screen.queryByRole('dialog', { name: 'upper' })).toBeNull();
    await user.click(screen.getByText('lower link'));
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/e-go'));
    await settle();
    expect(window.location.pathname).toBe('/e-go');
    expect(hasMarker()).toBe(false);
    expect(window.history.length).toBe(lengthBefore + 1);

    await travel(() => window.history.back());
    expect(window.location.pathname).toBe('/hub-e');
    expect(screen.getByTestId('where')).toHaveTextContent('/hub-e');
    await travel(() => window.history.forward());
    expect(window.location.pathname).toBe('/e-go');
    expect(screen.getByTestId('where')).toHaveTextContent('/e-go');
    expect(hasMarker()).toBe(false);
    await travel(() => window.history.back());
    await travel(() => window.history.back());
    expect(window.location.pathname).toBe('/prev-e');
  });

  for (const closeFirst of [true, false]) {
    it(`Browser Back and a close in the same task step back once (${closeFirst ? 'close' : 'Back'} first)`, async () => {
      window.history.pushState(null, '', '/prev-k');
      window.history.pushState(null, '', '/hub-k');
      const user = userEvent.setup();
      render(
        <BrowserRouter>
          <Where />
          <BackAndClose closeFirst={closeFirst} />
        </BrowserRouter>
      );
      await user.click(screen.getByText('open it'));
      await screen.findByRole('dialog');
      await waitFor(() => expect(hasMarker()).toBe(true));
      await user.click(screen.getByText('back and close'));
      await settle();
      await settle();
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(window.location.pathname).toBe('/hub-k');
      expect(screen.getByTestId('where')).toHaveTextContent('/hub-k');
      expect(hasMarker()).toBe(false);
      await travel(() => window.history.back());
      expect(window.location.pathname).toBe('/prev-k');
    });
  }

  it('writes held while the hook travels get distinct, rising router idx values', async () => {
    window.history.pushState(null, '', '/prev-i');
    window.history.pushState(null, '', '/hub-i');
    const user = userEvent.setup();
    render(
      <BrowserRouter>
        <Where />
        <TwoPopupsThen
          go={(navigate) => {
            navigate('/first-i');
            navigate('/second-i');
            navigate('/third-i');
          }}
        />
      </BrowserRouter>
    );
    await openBothPopups(user);
    await user.click(screen.getByText('go'));
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/third-i'));
    await settle();
    const seen: Array<[string, number | undefined]> = [[window.location.pathname, routerIdx()]];
    for (let i = 0; i < 3; i += 1) {
      await travel(() => window.history.back());
      seen.push([window.location.pathname, routerIdx()]);
    }
    expect(seen.map(([p]) => p)).toEqual(['/third-i', '/second-i', '/first-i', '/hub-i']);
    const idx = seen.map(([, i]) => i as number);
    expect(idx[0]).toBe(idx[3] + 3);
    expect(idx[1]).toBe(idx[3] + 2);
    expect(idx[2]).toBe(idx[3] + 1);
  });
});
