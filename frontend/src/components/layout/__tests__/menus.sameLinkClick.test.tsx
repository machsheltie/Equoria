/**
 * NavPanel and RealmSubmenu — clicking the link to the page you are already on
 * closes the menu and leaves history as it was before the menu opened, so Back
 * does not hit a dead press (Equoria-j37s6, owner ruling Q-DESK-843 A).
 */
import React from 'react';
import { render, screen, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, afterEach } from 'vitest';
import { BrowserRouter } from 'react-router';
import { NavPanel } from '../NavPanel';
import { RealmSubmenu } from '../RealmSubmenu';

const goBack = async () => {
  await act(async () => {
    window.history.back();
    await new Promise((r) => setTimeout(r, 30));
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
])('%s — same-page link click', (_name, Harness) => {
  it('closes the menu and the next Back goes to the previous page', async () => {
    // First learn a real menu link, then stand on it.
    window.history.replaceState(null, '', '/start');
    const probe = userEvent.setup();
    const first = render(<Harness />);
    await probe.click(screen.getByText('open it'));
    const href = (await screen.findByRole('dialog'))
      .querySelector('a[href]')!
      .getAttribute('href')!;
    first.unmount();
    window.history.replaceState(null, '', '/prev');
    window.history.pushState(null, '', href);

    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByText('open it'));
    const dialog = await screen.findByRole('dialog');
    await waitFor(() =>
      expect(
        (window.history.state as Record<string, unknown> | null)?.equoriaDialogEntry
      ).toBeTruthy()
    );

    await user.click(dialog.querySelector(`a[href="${href}"]`) as HTMLElement);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(window.location.pathname).toBe(href.split('?')[0]));

    await goBack(); // one Back, no dead press
    expect(window.location.pathname).toBe('/prev');
  });
});
