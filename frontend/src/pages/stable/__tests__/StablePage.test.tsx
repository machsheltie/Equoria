/**
 * The stable page put together (Equoria-7ho8q.6.13), from Stacey's approved pictures
 * (Q-DESK-1108 A): what stands on it, and what it says while its answers are on their
 * way, when one of them fails, and when there is nothing to show.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { onlineManager } from '@tanstack/react-query';
import { HttpResponse } from 'msw';
import {
  beside,
  card,
  cards,
  daysAgo,
  fails,
  fiveHorses,
  go,
  horse,
  later,
  never,
  nowSays,
  open,
  openTab,
  panel,
  plate,
  player,
  screenIs,
  seen,
  serve,
  sheet,
  tab,
  tries,
} from './stablePageHelpers';

const byAge = ['Birch', 'Elm', 'Aster', 'Dune', 'Cedar'];
const allCards = () => waitFor(() => expect(cards()).toEqual(byAge));
const painting = () => document.querySelector('.stable-scene');
const care = () => within(beside()!);

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  screenIs(1440);
});
afterEach(() => vi.restoreAllMocks());

describe('the whole page', () => {
  it('stands in the approved order, all of the horses at once', async () => {
    serve();
    open();
    await allCards();
    const parts = [
      screen.getByRole('link', { name: "Skip to Tonight's Care" }),
      screen.getByRole('heading', { level: 1, name: 'Starlight Meadows stable' }),
      painting()!,
      tab('All'),
      card('Birch'),
      beside()!,
    ];
    parts.reduce((before, after) => {
      expect(before.compareDocumentPosition(after) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      return after;
    });
    expect(plate()).toMatch(/Lvl 18.*Starlight Meadows.*5 horses.*3\/4 Fed/);
    expect(screen.queryByRole('button', { name: /next|previous|page/i })).not.toBeInTheDocument();
  });

  it("says on each card what the horse's own answers say", async () => {
    serve();
    open();
    await allCards();
    await waitFor(() => expect(card('Aster')).toHaveAccessibleName(/Ready to Train/));
    expect(card('Dune')).toHaveAccessibleName(/Ready to Train, needs shoes/);
    expect(card('Elm')).not.toHaveAccessibleName(/Ready to Train/);
    expect(card('Birch')).toHaveAccessibleName(/needs feed/);
  });

  it('opens a tab, which stays in the address', async () => {
    const user = userEvent.setup();
    serve();
    open();
    await allCards();
    await user.click(tab('Mares'));
    expect(cards()).toEqual(['Elm', 'Aster']);
    expect(seen.address).toBe('/?barn=mares');
    expect(panel()).toHaveAccessibleName('Mares');
  });

  it('turns to the list and back; the list has the whole width and no painting', async () => {
    const user = userEvent.setup();
    serve();
    open();
    await allCards();
    await user.click(screen.getByRole('button', { name: 'List view' }));
    const rows = within(screen.getByRole('table')).getAllByRole('row');
    expect(rows).toHaveLength(6);
    expect(rows[1]).toHaveTextContent(/Aster.*Well.*Ready/);
    expect(cards()).toEqual([]);
    expect(painting()).toBeNull();
    expect(beside()).toBeNull();
    expect(screen.queryByText("Skip to Tonight's Care")).not.toBeInTheDocument();
  });

  it("puts nobody's name on a stable that has none", async () => {
    serve({ user: player('playerA', { stableName: null }) });
    open();
    await allCards();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('My Stable');
    expect(screen.queryByText('playerA')).not.toBeInTheDocument();
  });
});

describe("Tonight's Care", () => {
  it('is skipped to with the first stop of the page', async () => {
    const user = userEvent.setup();
    serve();
    open();
    await allCards();
    await user.click(screen.getByRole('link', { name: "Skip to Tonight's Care" }));
    expect(care().getByRole('heading', { name: "Tonight's Care" })).toHaveFocus();
    expect(seen.address).toBe('/');
  });

  it('opens as a sheet from that stop, and from the Fed pill, on a narrower screen', async () => {
    const user = userEvent.setup();
    screenIs(1024);
    serve();
    open();
    await allCards();
    expect(beside()).toBeNull();
    const skip = screen.getByRole('button', { name: "Skip to Tonight's Care" });
    await user.click(skip);
    expect(sheet()).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(sheet()).not.toBeInTheDocument());
    expect(skip).toHaveFocus();
    await user.click(screen.getByRole('button', { name: /3\/4 Fed/ }));
    expect(sheet()).toBeInTheDocument();
  });

  it('is out of reach, and not skipped to, while Refine lies over it', async () => {
    const user = userEvent.setup();
    serve();
    open();
    await allCards();
    expect(beside()).not.toHaveAttribute('inert');
    await user.click(screen.getByRole('button', { name: 'Refine' }));
    await waitFor(() => expect(beside()).toHaveAttribute('inert'));
    expect(screen.queryByText("Skip to Tonight's Care")).not.toBeInTheDocument();
  });

  it('See all shows as many as it says, whatever was chosen before', async () => {
    const user = userEvent.setup();
    const unfed = { lastFedDate: daysAgo(2) };
    const many = Array.from({ length: 12 }, (_, i) =>
      horse(i + 1, `Horse ${i + 1}`, { ...unfed, sex: i % 2 ? 'Mare' : 'Stallion', ageYears: 5 })
    );
    serve({ horses: [...many, horse(13, 'Fed One')] });
    open('/?barn=mares&search=horse+1&breed=Morgan&order=name-desc');
    await waitFor(() => expect(cards()).toEqual(['Horse 12', 'Horse 10']));
    await user.click(screen.getByRole('button', { name: /^See all 12/ }));
    expect(cards()).toHaveLength(12);
    expect(cards()[0]).toBe('Horse 12');
    expect(openTab()).toHaveAccessibleName('All');
    expect(screen.getByRole('searchbox')).toHaveValue('');
    await waitFor(() => expect(seen.address).toBe('/?order=name-desc&health=needsCare'));
  });
});

describe('while the answers are on their way', () => {
  it('has the plate, painting and tabs at once, blank cards, and never a 0', async () => {
    serve({ horses: never, user: never });
    open();
    expect(screen.getByText('Loading your horses')).toBeInTheDocument();
    expect(painting()).not.toBeNull();
    expect(screen.getAllByRole('tab')).toHaveLength(6);
    expect(document.querySelectorAll('.stable-blank').length).toBeGreaterThan(5);
    expect(document.querySelector('.stable-page')!.textContent).not.toMatch(/0/);
    expect(screen.queryByText('Your Adventure Begins')).not.toBeInTheDocument();
  });

  it('waits for the barns, so that their row does not push the horses down', async () => {
    let answer: (response: Response) => void = () => {};
    serve({ barns: () => new Promise<Response>((resolve) => (answer = resolve)) });
    open();
    await waitFor(() => expect(plate()).toContain('5 horses'));
    expect(cards()).toEqual([]);
    expect(screen.getByText('Loading your horses')).toBeInTheDocument();
    answer(Response.json({ success: true, data: { slots: 0, horses: [], barns: [] } }));
    await allCards();
    expect(screen.queryByText('Loading your horses')).not.toBeInTheDocument();
  });

  it('waits no longer once the barns have failed', async () => {
    serve({ barns: fails });
    open();
    await allCards();
    expect(screen.getByText('Your barns could not be loaded.')).toBeInTheDocument();
  });
});

describe('once the barns have failed, every later try goes on behind the horses', () => {
  const words = 'Your barns could not be loaded.';
  const comeBack = () => act(async () => void window.dispatchEvent(new Event('visibilitychange')));
  const tryAgain = () => userEvent.click(screen.getByRole('button', { name: 'Try Again' }));
  const barnsFetch = () => seen.queries.getQueryState(['custom-barns'])?.fetchStatus;
  const oneBarn = {
    slots: 1,
    horses: [],
    barns: [{ id: 20, name: 'Show String', isActive: false, horses: [{ id: 4, name: 'Dune' }] }],
  };
  /** The very same cards, not new ones: focus and place stay with them. */
  const stay = (first: HTMLElement) => {
    expect(cards()).toEqual(byAge);
    expect(card('Birch')).toBe(first);
    expect(screen.queryByText('Loading your horses')).not.toBeInTheDocument();
  };

  it.each([
    ['Try Again', tryAgain],
    ['the player comes back to the tab', comeBack],
  ])('%s: fails again, then brings the barns', async (_way, again) => {
    serve({ barns: fails });
    open();
    await allCards();
    const first = card('Birch');
    const second = later();
    nowSays({ barns: second.answer });
    await again();
    expect(barnsFetch()).toBe('fetching');
    stay(first);
    expect(screen.getByText(words)).toBeInTheDocument();
    await second.fail();
    await waitFor(() => expect(barnsFetch()).toBe('idle'));
    stay(first);
    const third = later();
    nowSays({ barns: third.answer });
    await again();
    expect(barnsFetch()).toBe('fetching');
    stay(first);
    await third.come(oneBarn);
    expect(await screen.findByRole('heading', { name: 'Your Barns' })).toBeInTheDocument();
    stay(first);
  });

  it('with a barn of their own in the link too, which opens once it is known', async () => {
    serve({ barns: fails });
    open('/?barn=20');
    await allCards();
    const first = card('Birch');
    const second = later();
    nowSays({ barns: second.answer });
    await comeBack();
    expect(barnsFetch()).toBe('fetching');
    stay(first);
    await second.come(oneBarn);
    await waitFor(() => expect(cards()).toEqual(['Dune']));
  });

  it('All, though already lit, lets go of the barn in the link that could not be read', async () => {
    serve({ barns: fails });
    open('/?barn=20');
    await allCards();
    expect(openTab()).toHaveAccessibleName('All');
    await userEvent.click(tab('All'));
    await waitFor(() => expect(seen.address).toBe('/'));
    nowSays({ barns: oneBarn });
    await tryAgain();
    expect(await screen.findByRole('heading', { name: 'Your Barns' })).toBeInTheDocument();
    expect(cards()).toEqual(byAge);
  });

  it('but a barn in the link is waited for through every try, so no other horses show first', async () => {
    const second = later();
    let asked = 0;
    tries.again = 1;
    try {
      serve({ barns: () => (++asked === 1 ? fails() : second.answer()) });
      open('/?barn=20');
      await waitFor(() => expect(asked).toBe(2));
      await waitFor(() => expect(plate()).toContain('5 horses'));
      expect(cards()).toEqual([]);
      expect(screen.getByText('Loading your horses')).toBeInTheDocument();
      await second.come(oneBarn);
      await waitFor(() => expect(cards()).toEqual(['Dune']));
    } finally {
      tries.again = 0;
    }
  });

  it('with a rider in the link, when it is the riders that failed', async () => {
    serve({ assignments: fails });
    open('/?rider=none');
    await allCards();
    const first = card('Birch');
    nowSays({ assignments: never });
    await comeBack();
    expect(seen.queries.getQueryState(['riders', 'assignments'])?.fetchStatus).toBe('fetching');
    stay(first);
  });

  it('when the connection comes back', async () => {
    onlineManager.setOnline(false);
    try {
      serve({ barns: never });
      open();
      await allCards();
      const first = card('Birch');
      expect(barnsFetch()).toBe('paused');
      act(() => onlineManager.setOnline(true));
      await waitFor(() => expect(barnsFetch()).toBe('fetching'));
      stay(first);
    } finally {
      onlineManager.setOnline(true);
    }
  });

  it('on the way back from a horse', async () => {
    serve({ barns: fails });
    open();
    await allCards();
    nowSays({ barns: never });
    await userEvent.click(card('Dune'));
    await screen.findByText('Back to Horse List');
    await go(-1);
    expect(barnsFetch()).toBe('fetching');
    expect(cards()).toEqual(byAge);
    await waitFor(() => expect(card('Dune')).toHaveFocus());
  });
});

describe('the keyboard, after the tools', () => {
  it('goes to the first horse, not to the panel around them all', async () => {
    const user = userEvent.setup();
    serve();
    open();
    await allCards();
    screen.getByRole('button', { name: 'List view' }).focus();
    await user.tab();
    expect(card('Birch')).toHaveFocus();
    await user.tab({ shift: true });
    expect(screen.getByRole('button', { name: 'List view' })).toHaveFocus();
  });

  it('stops at the panel when it has only words', async () => {
    const user = userEvent.setup();
    serve();
    open('/?barn=colts');
    await screen.findByText(/^No colts yet/);
    screen.getByRole('button', { name: 'List view' }).focus();
    await user.tab();
    expect(panel()).toHaveFocus();
  });
});

describe('when an answer fails', () => {
  it('says that the horses could not be loaded, and reads them again', async () => {
    const user = userEvent.setup();
    serve({ horses: fails });
    open();
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Your horses could not be loaded');
    expect(plate()).toMatch(/– horses.*– Fed/);
    expect(beside()).toBeNull();
    expect(screen.queryByText("Skip to Tonight's Care")).not.toBeInTheDocument();
    expect(screen.queryByText('Your stalls are ready')).not.toBeInTheDocument();
    nowSays({ horses: fiveHorses() });
    await user.click(within(alert).getByRole('button', { name: 'Try Again' }));
    expect(panel()).toHaveFocus();
    await allCards();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it.each([
    ['the horses', '/', { horses: fails }, { horses: never }],
    ['a list from a link', '/?show=can-train', { trainable: fails }, { trainable: never }],
  ])(
    'reads %s again when the player comes back to the tab, and keeps their place',
    async (_what, link, first, then) => {
      serve(first);
      open(link);
      const again = await screen.findByRole('button', { name: 'Try Again' });
      again.focus();
      nowSays(then);
      await act(async () => void window.dispatchEvent(new Event('visibilitychange')));
      await screen.findByText('Loading your horses');
      expect(again).not.toBeInTheDocument();
      expect(panel()).toHaveFocus();
    }
  );

  it('leaves focus on another control when it reads the horses again by itself', async () => {
    serve({ horses: fails });
    open();
    await screen.findByRole('button', { name: 'Try Again' });
    tab('Mares').focus();
    nowSays({ horses: never });
    await act(async () => void window.dispatchEvent(new Event('visibilitychange')));
    await screen.findByText('Loading your horses');
    expect(tab('Mares')).toHaveFocus();
  });

  it('works without the training answer, and calls nobody ready', async () => {
    serve({ trainable: fails });
    open();
    await allCards();
    await waitFor(() =>
      expect(seen.queries.getQueryState(['training', 'trainable-horses', 'playerA'])?.status).toBe(
        'error'
      )
    );
    expect(screen.queryByText('Ready to Train')).not.toBeInTheDocument();
    expect(plate()).toContain('5 horses');
  });

  it('forgets an old training answer once a later read of it fails', async () => {
    serve();
    open();
    await waitFor(() => expect(card('Aster')).toHaveAccessibleName(/Ready to Train/));
    nowSays({ trainable: fails });
    void seen.queries.refetchQueries({ queryKey: ['training'] });
    await waitFor(() => expect(card('Aster')).not.toHaveAccessibleName(/Ready to Train/));
  });

  it('says in the Almanac that the shows could not be loaded, and reads them again', async () => {
    const user = userEvent.setup();
    serve({ stableHome: fails });
    open();
    await allCards();
    expect(await care().findByText('Shows could not be loaded')).toBeInTheDocument();
    const show = {
      showId: 1,
      name: 'Moonlit Cup',
      discipline: 'Dressage',
      showType: 'ridden',
      runDate: daysAgo(-4),
      horseCount: 3,
    };
    nowSays({ stableHome: { enteredShows: [show], breedableMareIds: [] } });
    await user.click(care().getByRole('button', { name: 'Try Again' }));
    expect(await care().findByText(/Moonlit Cup/)).toBeInTheDocument();
  });

  it('keeps the horses when a later read fails, and says that they may be out of date', async () => {
    serve();
    open();
    await allCards();
    expect(screen.queryByText(/out of date/)).not.toBeInTheDocument();
    nowSays({ horses: fails });
    void seen.queries.refetchQueries({ queryKey: ['horses'], exact: true });
    expect(await screen.findByText('This list may be out of date.')).toBeInTheDocument();
    expect(cards()).toEqual(byAge);
  });
});

describe('with no connection', () => {
  it('says that the horses could not be loaded, and reads them again', async () => {
    onlineManager.setOnline(false);
    try {
      serve({ horses: () => HttpResponse.error() as Response });
      open();
      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent('Your horses could not be loaded');
      expect(screen.queryByText('Loading your horses')).not.toBeInTheDocument();
      onlineManager.setOnline(true);
      nowSays({ horses: fiveHorses() });
      await userEvent.click(within(alert).getByRole('button', { name: 'Try Again' }));
      await allCards();
    } finally {
      onlineManager.setOnline(true);
    }
  });
});

describe('with nothing to show', () => {
  it('names the choice that leaves nobody', async () => {
    serve();
    open('/?barn=mares&search=dune');
    expect(await screen.findByRole('heading', { name: /No mare/ })).toBeInTheDocument();
    expect(cards()).toEqual([]);
  });

  it('says that a tab is empty', async () => {
    serve();
    open('/?barn=colts');
    expect(await screen.findByRole('heading', { name: 'No colts yet' })).toBeInTheDocument();
  });

  it('makes a player with no horses welcome, painting and all', async () => {
    localStorage.setItem('stableViewMode', 'list');
    serve({ horses: [] });
    open();
    expect(
      await screen.findByRole('heading', { name: 'Your stalls are ready' })
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Horse Trader' })).toHaveAttribute(
      'href',
      '/marketplace/horse-trader'
    );
    expect(screen.getByRole('link', { name: 'Horse Marketplace' })).toHaveAttribute(
      'href',
      '/marketplace/horses'
    );
    expect(painting()).not.toBeNull();
    expect(plate()).toContain('0 horses');
    expect(plate()).not.toContain('Fed');
    expect(screen.queryByRole('tab')).not.toBeInTheDocument();
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
    expect(beside()).toBeNull();
    expect(screen.queryByText("Skip to Tonight's Care")).not.toBeInTheDocument();
  });

  it('still has the barns of a player with barn spaces and no horses', async () => {
    serve({ horses: [], barns: { slots: 2, horses: [], barns: [] } });
    open();
    expect(await screen.findByRole('heading', { name: 'Your Barns' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'New Barn' })).toBeInTheDocument();
  });
});

describe("the player's own barns", () => {
  const barnsWith = (ids: number[]) => ({
    slots: 3,
    horses: fiveHorses().map(({ id, name }) => ({
      id,
      name,
      customBarnId: ids.includes(id) ? 20 : null,
    })),
    barns: [
      {
        id: 20,
        name: 'Show String',
        isActive: false,
        horses: ids.map((id) => ({ id, name: `Horse ${id}` })),
      },
    ],
  });

  it('open under their own name, with their own horses', async () => {
    serve({ barns: barnsWith([4, 1]) });
    open('/?barn=20');
    await waitFor(() => expect(cards()).toEqual(['Aster', 'Dune']));
    expect(panel()).toHaveAccessibleName('Show String');
  });

  it.each([
    ['another tab', () => userEvent.click(tab('Mares')), '/?barn=mares', ['Elm', 'Aster']],
    ['All', () => userEvent.click(tab('All')), '/', byAge],
    ['another page', () => go('/world'), '/world', []],
  ])('that answer late take nobody back who chose %s', async (_what, choose, address, names) => {
    const barns = later();
    serve({ barns: barns.answer });
    open('/?barn=20');
    await waitFor(() => expect(plate()).toContain('5 horses'));
    expect(screen.getByText('Loading your horses')).toBeInTheDocument();
    await choose();
    await waitFor(() => expect(seen.address).toBe(address));
    await barns.come(barnsWith([4, 1]));
    await waitFor(() => expect(cards()).toEqual(names));
    await act(() => new Promise((resolve) => setTimeout(resolve, 400)));
    expect(seen.address).toBe(address);
    expect(cards()).toEqual(names);
  });

  it('say how a horse comes in when they are empty', async () => {
    serve({ barns: barnsWith([]) });
    open('/?barn=20');
    expect(await screen.findByText(/^No horses in Show String yet/)).toBeInTheDocument();
    expect(panel()).toHaveTextContent('Choose Move a Horse to bring one in.');
  });

  it('give way to All Horses once they are gone', async () => {
    serve({ barns: barnsWith([4]) });
    open('/?barn=21');
    await allCards();
    expect(openTab()).toHaveAccessibleName('All');
  });
});

describe('a link that asks for some of the horses', () => {
  const views = [
    { show: 'needs-care', label: 'Requires Care', expected: ['Birch', 'Dune'] },
    { show: 'can-train', label: 'Can Train', expected: ['Aster', 'Dune'] },
    { show: 'breedable-mares', label: 'Breedable Mares', expected: ['Elm', 'Aster'] },
  ];
  const mares = { enteredShows: [], breedableMareIds: [1, 5] };
  const note = () => screen.getByTestId('roster-arrival');

  it.each(views)('$show: just those, and a way back to all', async ({ show, label, expected }) => {
    const user = userEvent.setup();
    serve({ stableHome: mares });
    open(`/?show=${show}`);
    await waitFor(() => expect(cards()).toEqual(expected));
    expect(note()).toHaveTextContent(`${label}: 2 of 5`);
    expect(document.body).not.toHaveTextContent('Stable Rounds');
    await user.click(within(note()).getByRole('button', { name: 'Show All Horses' }));
    expect(cards()).toEqual(byAge);
    expect(tab('All')).toHaveFocus();
    expect(screen.queryByTestId('roster-arrival')).not.toBeInTheDocument();
  });

  it('waits for the answer it needs', async () => {
    serve({ trainable: never });
    open('/?show=can-train');
    await waitFor(() => expect(plate()).toContain('5 horses'));
    expect(screen.getByText('Loading your horses')).toBeInTheDocument();
    expect(note()).toHaveTextContent('Can Train: – of 5');
  });

  it('says when that answer fails, and asks again', async () => {
    const user = userEvent.setup();
    serve({ trainable: fails });
    open('/?show=can-train');
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('This list could not be loaded');
    nowSays({ trainable: [{ id: 1, canTrain: true }] });
    await user.click(within(alert).getByRole('button', { name: 'Try Again' }));
    await waitFor(() => expect(cards()).toEqual(['Aster']));
  });

  it.each([
    ['needs-care', 'Everyone is looked after for now.'],
    ['can-train', 'No horse is ready to train right now.'],
    ['breedable-mares', 'No mare is ready to breed right now.'],
  ])('%s: says so when nobody is left on it', async (show, words) => {
    serve({ horses: [horse(1, 'Aster')], trainable: [{ id: 1, canTrain: false }] });
    open(`/?show=${show}`);
    expect(await screen.findByText(words)).toBeInTheDocument();
  });

  it('says where they are when the open tab holds none of them', async () => {
    serve();
    open('/?show=needs-care&barn=mares');
    expect(await screen.findByRole('heading', { name: 'No mares on this list' })).toBeVisible();
    expect(panel()).toHaveTextContent('All 2 horses on this list are waiting under All.');
  });
});

describe('the first visits', () => {
  const firstDay = () => sessionStorage.setItem('equoria-day1', '1');

  it('welcome a new player and lead to the first horse', async () => {
    serve({ user: player('playerA', { completedOnboarding: false }) });
    open();
    expect(
      await screen.findByRole('heading', { name: 'Your Adventure Begins' })
    ).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Meet Aster' })).toHaveAttribute(
      'href',
      '/horses/1'
    );
    expect(screen.getByRole('link', { name: 'Explore the World' })).toHaveAttribute(
      'href',
      '/world'
    );
    expect(screen.queryByRole('button', { name: 'Dismiss' })).not.toBeInTheDocument();
  });

  it('leave that link out with no horse', async () => {
    serve({ horses: [], user: player('playerA', { completedOnboarding: false }) });
    open();
    await screen.findByRole('heading', { name: 'Your stalls are ready' });
    expect(screen.getByRole('heading', { name: 'Your Adventure Begins' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /^Meet/ })).not.toBeInTheDocument();
  });

  it('are not guessed at before the player is known', async () => {
    firstDay();
    serve({ user: never });
    open();
    await waitFor(() => expect(plate()).toContain('5 horses'));
    expect(screen.queryByText('Your Adventure Begins')).not.toBeInTheDocument();
    expect(screen.queryByText('Getting Started')).not.toBeInTheDocument();
  });

  it('offer three things to do on the first day, until they are dismissed', async () => {
    const user = userEvent.setup();
    firstDay();
    serve();
    const page = open();
    const started = within(await screen.findByRole('region', { name: 'Getting Started' }));
    expect(started.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual([
      '/training',
      '/competitions',
      '/grooms',
    ]);
    expect(
      started.getByText("Build your horse's score in a discipline of your choice")
    ).toBeInTheDocument();
    await user.click(started.getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByText('Getting Started')).not.toBeInTheDocument();
    expect(openTab()).toHaveFocus();
    page.unmount();
    open();
    await allCards();
    expect(screen.queryByText('Getting Started')).not.toBeInTheDocument();
  });

  it.each(['Train Your Horse', 'Enter a Competition', 'Hire a Groom'])(
    'take the first-day card away once %s is followed',
    async (words) => {
      const user = userEvent.setup();
      firstDay();
      serve();
      open();
      const started = within(await screen.findByRole('region', { name: 'Getting Started' }));
      await user.click(started.getByRole('link', { name: new RegExp(`^${words}`) }));
      expect(screen.getByText('Elsewhere')).toBeInTheDocument();
      await go('/');
      await allCards();
      expect(screen.queryByText('Getting Started')).not.toBeInTheDocument();
    }
  );

  it.each([
    ['the horses of an open barn', '/?barn=20', fiveHorses(), () => panel()],
    [
      'the first way to get a horse',
      '/',
      [],
      () => screen.getByRole('link', { name: 'Horse Trader' }),
    ],
  ])('leave focus on %s when no tab is open', async (_what, address, horses, next) => {
    firstDay();
    serve({
      horses,
      barns: {
        slots: 1,
        horses: [],
        barns: [
          { id: 20, name: 'Show String', isActive: false, horses: [{ id: 4, name: 'Dune' }] },
        ],
      },
    });
    open(address);
    await screen.findByRole('heading', { name: 'Your Barns' });
    await userEvent.click(await screen.findByRole('button', { name: 'Dismiss' }));
    expect(next()).toHaveFocus();
  });

  it.each([
    ['a new player', false],
    ['the first day', true],
  ])('name every horse that needs the vet above the card: %s', async (_who, done) => {
    if (done) firstDay();
    serve({
      user: player('playerA', { completedOnboarding: done }),
      actions: [
        { type: 'train', priority: 1, horseId: 1, horseName: 'Aster' },
        { type: 'visit-vet', priority: 2, horseId: 4, horseName: 'Dune' },
      ],
    });
    open();
    const line = await screen.findByRole('link', {
      name: 'Dune is in bad health and needs to be vetted',
    });
    const title = await screen.findByRole('heading', {
      name: done ? 'Getting Started' : 'Your Adventure Begins',
    });
    expect(line.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByText('Aster is ready to train!')).not.toBeInTheDocument();
  });

  it('are not there for anyone else, nor are the vet lines', async () => {
    serve({ actions: [{ type: 'visit-vet', priority: 2, horseId: 4, horseName: 'Dune' }] });
    open();
    await allCards();
    expect(screen.queryByText('Next Actions')).not.toBeInTheDocument();
    expect(screen.queryByText('Your Adventure Begins')).not.toBeInTheDocument();
  });
});
