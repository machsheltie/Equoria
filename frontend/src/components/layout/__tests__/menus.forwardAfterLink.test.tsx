/**
 * NavPanel and RealmSubmenu — following a menu link to another page replaces
 * the menu's marked history entry, so Back then Forward reaches the new page and
 * history grows by one entry, as on a normal site. A modified click (open in a
 * new tab) is never prevented (Equoria-j37s6 fix round 5). Real BrowserRouter.
 */
import React from 'react';
import { render, screen, waitFor, act, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, afterEach } from 'vitest';
import { BrowserRouter } from 'react-router';
import { NavPanel } from '../NavPanel';
import { RealmSubmenu } from '../RealmSubmenu';

const travel = async (go: () => void) => {
  await act(async () => {
    go();
    await new Promise((r) => setTimeout(r, 60));
  });
};

function PanelHarness() {
  const [open, setOpen] = React.useState(false);
  return (
    <BrowserRouter>
      <button onClick={() => setOpen(true)}>open it</button>
      <NavPanel isOpen={open} onClose={() => setOpen(false)} />
    </BrowserRouter>
  );
}

function SubmenuHarness() {
  const [realm, setRealm] = React.useState<'world' | null>(null);
  return (
    <BrowserRouter>
      <button onClick={() => setRealm('world')}>open it</button>
      <RealmSubmenu realm={realm} onClose={() => setRealm(null)} />
    </BrowserRouter>
  );
}

afterEach(() => window.history.replaceState(null, '', '/'));

describe.each([
  ['NavPanel', PanelHarness],
  ['RealmSubmenu', SubmenuHarness],
])('%s — menu link to another page', (_name, Harness) => {
  it('Back returns to the page, Forward reaches the new page, history grows by one', async () => {
    window.history.replaceState(null, '', '/prev-m');
    window.history.pushState(null, '', '/hub-m');
    const lengthBefore = window.history.length;

    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByText('open it'));
    const dialog = await screen.findByRole('dialog');
    await waitFor(() =>
      expect(
        (window.history.state as Record<string, unknown> | null)?.equoriaDialogEntry
      ).toBeTruthy()
    );
    const link = dialog.querySelector('a[href]') as HTMLAnchorElement;
    const target = new URL(link.href).pathname;
    expect(target).not.toBe('/hub-m');

    await user.click(link);
    await waitFor(() => expect(window.location.pathname).toBe(target));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await new Promise((r) => setTimeout(r, 60));
    expect(window.history.length).toBe(lengthBefore + 1);

    await travel(() => window.history.back());
    expect(window.location.pathname).toBe('/hub-m');
    await travel(() => window.history.forward());
    expect(window.location.pathname).toBe(target);
  });

  it('a Ctrl-click on a menu link to the current page is not prevented', async () => {
    window.history.replaceState(null, '', '/prev-c');
    const probe = userEvent.setup();
    const first = render(<Harness />);
    await probe.click(screen.getByText('open it'));
    const href = (await screen.findByRole('dialog'))
      .querySelector('a[href]')!
      .getAttribute('href')!;
    first.unmount();
    window.history.pushState(null, '', href);

    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByText('open it'));
    const dialog = await screen.findByRole('dialog');
    const link = dialog.querySelector(`a[href="${href}"]`) as HTMLElement;

    let prevented: boolean | undefined;
    const spy = (e: Event) => {
      prevented = e.defaultPrevented;
      e.preventDefault(); // stop jsdom itself from trying to navigate
    };
    document.addEventListener('click', spy);
    fireEvent.click(link, { ctrlKey: true });
    document.removeEventListener('click', spy);
    expect(prevented).toBe(false);
  });
});
