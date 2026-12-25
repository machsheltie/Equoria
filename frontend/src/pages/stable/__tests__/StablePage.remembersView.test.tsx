/**
 * The stable page comes back as the player left it (Equoria-1sx3d.5): tab, order,
 * filters, search, scroll place and Refine after Back, a refresh or "Back to Horse List";
 * and shows nothing of it to the next player, by whichever address they arrive.
 *
 * Old contract: this page was StableView at /stable, with numbered pages. Q-DESK-1108 A
 * and Q-DESK-1122 A: it is the stable page at `/`, all horses on one page, and /stable
 * passes on to it (Equoria-7ho8q.6.9). The numbered pages became scroll places.
 *
 * Real StablePage, StableRedirect, HorseProfileCard, LoginPage, hooks and API client;
 * MSW only at the HTTP boundary. Scrolling is made here: this test page has no layout.
 */

import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  Link,
  MemoryRouter,
  Route,
  Routes,
  useLocation,
  useNavigate,
  type InitialEntry,
} from 'react-router';
import { server } from '@/test/msw/server';
import { KeptPageCheck } from '@/components/auth/KeptPageCheck';
import { useLogout, useProfile } from '@/hooks/useAuth';
import { noteSignedOut, signedInKey } from '@/lib/keptPage';
import { endSession } from '@/lib/sessionEnd';
import HorseProfileCard from '@/pages/horse-detail/HorseProfileCard';
import LoginPage from '@/pages/LoginPage';
import StablePage from '../StablePage';
import StableRedirect from '../StableRedirect';
import { screenIs } from './stablePageHelpers';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const now = new Date().toISOString();

// 30 Arabian mares, aged 3 to 20 and round again; 10 Shire stallions.
const horses = Array.from({ length: 40 }, (_, i) => ({
  id: i + 1,
  name: `Horse ${i + 1}`,
  sex: i < 30 ? 'Mare' : 'Stallion',
  ageYears: 3 + (i % 18),
  age: 3 + (i % 18),
  healthStatus: 'Good',
  displayedHealth: 'Good',
  breed: i < 30 ? { id: 1, name: 'Arabian' } : { id: 2, name: 'Shire' },
  temperament: 'Calm',
  lastFedDate: now,
  lastShod: now,
  lastGroomed: now,
  lastVettedDate: now,
}));
const profileHorse = {
  id: 1,
  name: 'Moonflower',
  breed: 'Arabian',
  age: 5,
  gender: 'Mare',
  healthStatus: 'Good',
  stats: { speed: 40, stamina: 40, agility: 40 },
} as unknown as React.ComponentProps<typeof HorseProfileCard>['horse'];

let ownBarns: { id: number; name: string; isActive: boolean; horses: unknown[] }[];
let address = '';
let signedInId = 'playerA';
let queries = new QueryClient();
let goTo: ReturnType<typeof useNavigate>;

function AddressBar() {
  const location = useLocation();
  address = location.pathname + location.search;
  goTo = useNavigate();
  const logout = useLogout();
  useProfile(); // the app knows who is signed in on every page
  return (
    <>
      <Link to="/">Menu Stable</Link>
      <button type="button" onClick={() => logout.mutate()}>
        Log out
      </button>
    </>
  );
}

function HorsePage() {
  return (
    <HorseProfileCard
      horse={profileHorse}
      sireName={null}
      isEditing={false}
      editName=""
      onStartEdit={() => {}}
      onCancelEdit={() => {}}
      onChangeEditName={() => {}}
      refetch={() => {}}
    />
  );
}

/**
 * A browser drops a page it leaves with every answer it still waits for. Here the old
 * client would go on: its late word on who is signed in would name that player on the
 * next page, which then drops its own horses as somebody else's (Equoria-omada).
 */
const dropLastPage = () => queries.clear();

function open(...entries: InitialEntry[]) {
  dropLastPage();
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  queries = qc;
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={entries}>
        <AddressBar />
        <KeptPageCheck />
        <Routes>
          <Route path="/" element={<StablePage />} />
          <Route path="/stable" element={<StableRedirect />} />
          <Route path="/world" element={<p>The world</p>} />
          <Route path="/horses/:id" element={<HorsePage />} />
          <Route path="/login" element={<LoginPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

const back = () => act(async () => void goTo(-1));
const horseCard = (id: number) => ({ name: new RegExp(`^Horse ${id}, `) });
const cards = () =>
  screen
    .getAllByTestId('horse-card')
    .map((card) => card.querySelector('.stable-card__name')?.textContent);
const allHorses = (count = 40) => waitFor(() => expect(cards()).toHaveLength(count));
const refine = () => screen.getByRole('button', { name: /^Refine(,|$)/ });
const refineIs = (isOpen: boolean) =>
  waitFor(() => expect(refine()).toHaveAttribute('aria-expanded', `${isOpen}`));
const breed = () => screen.getByLabelText('Breed');
const sort = () => screen.getByRole('combobox', { name: 'Sort horses' });
let top = 0;
const scrollTo = (to: number) => {
  top = to;
  fireEvent.scroll(window);
};
const isAt = (to: number) => waitFor(() => expect(top).toBe(to));
const tab = (name: string) => screen.getByRole('tab', { name });
const forward = () => act(async () => void goTo(1));
const searchBox = () => screen.findByRole('searchbox');
const savedPlace = () => sessionStorage.getItem('equoria:rosterPlace');
const player = (id: string) => ({
  id,
  username: id,
  email: `${id}@example.com`,
  emailVerified: true,
});
const signedInPlayerIs = (id: string) =>
  waitFor(() =>
    expect(queries.getQueryData<{ user: { id: string } }>(['profile'])?.user.id).toBe(id)
  );

async function signIn(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText(/email/i), 'rider@example.com');
  await user.type(screen.getByLabelText(/^password/i), 'Password1!pass');
  await user.click(screen.getByRole('button', { name: /sign in|log ?in|enter/i }));
}

/** Mares, Arabian, oldest first, with Refine open, some way down the page. */
async function chooseAView(user: ReturnType<typeof userEvent.setup>) {
  await allHorses();
  await user.click(tab('Mares'));
  await user.selectOptions(sort(), 'Sort: Age, oldest first');
  await user.click(refine());
  await user.selectOptions(breed(), 'Arabian');
  await allHorses(30);
  scrollTo(1500);
  return cards();
}

async function expectTheView(shown: ReturnType<typeof cards>) {
  await allHorses(30);
  expect(tab('Mares')).toHaveAttribute('aria-selected', 'true');
  expect(sort()).toHaveDisplayValue('Sort: Age, oldest first');
  await refineIs(true);
  expect(breed()).toHaveValue('Arabian');
  expect(cards()).toEqual(shown);
  await isAt(1500);
}

describe('the stable page remembers its view (Equoria-1sx3d.5)', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    signedInId = 'playerA';
    screenIs(1440);
    top = 0;
    vi.spyOn(window, 'scrollY', 'get').mockImplementation(() => top);
    vi.spyOn(window, 'scrollTo').mockImplementation(((_left: number, to: number) =>
      scrollTo(to)) as typeof window.scrollTo);
    ownBarns = [
      { id: 20, name: 'Show String', isActive: false, horses: [{ id: 2, name: 'Horse 2' }] },
    ];
    server.use(
      http.get(`${base}/api/v1/auth/profile`, () =>
        HttpResponse.json({ success: true, data: { user: player(signedInId) } })
      ),
      http.post(`${base}/api/v1/auth/logout`, () =>
        HttpResponse.json({ success: true, data: { message: 'Logged out' } })
      ),
      http.post(`${base}/api/v1/auth/login`, () =>
        HttpResponse.json({
          success: true,
          data: { status: 'authenticated', user: player(signedInId) },
        })
      ),
      http.get(`${base}/api/v1/horses`, () =>
        HttpResponse.json({ success: true, data: horses, pageInfo: { hasMore: false } })
      ),
      http.get(`${base}/api/v1/custom-barns`, () =>
        HttpResponse.json({ success: true, data: { slots: 3, horses: [], barns: ownBarns } })
      ),
      http.get(`${base}/api/v1/riders/assignments`, () =>
        HttpResponse.json([
          {
            id: 1,
            riderId: 7,
            horseId: 3,
            horseName: 'Horse 3',
            riderName: 'Mira',
            isActive: true,
          },
        ])
      )
    );
  });

  afterEach(() => {
    cleanup();
    dropLastPage();
    vi.restoreAllMocks();
  });

  it('opens with all browser storage blocked (Equoria-o675t)', async () => {
    const blocked = () => {
      throw new DOMException('The operation is insecure.', 'SecurityError');
    };
    const spies = [
      vi.spyOn(window, 'localStorage', 'get').mockImplementation(blocked),
      vi.spyOn(window, 'sessionStorage', 'get').mockImplementation(blocked),
    ];
    try {
      const user = userEvent.setup();
      open('/');
      await allHorses();
      // The chosen mode cannot be saved, and still applies.
      const ledger = screen.getByRole('button', { name: 'List view' });
      await user.click(ledger);
      expect(ledger).toHaveAttribute('aria-pressed', 'true');
    } finally {
      spies.forEach((spy) => spy.mockRestore());
    }
  });

  it('opening a horse and pressing Back gives the same view', async () => {
    const user = userEvent.setup();
    open('/');
    const shown = await chooseAView(user);
    await user.click(screen.getAllByTestId('horse-card')[0]);
    expect(await screen.findByText('Back to Horse List')).toBeInTheDocument();
    await back();
    await expectTheView(shown);
  });

  it('"Back to Horse List" gives the same view; the menu gives the plain roster', async () => {
    const user = userEvent.setup();
    open('/');
    const shown = await chooseAView(user);
    await user.click(screen.getAllByTestId('horse-card')[0]);
    await user.click(await screen.findByRole('link', { name: 'Back to Horse List' }));
    await expectTheView(shown);

    await user.click(screen.getByRole('link', { name: 'Menu Stable' }));
    await allHorses();
    expect(tab('All')).toHaveAttribute('aria-selected', 'true');
    await refineIs(false);
  });

  it('a refresh gives the same view', async () => {
    const user = userEvent.setup();
    const page = open('/');
    const shown = await chooseAView(user);
    const left = address;
    page.unmount();
    open(left);
    await expectTheView(shown);
  });

  it('keeps what was typed, even when a horse is opened at once', async () => {
    const user = userEvent.setup();
    open('/');
    await allHorses();
    await user.type(screen.getByRole('searchbox'), 'horse 40');
    await user.click(screen.getByRole('link', horseCard(40)));
    await screen.findByText('Back to Horse List');
    await back();
    expect(await screen.findByRole('searchbox')).toHaveValue('horse 40');
    expect(cards()).toHaveLength(1);
  });

  it('writes the search to the address after a pause, and steps through no letters on Back', async () => {
    const user = userEvent.setup();
    open('/world', '/');
    await allHorses();
    await user.type(screen.getByRole('searchbox'), '40');
    await user.click(tab('Stallions'));
    await waitFor(() => expect(address).toBe('/?search=40&barn=stallions'));
    expect(screen.getByRole('searchbox')).toHaveValue('40');
    await back();
    expect(screen.getByText('The world')).toBeInTheDocument();
  });

  it('Show All Horses clears the lot in one write and keeps the order', async () => {
    const user = userEvent.setup();
    open('/?show=needs-care&barn=mares&breed=Arabian&health=needsCare&search=horse&order=oldest');
    const note = await screen.findByTestId('roster-arrival');
    await user.click(within(note).getByRole('button', { name: 'Show All Horses' }));
    expect(address).toBe('/?order=oldest');
    await allHorses();
    expect(screen.getByRole('searchbox')).toHaveValue('');
  });

  it('ignores values it does not know', async () => {
    open(
      '/?barn=attic&mode=map&order=luck&breed=Unicorn&age=99&health=status:Odd&temperament=Odd&rider=999&refine=maybe'
    );
    await allHorses();
    expect(tab('All')).toHaveAttribute('aria-selected', 'true');
    expect(sort()).toHaveDisplayValue('Sort: Age');
    expect(screen.getByRole('button', { name: 'Grid view' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(refine()).toHaveAccessibleName('Refine');
    await refineIs(false);
    await userEvent.click(refine());
    for (const label of ['Breed', 'Temperament', 'Rider']) {
      expect(screen.getByLabelText(label)).toHaveValue('');
    }
    for (const name of ['Age', 'Health and care']) {
      const chosen = within(screen.getByRole('group', { name })).getByRole('radio', {
        checked: true,
      });
      expect(chosen).toHaveAttribute('value', '');
    }
  });

  it("opens the player's own barn, and All once that barn is gone", async () => {
    const page = open('/?barn=20');
    expect(await screen.findByRole('link', horseCard(2))).toBeInTheDocument();
    expect(cards()).toHaveLength(1);
    page.unmount();

    ownBarns = [];
    open('/?barn=20');
    await allHorses();
    expect(tab('All')).toHaveAttribute('aria-selected', 'true');
  });

  it('waits for the barns and the riders instead of saying there are no horses', async () => {
    let answer = () => {};
    const held = new Promise<void>((resolve) => {
      answer = resolve;
    });
    server.use(
      http.get(`${base}/api/v1/riders/assignments`, async () => {
        await held;
        return HttpResponse.json([
          {
            id: 1,
            riderId: 7,
            horseId: 3,
            horseName: 'Horse 3',
            riderName: 'Mira',
            isActive: true,
          },
        ]);
      })
    );
    open('/?rider=7');
    await screen.findByRole('searchbox');
    expect(await screen.findByText('Loading your horses')).toBeInTheDocument();
    expect(screen.queryByText(/No horses/)).not.toBeInTheDocument();
    expect(screen.queryByText(/horses? found/)).not.toBeInTheDocument();
    answer();
    expect(await screen.findByRole('link', horseCard(3))).toBeInTheDocument();
    expect(cards()).toHaveLength(1);
  });

  it('shows the whole roster when the riders cannot be read', async () => {
    server.use(
      http.get(`${base}/api/v1/riders/assignments`, () =>
        HttpResponse.json({ message: 'Unavailable' }, { status: 503 })
      )
    );
    open('/?rider=none');
    await allHorses();
    expect(refine()).toHaveAccessibleName('Refine');
  });

  it('Back closes Refine and keeps the filters chosen in it; the next Back leaves', async () => {
    const user = userEvent.setup();
    open('/world', '/');
    await allHorses();
    await user.click(refine());
    await refineIs(true);
    await user.selectOptions(breed(), 'Shire');

    await back();
    await refineIs(false);
    expect(refine()).toHaveAccessibleName('Refine, 1 filter on');
    expect(cards()).toHaveLength(10);
    expect(address).toBe('/?breed=Shire');

    await back();
    expect(screen.getByText('The world')).toBeInTheDocument();
  });

  it('closing Refine with its own control leaves no spare Back press', async () => {
    const user = userEvent.setup();
    open('/world', '/');
    await allHorses();
    await user.click(refine());
    await user.selectOptions(breed(), 'Shire');
    await user.click(refine());
    await refineIs(false);
    expect(cards()).toHaveLength(10);
    await back();
    expect(screen.getByText('The world')).toBeInTheDocument();
  });

  it('the address wins over the saved mode, and the menu opens the last mode used', async () => {
    const user = userEvent.setup();
    localStorage.setItem('stableViewMode', 'list');
    open('/?mode=portrait');
    await allHorses();
    const isOn = (name: string) =>
      expect(screen.getByRole('button', { name })).toHaveAttribute('aria-pressed', 'true');
    isOn('Grid view');
    await user.click(screen.getByRole('button', { name: 'List view' }));
    expect(address).toBe('/?mode=ledger');
    expect(localStorage.getItem('stableViewMode')).toBe('list');
    await user.click(screen.getByRole('link', { name: 'Menu Stable' }));
    expect(address).toBe('/');
    isOn('List view');
  });

  it('Forward after a Refine view does not write it over the plain roster', async () => {
    const user = userEvent.setup();
    open('/?barn=mares');
    await allHorses(30);
    await user.click(refine());
    await user.click(screen.getByRole('link', { name: 'Menu Stable' }));
    await back();
    await forward();
    expect(address).toBe('/');
    expect(tab('All')).toHaveAttribute('aria-selected', 'true');
  });

  it('Back after the menu link gives the scroll place back as well', async () => {
    const user = userEvent.setup();
    open('/');
    const shown = await chooseAView(user);
    await user.click(screen.getByRole('link', { name: 'Menu Stable' }));
    await allHorses();
    await back();
    await expectTheView(shown);
  });

  it('keeps the last letters when Back leaves before the pause, for Forward', async () => {
    const user = userEvent.setup();
    open('/world', '/');
    await allHorses();
    await user.type(await searchBox(), 'horse 40');
    await back();
    expect(screen.getByText('The world')).toBeInTheDocument();
    await forward();
    expect(await searchBox()).toHaveValue('horse 40');
    await waitFor(() => expect(address).toBe('/?search=horse+40'));
  });

  it('keeps the last letters through a refresh before the pause', async () => {
    const user = userEvent.setup();
    const page = open('/');
    await allHorses();
    await user.type(await searchBox(), 'horse 40');
    expect(address).toBe('/');
    fireEvent(window, new Event('pagehide'));
    page.unmount();
    open('/');
    expect(await searchBox()).toHaveValue('horse 40');
  });

  it('Back still keeps a filter changed after Forward reopened Refine', async () => {
    const user = userEvent.setup();
    open('/world', '/');
    await allHorses();
    await user.click(refine());
    await back();
    await forward();
    await refineIs(true);
    await user.selectOptions(breed(), 'Shire');
    await back();
    expect(address).toBe('/?breed=Shire');
    await refineIs(false);
  });

  it('an ended session forgets the place, even as the roster closes', async () => {
    const page = open('/?search=horse');
    await allHorses();
    expect(savedPlace()).toContain('search=horse');
    act(() => endSession(queries, 'expired'));
    fireEvent(window, new Event('pagehide'));
    page.unmount();
    expect(savedPlace()).toBeNull();
  });

  it('logging out forgets the place, even as the roster closes', async () => {
    const user = userEvent.setup();
    const page = open('/?search=horse');
    await allHorses();
    await user.click(screen.getByRole('button', { name: 'Log out' }));
    await waitFor(() => expect(savedPlace()).toBeNull());
    fireEvent(window, new Event('pagehide'));
    page.unmount();
    expect(savedPlace()).toBeNull();
  });

  it('gives the next player on this tab a plain roster from Back', async () => {
    const user = userEvent.setup();
    open('/');
    await allHorses();
    await signedInPlayerIs('playerA');
    await user.type(await searchBox(), '40');
    await waitFor(() => expect(address).toBe('/?search=40'));
    await user.click(screen.getByRole('link', horseCard(40)));
    await screen.findByText('Back to Horse List');

    signedInId = 'playerB';
    await act(() => queries.refetchQueries({ queryKey: ['profile'] }));
    await signedInPlayerIs('playerB');
    expect(savedPlace()).toBeNull();
    await back();
    expect(await searchBox()).toHaveValue('');
    expect(address).toBe('/');
  });

  it.each([
    ['playerA', '/?search=horse'],
    ['playerB', '/'],
  ])('after a session ends, signing in as %s opens %s', async (next, expected) => {
    const user = userEvent.setup();
    const page = open('/');
    await allHorses();
    await signedInPlayerIs('playerA');
    page.unmount();

    signedInId = next;
    server.use(
      http.get(`${base}/api/v1/auth/profile`, () =>
        HttpResponse.json({ message: 'Signed out' }, { status: 401 })
      )
    );
    open({ pathname: '/login', state: { from: '/?search=horse' } });
    await user.type(screen.getByLabelText(/email/i), 'rider@example.com');
    await user.type(screen.getByLabelText(/^password/i), 'Password1!pass');
    server.use(
      http.get(`${base}/api/v1/auth/profile`, () =>
        HttpResponse.json({ success: true, data: { user: player(next) } })
      )
    );
    await user.click(screen.getByRole('button', { name: /sign in|log ?in|enter/i }));
    await waitFor(() => expect(address).toBe(expected));
  });

  describe('every way to an entry an earlier player left', () => {
    const becomes = async (id: string) => {
      signedInId = id;
      await act(() => queries.refetchQueries({ queryKey: ['profile'] }));
      await signedInPlayerIs(id);
    };
    const expectPlain = async () => {
      expect(await searchBox()).toHaveValue('');
      await waitFor(() => expect(address).toBe('/'));
      await allHorses();
    };
    const openHorsePage = async () => {
      await act(async () => void goTo('/horses/1'));
      await screen.findByText('Back to Horse List');
    };
    /** Player A looks at `entry`, writing nothing, and goes on to a horse. */
    const playerALooksAt = async (entry: InitialEntry) => {
      open(entry);
      await screen.findByRole('link', horseCard(40));
      await signedInPlayerIs('playerA');
      await openHorsePage();
    };

    it('a typed or shared address', async () => {
      await playerALooksAt('/?search=40');
      await becomes('playerB');
      await back();
      await expectPlain();
    });

    it('"Back to Horse List"', async () => {
      const user = userEvent.setup();
      await playerALooksAt('/?search=40');
      await user.click(screen.getByRole('link', { name: 'Back to Horse List' }));
      await screen.findByRole('link', horseCard(40));
      await openHorsePage();
      await becomes('playerB');
      await back();
      await expectPlain();
    });

    it('a link inside the game, such as a Stable Rounds line', async () => {
      open('/');
      await signedInPlayerIs('playerA');
      await act(async () => void goTo('/?search=40'));
      await screen.findByRole('link', horseCard(40));
      await openHorsePage();
      await becomes('playerB');
      await back();
      await expectPlain();
    });

    it('the return after signing in', async () => {
      sessionStorage.setItem('equoria:rosterOwner', 'playerA');
      const user = userEvent.setup();
      open({ pathname: '/login', state: { from: '/?search=40' } });
      await signIn(user);
      await screen.findByRole('link', horseCard(40));
      await openHorsePage();
      await becomes('playerB');
      await back();
      await expectPlain();
    });

    it('a "Back to Horse List" link drawn before the player changed', async () => {
      const user = userEvent.setup();
      await playerALooksAt('/?search=40');
      await becomes('playerB');
      await user.click(screen.getByRole('link', { name: 'Back to Horse List' }));
      await expectPlain();
    });

    it('the roster still on screen when the player changes', async () => {
      const user = userEvent.setup();
      open('/?barn=mares');
      await allHorses(30);
      await signedInPlayerIs('playerA');
      await user.type(await searchBox(), 'horse 1');
      await becomes('playerB');
      await expectPlain();
      expect(tab('All')).toHaveAttribute('aria-selected', 'true');
    });

    it('a page the browser kept whole and shows again', async () => {
      open('/?search=40');
      await screen.findByRole('link', horseCard(40));
      await signedInPlayerIs('playerA');
      sessionStorage.setItem('equoria:rosterOwner', 'playerB'); // signed in on another page
      const shownAgain = new Event('pageshow');
      Object.defineProperty(shownAgain, 'persisted', { value: true });
      await act(async () => void window.dispatchEvent(shownAgain));
      await expectPlain();
    });

    it('an entry with no owner, reached by Back', async () => {
      sessionStorage.setItem('equoria:rosterOwner', 'playerB');
      signedInId = 'playerB';
      open('/world', '/?search=40');
      await expectPlain();
    });

    it('an address opened by an earlier player and left undrawn, loaded by Back', async () => {
      sessionStorage.setItem('equoria:rosterOwner', 'playerB');
      signedInId = 'playerB';
      const own = performance.getEntriesByType;
      performance.getEntriesByType = () => [
        { type: 'back_forward' } as unknown as PerformanceEntry,
      ];
      try {
        open('/?search=40');
        await expectPlain();
      } finally {
        performance.getEntriesByType = own;
      }
    });

    it('an old login page whose return path is not the last player’s', async () => {
      sessionStorage.setItem('equoria:rosterOwner', 'playerB');
      signedInId = 'playerB';
      const user = userEvent.setup();
      open({
        pathname: '/login',
        state: { from: '/?search=40', fromPlayerId: 'playerA' },
      });
      await signIn(user);
      await expectPlain();
    });
  });

  it("a player's own typed or shared address works, whoever played here before", async () => {
    sessionStorage.setItem('equoria:rosterOwner', 'playerA');
    signedInId = 'playerA';
    const page = open('/?search=horse+1');
    await allHorses(11);
    page.unmount();

    // Player A logged out and player B signed in on this tab. A typed address is a new
    // document, which starts with nobody on it: this test page is the same one throughout.
    noteSignedOut();
    localStorage.setItem(signedInKey, 'playerB');
    sessionStorage.setItem('equoria:rosterOwner', 'playerB');
    sessionStorage.removeItem('equoria:rosterPlace');
    signedInId = 'playerB';
    open('/?search=40');
    expect(await screen.findByRole('link', horseCard(40))).toBeInTheDocument();
    await signedInPlayerIs('playerB');
    expect(await searchBox()).toHaveValue('40');
    expect(address).toBe('/?search=40');
  });

  it('the same player gets an unwritten entry back whole, scroll place included', async () => {
    open('/?barn=mares');
    await allHorses(30);
    await signedInPlayerIs('playerA');
    scrollTo(700);
    await act(async () => void goTo('/horses/1'));
    await screen.findByText('Back to Horse List');
    scrollTo(0);
    await back();
    await allHorses(30);
    await isAt(700);
    expect(address).toBe('/?barn=mares');
  });

  it('two entries with the same address keep their own places', async () => {
    const user = userEvent.setup();
    open('/');
    await allHorses();
    scrollTo(700);
    await user.click(screen.getByRole('link', horseCard(13)));
    await screen.findByText('Back to Horse List');
    scrollTo(0);
    await user.click(screen.getByRole('link', { name: 'Menu Stable' }));
    await allHorses();
    scrollTo(90);
    await back();
    await screen.findByText('Back to Horse List');
    scrollTo(0);
    await back();
    await allHorses();
    await isAt(700);
  });

  it('neighbouring entries that come to share an address keep their own places', async () => {
    const user = userEvent.setup();
    open('/?barn=mares');
    await allHorses(30);
    scrollTo(300);
    await user.click(screen.getByRole('link', { name: 'Menu Stable' }));
    await user.click(tab('Mares'));
    await allHorses(30);
    scrollTo(900);
    await back();
    await isAt(300);
    await forward();
    await isAt(900);
  });
});
