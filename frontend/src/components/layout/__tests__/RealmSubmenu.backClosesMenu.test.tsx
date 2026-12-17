/**
 * RealmSubmenu — Back closes the menu before leaving the page
 * (Equoria-j37s6, owner ruling Q-DESK-843 A). Real jsdom history, real
 * components and router; a link click that navigates leaves no dead Back press.
 */
import React from 'react';
import { render, screen, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, afterEach } from 'vitest';
import { BrowserRouter, useLocation } from 'react-router';
import { RealmSubmenu } from '../RealmSubmenu';

const goBack = async () => {
  await act(async () => {
    window.history.back();
    await new Promise((r) => setTimeout(r, 30));
  });
};

function Where() {
  const loc = useLocation();
  return <p data-testid="where">{loc.pathname + loc.search}</p>;
}

function SubmenuHarness() {
  const [realm, setRealm] = React.useState<'world' | null>(null);
  return (
    <BrowserRouter>
      <Where />
      <button onClick={() => setRealm('world')}>open it</button>
      <RealmSubmenu realm={realm} onClose={() => setRealm(null)} />
    </BrowserRouter>
  );
}

const entryMarked = () =>
  Boolean((window.history.state as Record<string, unknown> | null)?.equoriaDialogEntry);

afterEach(() => window.history.replaceState(null, '', '/'));

describe('RealmSubmenu — Back closes the menu first', () => {
  const Harness = SubmenuHarness;
  it('Back closes the open menu and the page stays put', async () => {
    window.history.replaceState(null, '', '/horses/5?tab=genetics');
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByText('open it'));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    await waitFor(() => expect(entryMarked()).toBe(true));

    await goBack();

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(window.location.pathname + window.location.search).toBe('/horses/5?tab=genetics');
    expect(screen.getByTestId('where')).toHaveTextContent('/horses/5?tab=genetics');
  });

  it('a link that navigates closes the menu and leaves no dead Back press', async () => {
    window.history.replaceState(null, '', '/prev');
    window.history.pushState(null, '', '/start');
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByText('open it'));
    const dialog = await screen.findByRole('dialog');
    await waitFor(() => expect(entryMarked()).toBe(true));

    await user.click(dialog.querySelector('a[href]') as HTMLElement);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    const target = window.location.pathname;
    expect(target).not.toBe('/start');

    await goBack(); // one Back returns to the page the player left
    expect(window.location.pathname).toBe('/start');
  });
});
