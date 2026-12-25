/**
 * The main menu's five realms & persistent 5-realm shell (Equoria-m5ml8, Equoria-h3b6u, Equoria-rouwz).
 *
 * Owner ruling 2026-10-28 (q249) + 2026-12-04 (BF-02-FINAL):
 *   - Five realms: Home, World, Community, Marketplace, Compete.
 *   - Persistent 5-realm bottom ribbon + attached submenu replaces legacy desktop SidebarNav.
 *   - Messages stays in the top HUD bar; Community lists Player Search instead.
 *   - Zero top-bar Global Search; zero Chronicle button.
 * Real router, real DashboardLayout / BottomNav / RealmSubmenu / NavPanel, no mocks.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Route, Routes } from 'react-router';
import { MemoryRouter, MockAuthProvider } from '../../../test/utils';
import DashboardLayout from '../DashboardLayout';
import { NavPanel } from '../NavPanel';
import { navRealms, currentMenuHref, menuHrefs, navMenuHrefs } from '../navItems';
import { navItems as routeTable } from '../../../nav-items';

const ruling: Record<string, string[]> = {
  Home: ['Stable', 'Staff', 'Inventory', 'Bank', 'Settings', 'Profile'],
  World: [
    'Vet Clinic',
    'Feed Shop',
    'Tack Shop',
    'Bridleway Clothiers',
    'Training Center',
    'Breeding Specialist',
    'Farrier',
    'Leathersmith',
    'Premium Shop',
  ],
  Community: [
    'Message Boards',
    'Clubs',
    'Player Search',
    'Leaderboards',
    'Hall of Fame',
    'News',
    'Guide',
  ],
  Marketplace: ['Horse Trader', 'Horse Marketplace', 'Grooms', 'Riders', 'Trainers'],
  // Old contract: Parades left out until a page existed. Bead Equoria-6y89o acceptance
  // (owner-ruled Parade flow): Parades join Compete once the flow works end to end.
  Compete: ['Ridden Shows', 'Conformation Shows', 'Parades', 'Seasonal Events'],
};

/** Does the app's route table have a page at this path? */
function hasPage(href: string): boolean {
  const path = href.split('?')[0];
  return routeTable.some(({ to }) => to === path);
}

function renderShell(path = '/') {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MockAuthProvider>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route element={<DashboardLayout />}>
              <Route path="*" element={<div data-testid="shell-body">Body</div>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
}

describe('main menu realms (owner rulings q249 & BF-02-FINAL)', () => {
  it('is five realms in order, each holding the places the owner named', () => {
    expect(navRealms.map((realm) => realm.name)).toEqual(Object.keys(ruling));
    for (const realm of navRealms) {
      expect(realm.items.map((item) => item.name)).toEqual(ruling[realm.name]);
    }
  });

  it('links only to pages that exist', () => {
    for (const href of navMenuHrefs) expect(hasPage(href), href).toBe(true);
  });

  it('opens the Training Center at /training and Conformation Shows on their tab', () => {
    const world = navRealms.find((realm) => realm.id === 'world')!;
    const compete = navRealms.find((realm) => realm.id === 'compete')!;
    expect(world.items.find((item) => item.name === 'Training Center')?.href).toBe('/training');
    expect(compete.items.map((item) => item.href)).toEqual([
      '/competitions',
      '/competitions?tab=conformation',
      // Equoria-6y89o: Parades on their own tab once the flow works (old contract: absent).
      '/competitions?tab=parades',
      '/seasonal-events',
    ]);
  });

  it('marks one place current, the most specific match', () => {
    expect(currentMenuHref('/marketplace/horses', '', navMenuHrefs)).toBe('/marketplace/horses');
    expect(currentMenuHref('/marketplace', '', navMenuHrefs)).toBe('/marketplace');
    expect(currentMenuHref('/competitions', '', navMenuHrefs)).toBe('/competitions');
    expect(currentMenuHref('/competitions', '?tab=parades', navMenuHrefs)).toBe(
      '/competitions?tab=parades'
    );
    expect(currentMenuHref('/competitions', '?tab=conformation', navMenuHrefs)).toBe(
      '/competitions?tab=conformation'
    );
    expect(currentMenuHref('/', '', navMenuHrefs)).toBe('/');
  });

  // Q-DESK-1108 A: Home and Stable are one page, at `/`.
  it('lists each address once', () => {
    for (const hrefs of [navMenuHrefs, menuHrefs(true)]) {
      expect(hrefs).toEqual([...new Set(hrefs)]);
    }
    expect(navRealms[0].items[0]).toMatchObject({ name: 'Stable', href: '/' });
  });

  it('the Home menu has the stable once, by its name, and marks it alone as open', async () => {
    renderShell('/?barn=mares');
    await userEvent.click(screen.getByTestId('bottom-nav-home'));
    const menu = screen.getByRole('dialog', { name: 'Home' });
    expect(within(menu).getByRole('heading', { name: 'Home' })).toBeInTheDocument();
    expect(within(menu).queryByRole('link', { name: 'Home' })).not.toBeInTheDocument();
    const open = within(menu).getAllByRole('link', { current: 'page' });
    expect(open.map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      ['Stable', '/'],
    ]);
  });

  it('the full menu does the same, and keeps the links of the other realms', () => {
    render(
      <MemoryRouter initialEntries={['/']}>
        <NavPanel isOpen onClose={() => {}} />
      </MemoryRouter>
    );
    const menu = screen.getByRole('dialog', { name: 'Navigation menu' });
    expect(within(menu).getByRole('heading', { name: 'Home' })).toBeInTheDocument();
    expect(within(menu).queryByRole('link', { name: 'Home' })).not.toBeInTheDocument();
    expect(within(menu).getByRole('link', { name: 'World' })).toHaveAttribute('href', '/world');
    const open = within(menu).getAllByRole('link', { current: 'page' });
    expect(open.map((link) => link.textContent)).toEqual(['Stable']);
  });
});

describe('DashboardLayout — 5-realm persistent shell replaces legacy SidebarNav (Equoria-rouwz)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders the 5-realm bottom ribbon on desktop with zero left SidebarNav and Messages in top HUD', async () => {
    vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => ({
      matches: query === '(min-width: 1024px)',
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }));

    const user = userEvent.setup();
    renderShell('/riders');

    expect(screen.queryByTestId('sidebar-nav')).not.toBeInTheDocument();
    expect(screen.queryByTestId('hamburger-menu')).not.toBeInTheDocument();
    expect(screen.getByTestId('bottom-nav')).toBeInTheDocument();
    expect(screen.getByTestId('top-hud-messages')).toHaveAttribute('href', '/messages');
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
    expect(screen.queryByText(/chronicle/i)).not.toBeInTheDocument();

    // Marketplace is marked current on /riders; opening it marks only Riders as current page.
    expect(screen.getByTestId('bottom-nav-marketplace')).toHaveAttribute(
      'aria-current',
      'location'
    );
    await user.click(screen.getByTestId('bottom-nav-marketplace'));
    const marketDialog = screen.getByRole('dialog', { name: 'Marketplace' });
    expect(within(marketDialog).getByRole('link', { name: 'Riders' })).toHaveAttribute(
      'aria-current',
      'page'
    );
    expect(within(marketDialog).getByRole('link', { name: 'Marketplace' })).not.toHaveAttribute(
      'aria-current'
    );
  });

  it('opens the attached WORLD painted location gallery directly from the bottom ribbon', async () => {
    const user = userEvent.setup();
    renderShell('/');

    await user.click(screen.getByTestId('bottom-nav-world'));
    const worldDialog = screen.getByRole('dialog', { name: 'World' });
    const gallery = within(worldDialog).getByTestId('world-submenu-gallery');
    const names = within(gallery)
      .getAllByRole('link')
      .map((link) => link.textContent);
    expect(names).toEqual(['Equoria Town', ...ruling.World]);
  });

  it('Compete has no overview page of its own: its submenu lists only its show destinations', async () => {
    const user = userEvent.setup();
    renderShell('/');

    await user.click(screen.getByTestId('bottom-nav-compete'));
    const dialog = screen.getByRole('dialog', { name: 'Compete' });
    expect(within(dialog).queryByRole('link', { name: 'Compete' })).not.toBeInTheDocument();
    expect(
      within(dialog)
        .getAllByRole('link')
        .map((link) => link.textContent)
    ).toEqual(ruling.Compete);
  });
});

describe('NavPanel — realms on the phone menu', () => {
  it('lists every realm followed by its places', () => {
    render(
      <MemoryRouter>
        <NavPanel isOpen onClose={() => {}} />
      </MemoryRouter>
    );
    const dialog = screen.getByRole('dialog');
    for (const realm of navRealms) {
      const group = within(dialog).getByRole('region', { name: realm.name });
      const names = within(group)
        .getAllByRole('link')
        .map((link) => link.textContent);
      // Home's own page is the stable, listed as Stable (Q-DESK-1108 A). Old contract: also
      // under the realm's name.
      const own = realm.href && realm.name !== 'Home' ? [realm.name] : [];
      expect(names).toEqual([...own, ...ruling[realm.name]]);
    }
  });
});
