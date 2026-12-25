/**
 * Persistent 5-Realm Bottom Ribbon & Attached Realm Submenu (Equoria-rouwz / codex2.png, BF-02).
 *
 * Home, World, Community, Marketplace and Compete stay anchored across BOTH
 * desktop and mobile viewports. Clicking any realm medallion opens its directly
 * attached submenu above the ribbon (including the painted WORLD location gallery).
 * Real BottomNav and RealmSubmenu wired identically to DashboardLayout.
 */

import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { BottomNav } from '../BottomNav';
import { RealmSubmenu } from '../RealmSubmenu';
import { navRealms, type NavRealmId } from '../navItems';

function RibbonShell({ path = '/' }: { path?: string }) {
  const [realm, setRealm] = useState<NavRealmId | null>(null);
  return (
    <MemoryRouter initialEntries={[path]}>
      <BottomNav openRealm={realm} onRealmClick={setRealm} />
      <RealmSubmenu realm={realm} onClose={() => setRealm(null)} />
    </MemoryRouter>
  );
}

describe('BottomNav & RealmSubmenu — persistent 5-realm shell (Equoria-rouwz / codex2.png)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('shows Home, World, Community, Marketplace and Compete in order', () => {
    render(<RibbonShell />);
    const bar = screen.getByTestId('bottom-nav');
    expect(
      within(bar)
        .getAllByRole('button')
        .map((button) => button.textContent)
    ).toEqual(['Home', 'World', 'Community', 'Marketplace', 'Compete']);
    expect(within(bar).queryByRole('link')).not.toBeInTheDocument();
  });

  it('uses compact "Market" label on narrow mobile viewports while preserving aria-label (codex2.png §9)', () => {
    vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => ({
      matches: query === '(max-width: 639px)',
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }));

    render(<RibbonShell />);
    const marketBtn = screen.getByTestId('bottom-nav-marketplace');
    expect(marketBtn).toHaveTextContent('Market');
    expect(marketBtn).toHaveAttribute('aria-label', 'Marketplace');
  });

  it('each realm opens its attached submenu above the ribbon and restores focus on Escape', async () => {
    const user = userEvent.setup();
    render(<RibbonShell />);
    for (const realm of navRealms) {
      const button = screen.getByTestId(`bottom-nav-${realm.id}`);
      expect(button).toHaveAttribute('aria-expanded', 'false');
      await user.click(button);
      expect(button).toHaveAttribute('aria-expanded', 'true');
      const dialog = screen.getByRole('dialog', { name: realm.name });
      expect(dialog).toHaveAttribute('data-testid', `realm-submenu-${realm.id}`);
      const names = within(dialog)
        .getAllByRole('link')
        .map((link) => link.textContent);
      const expectedOverview = realm.id === 'world' ? 'Equoria Town' : realm.name;
      // Home's own page is the stable, listed once, as Stable (Q-DESK-1108 A). Old contract:
      // also listed under the realm's name.
      expect(names).toEqual([
        ...(realm.href && realm.id !== 'home' ? [expectedOverview] : []),
        ...realm.items.map((item) => item.name),
      ]);
      if (realm.id === 'world') {
        expect(within(dialog).getByTestId('world-submenu-gallery')).toBeInTheDocument();
        expect(within(dialog).getByTestId('world-submenu-card-equoria-town')).toHaveAttribute(
          'href',
          '/world'
        );
      }
      await user.keyboard('{Escape}');
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(document.activeElement).toBe(button);
    }
  });

  it('marks the realm the player is in with aria-current and active dot', () => {
    render(<RibbonShell path="/riders" />);
    expect(screen.getByTestId('bottom-nav-marketplace')).toHaveAttribute(
      'aria-current',
      'location'
    );
    expect(screen.getByTestId('bottom-nav-active-dot-marketplace')).toBeInTheDocument();
    expect(screen.getByTestId('bottom-nav-home')).not.toHaveAttribute('aria-current');
  });

  it('every realm medallion carries the 44px touch area', () => {
    render(<RibbonShell />);
    for (const realm of navRealms) {
      expect(screen.getByTestId(`bottom-nav-${realm.id}`)).toHaveClass('nav-touch-target');
    }
  });

  it('enforces NAV-05 keyboard trap, background inert, body scroll lock, and close/backdrop focus return', async () => {
    const user = userEvent.setup();
    const { container } = render(<RibbonShell />);

    const worldBtn = screen.getByTestId('bottom-nav-world');
    await user.click(worldBtn);

    const dialog = screen.getByRole('dialog', { name: 'World' });
    expect(container).toHaveAttribute('inert');
    expect(document.body.style.overflow).toBe('hidden');
    expect(dialog.contains(document.activeElement)).toBe(true);

    // Tab and Shift+Tab wrap inside the attached submenu dialog.
    const focusables = Array.from(dialog.querySelectorAll<HTMLElement>('a[href], button'));
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    last.focus();
    await user.tab();
    expect(document.activeElement).toBe(first);
    await user.tab({ shift: true });
    expect(document.activeElement).toBe(last);

    // Clicking the close button clears inert & scroll lock and restores focus to opener.
    await user.click(screen.getByTestId('realm-submenu-close'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(container).not.toHaveAttribute('inert');
    expect(document.body.style.overflow).toBe('');
    expect(document.activeElement).toBe(worldBtn);

    // Re-open and close via backdrop click — restores focus cleanly.
    await user.click(worldBtn);
    expect(screen.getByRole('dialog', { name: 'World' })).toBeInTheDocument();
    await user.click(screen.getByTestId('realm-submenu-backdrop'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(container).not.toHaveAttribute('inert');
    expect(document.body.style.overflow).toBe('');
    expect(document.activeElement).toBe(worldBtn);
  });
});
