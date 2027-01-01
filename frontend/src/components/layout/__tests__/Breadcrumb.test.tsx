/**
 * Breadcrumb — a route's crumb is its name, never its raw path segment.
 * The Steward's Office showed "steward" until it had a label (Equoria-puj1e.1). A horse page's crumb
 * was the horse's number, and a phone showed two ways back (Equoria-ooh8s).
 * Since the stable is home, "Home" and "Stable" were two links to one page (Equoria-kxevw); a
 * trainer's page showed the trainer's id and "offers" (Equoria-1higm, Equoria-u00kg); and several
 * pages showed their address word or a number (Equoria-zwwky).
 *
 * The horse and trainer reads are answered by MSW at the HTTP boundary.
 */

import { describe, it, expect } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { delay, http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import { MemoryRouter, MockAuthProvider } from '@/test/utils';
import { trainerKeys } from '@/hooks/api/useTrainers';
import { navDestinations } from '../navItems';
import { navItems as routes } from '@/nav-items';
import { Breadcrumb } from '../Breadcrumb';

describe('Breadcrumb', () => {
  it("names the Steward's Office instead of showing the raw segment", () => {
    render(
      <MemoryRouter initialEntries={['/steward']}>
        <Breadcrumb />
      </MemoryRouter>
    );
    const trail = screen.getByRole('navigation', { name: 'Breadcrumb' });
    expect(within(trail).getByText("The Steward's Office")).toBeInTheDocument();
    expect(within(trail).queryByText('steward')).not.toBeInTheDocument();
  });
});

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const ownHorse = `${base}/api/v1/horses/7`;
const anyVisit = `${base}/api/v1/horses/7/visit`;

const answer = (data: object) => () => HttpResponse.json({ success: true, data });
const refuse = (status: number) => () =>
  HttpResponse.json({ success: false, message: 'No' }, { status });

function renderAt(address: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MockAuthProvider>
        <MemoryRouter initialEntries={[address]}>
          <Breadcrumb />
        </MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
  return client;
}

/** The path as it reads, "Home › Thunder". */
const path = () =>
  within(screen.getByRole('navigation', { name: 'Breadcrumb' }))
    .getAllByRole('listitem')
    .map((item) => item.textContent)
    .join(' ');

describe('Breadcrumb on the horse pages (Equoria-ooh8s)', () => {
  it("ends in the horse's name, never its number", async () => {
    server.use(http.get(ownHorse, answer({ id: 7, name: 'Thunder' })));
    renderAt('/horses/7');
    await waitFor(() => expect(path()).toBe('Home ›Thunder'));
  });

  it("names another player's horse", async () => {
    server.use(
      http.get(ownHorse, refuse(404)),
      http.get(anyVisit, answer({ id: 7, name: 'Moonrise Sonata', isOwn: false }))
    );
    renderAt('/horses/7');
    await waitFor(() => expect(path()).toBe('Home ›Moonrise Sonata'));
  });

  it('says "Horse" while the name is on its way', async () => {
    server.use(
      http.get(ownHorse, async () => {
        await delay(50);
        return HttpResponse.json({ success: true, data: { id: 7, name: 'Thunder' } });
      })
    );
    renderAt('/horses/7');
    expect(path()).toBe('Home ›Horse');
    await waitFor(() => expect(path()).toBe('Home ›Thunder'));
  });

  it('says "Horse" for a foal without a name', async () => {
    let answered = false;
    server.use(
      http.get(ownHorse, () => {
        answered = true;
        return HttpResponse.json({ success: true, data: { id: 7, name: 'unnamed' } });
      })
    );
    renderAt('/horses/7');
    await waitFor(() => expect(answered).toBe(true));
    await delay(50);
    expect(path()).toBe('Home ›Horse');
  });

  it('says "Horse" when no name can be read', async () => {
    let answered = false;
    server.use(
      http.get(ownHorse, refuse(404)),
      http.get(anyVisit, () => {
        answered = true;
        return HttpResponse.json({ success: false, message: 'No' }, { status: 404 });
      })
    );
    renderAt('/horses/7');
    await waitFor(() => expect(answered).toBe(true));
    await delay(50);
    expect(path()).toBe('Home ›Horse');
  });

  it.each([
    ['/horses/7/equip', 'Equip'],
    ['/horses/7/allocate-stats', 'Allocate Stats'],
  ])('%s leads back to the horse by name, on a computer and on a phone', async (address, page) => {
    server.use(http.get(ownHorse, answer({ id: 7, name: 'Thunder' })));
    renderAt(address);
    await waitFor(() => expect(path()).toBe(`Home ›Thunder ›${page}`));
    const back = within(screen.getByRole('navigation', { name: 'Back navigation' }));
    expect(back.getByRole('link', { name: /Thunder/ })).toHaveAttribute('href', '/horses/7');
  });

  it('leaves the way back on a phone to the horse page itself, and nowhere else', () => {
    server.use(http.get(ownHorse, answer({ id: 7, name: 'Thunder' })));
    renderAt('/horses/7');
    expect(screen.queryByRole('navigation', { name: 'Back navigation' })).not.toBeInTheDocument();
  });

  it('keeps the way back on a phone on every other page', () => {
    renderAt('/settings');
    expect(
      within(screen.getByRole('navigation', { name: 'Back navigation' })).getByRole('link', {
        name: /Home/,
      })
    ).toHaveAttribute('href', '/');
  });
});

describe('Breadcrumb has one link to the stable (Equoria-kxevw)', () => {
  it('leads home once on a horse page, and marks the horse as the current page', async () => {
    server.use(http.get(ownHorse, answer({ id: 7, name: 'Thunder' })));
    renderAt('/horses/7');
    await waitFor(() => expect(path()).toBe('Home ›Thunder'));
    const trail = within(screen.getByRole('navigation', { name: 'Breadcrumb' }));
    expect(trail.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual(['/']);
    expect(trail.getByText('Thunder')).toHaveAttribute('aria-current', 'page');
  });
});

const hiredTrainers = `${base}/api/v1/trainers/user/1`;
const trainerMarket = `${base}/api/v1/trainers/marketplace`;
const bram = { id: 10, firstName: 'Bram', lastName: 'Holt', name: 'Bram Holt' };
const ada = { marketplaceId: 'mkt-trainer-81-a', firstName: 'Ada', lastName: 'Vane' };

const trainerPages = [
  { address: '/trainers/10', name: 'Bram Holt', read: hiredTrainers, body: [bram] },
  {
    address: '/trainers/offers/mkt-trainer-81-a',
    name: 'Ada Vane',
    read: trainerMarket,
    body: { trainers: [ada] },
  },
];

describe.each(trainerPages)(
  'Breadcrumb on $address (Equoria-1higm, Equoria-u00kg)',
  ({ address, name, read, body }) => {
    it("shows the trainer's name, never an id or a route word", async () => {
      server.use(
        http.get(read, async () => {
          await delay(50);
          return HttpResponse.json({ success: true, data: body });
        })
      );
      renderAt(address);
      expect(path()).toBe('Home ›Trainers ›Trainer');
      await waitFor(() => expect(path()).toBe(`Home ›Trainers ›${name}`));
      const trail = within(screen.getByRole('navigation', { name: 'Breadcrumb' }));
      expect(trail.getByText(name)).toHaveAttribute('aria-current', 'page');
      expect(trail.getByRole('link', { name: 'Trainers' })).toHaveAttribute('href', '/trainers');
      const back = within(screen.getByRole('navigation', { name: 'Back navigation' }));
      expect(back.getByRole('link', { name: /Trainers/ })).toHaveAttribute('href', '/trainers');
    });

    it('says "Trainer" when the name cannot be read', async () => {
      let answered = false;
      server.use(
        http.get(read, () => {
          answered = true;
          return HttpResponse.json({ success: false, message: 'No' }, { status: 500 });
        })
      );
      renderAt(address);
      await waitFor(() => expect(answered).toBe(true));
      await delay(50);
      expect(path()).toBe('Home ›Trainers ›Trainer');
    });
  }
);

describe('Breadcrumb after an offer is hired', () => {
  it('keeps the name once the offer has left the marketplace', async () => {
    server.use(http.get(trainerMarket, answer({ trainers: [ada] })));
    const client = renderAt('/trainers/offers/mkt-trainer-81-a');
    await waitFor(() => expect(path()).toBe('Home ›Trainers ›Ada Vane'));
    client.setQueryData(trainerKeys.marketplace(), { trainers: [] });
    await delay(50);
    expect(path()).toBe('Home ›Trainers ›Ada Vane');
  });
});

/** Every page in the menu and every signed-in route, with the path it must read. */
const pages: Record<string, string> = {
  '/stable': 'Home ›Stable',
  '/staff': 'Home ›Staff',
  '/inventory': 'Home ›Inventory',
  '/bank': 'Home ›Bank',
  '/settings': 'Home ›Settings',
  '/profile': 'Home ›Profile',
  '/avatar': 'Home ›Avatar',
  '/profile/crest': 'Home ›Profile ›Crest Workshop',
  '/world': 'Home ›World',
  '/vet': 'Home ›Vet Clinic',
  '/farrier': 'Home ›Farrier',
  '/tack-shop': 'Home ›Tack Shop',
  '/feed-shop': 'Home ›Feed Shop',
  '/bridleway-clothiers': 'Home ›Bridleway Clothiers',
  '/training': 'Home ›Training',
  '/breeding': 'Home ›Breeding',
  '/breeding-specialist': 'Home ›Breeding Specialist',
  '/premium-shop': 'Home ›Premium Shop',
  '/crafting': 'Home ›Leathersmith Workshop',
  '/community': 'Home ›Community',
  '/message-board': 'Home ›Message Board',
  '/message-board/:threadId': 'Home ›Message Board ›Thread',
  '/clubs': 'Home ›Clubs',
  '/messages': 'Home ›Messages',
  '/players': 'Home ›Player Search',
  '/players/:username': 'Home ›Player Search ›Willow',
  '/leaderboards': 'Home ›Leaderboards',
  '/hall-of-fame': 'Home ›Hall of Fame',
  '/news': 'Home ›News',
  '/news/desk': 'Home ›News ›The News Desk',
  '/guide': 'Home ›Guide',
  '/help': 'Home ›Need Help?',
  '/marketplace': 'Home ›Marketplace',
  '/marketplace/horses': 'Home ›Marketplace ›Horse Marketplace',
  '/marketplace/horse-trader': 'Home ›Marketplace ›Horse Trader',
  '/grooms': 'Home ›Grooms',
  '/riders': 'Home ›Riders',
  '/trainers': 'Home ›Trainers',
  '/trainers/:trainerId': 'Home ›Trainers ›Trainer',
  '/trainers/offers/:marketplaceId': 'Home ›Trainers ›Trainer',
  '/competitions': 'Home ›Competitions',
  '/competitions?tab=conformation': 'Home ›Competitions',
  '/competitions?tab=parades': 'Home ›Competitions',
  '/competition-results': 'Home ›Competition Results',
  '/competition-results/:competitionId': 'Home ›Competition Results ›Results',
  '/conformation-shows': 'Home ›Conformation Shows',
  '/prizes': 'Home ›Prize History',
  '/seasonal-events': 'Home ›Seasonal Events',
};

const listed = [
  ...new Set([
    ...navDestinations.map((item) => item.href),
    ...routes.map((route) => route.to),
    '/avatar',
  ]),
].filter((address) => address !== '/');

const sample = (address: string) =>
  address
    .replace(':username', 'Willow')
    .replace(':marketplaceId', 'mkt-trainer-81-a')
    .replace(/:[A-Za-z]+/g, '42');

describe('Breadcrumb on a trainer page reached from a horse (Equoria-ktdmo)', () => {
  it.each(['/trainers/42?horseId=9', '/trainers/offers/offerAda?horseId=9'])(
    '%s: the way back to Trainers still keeps the horse',
    (address) => {
      server.use(
        http.get(hiredTrainers, answer([])),
        http.get(trainerMarket, answer({ trainers: [] }))
      );
      renderAt(address);
      const trail = screen.getByRole('navigation', { name: 'Breadcrumb' });
      expect(within(trail).getByRole('link', { name: 'Trainers' })).toHaveAttribute(
        'href',
        '/trainers?horseId=9'
      );
    }
  );
});

describe('Breadcrumb on every page (Equoria-zwwky)', () => {
  it('has an expected path for each page, so a new page cannot go unnamed', () => {
    expect(listed.filter((address) => !(address in pages))).toEqual([]);
  });

  it.each(listed)('%s reads as words', (address) => {
    server.use(
      http.get(hiredTrainers, answer([])),
      http.get(trainerMarket, answer({ trainers: [] }))
    );
    renderAt(sample(address));
    expect(path()).toBe(pages[address]);
  });

  it.each(['/horses/abc', '/foals/12', '/my-stable', '/trainers/offers', '/somewhere/9'])(
    '%s never prints a word it was not given',
    (address) => {
      server.use(http.get(hiredTrainers, answer([])));
      renderAt(address);
      expect(path()).not.toMatch(/abc|foals|my-stable|offers|somewhere|\d/);
    }
  );
});

// A typed address may hold a percent sign that starts no code; the path line is drawn with the top
// bar, so a throw here replaced the whole page with the crash page (Equoria-nq5x9).
describe("Breadcrumb on a player's address (Equoria-nq5x9)", () => {
  it('shows a name that cannot be decoded as it was typed', () => {
    renderAt('/players/50%');
    expect(path()).toBe('Home ›Player Search ›50%');
  });

  it('still reads an encoded name', () => {
    renderAt('/players/Willow%20Creek');
    expect(path()).toBe('Home ›Player Search ›Willow Creek');
  });
});
