/**
 * Coming back to the stable page (Equoria-7ho8q.6.13): the horse just looked at has
 * focus again, everything stands as it was left, and nothing of it is there for the
 * next player at the same computer. Also what a double click on the view switch hits.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  card,
  cards,
  fiveHorses,
  go,
  later,
  nowSays,
  open,
  openTab,
  panel,
  player,
  screenIs,
  seen,
  serve,
  sheet,
  tab,
} from './stablePageHelpers';

const byAge = ['Birch', 'Elm', 'Aster', 'Dune', 'Cedar'];
const allCards = () => waitFor(() => expect(cards()).toEqual(byAge));
const atHorse = () => screen.findByText('Back to Horse List');
/** Long enough for anything that would still move focus. */
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 60)));

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  screenIs(1440);
});
afterEach(() => vi.restoreAllMocks());

describe('focus after a horse', () => {
  it.each(['Back', 'Back to Horse List'])('is on that horse again: %s', async (way) => {
    const user = userEvent.setup();
    serve();
    open('/?barn=mares');
    await waitFor(() => expect(cards()).toEqual(['Elm', 'Aster']));
    await user.click(card('Aster'));
    await atHorse();
    if (way === 'Back') await go(-1);
    else await user.click(screen.getByText('Back to Horse List'));
    await waitFor(() => expect(card('Aster')).toHaveFocus());
    expect(openTab()).toHaveAccessibleName('Mares');
  });

  it('is on its line in the list', async () => {
    const user = userEvent.setup();
    localStorage.setItem('stableViewMode', 'list');
    serve();
    open();
    await user.click(await screen.findByText('Cedar'));
    await atHorse();
    await go(-1);
    await waitFor(() => expect(screen.getByRole('link', { name: 'Cedar' })).toHaveFocus());
  });

  it('is on the horses when that one is gone', async () => {
    const user = userEvent.setup();
    serve();
    open();
    await allCards();
    await user.click(card('Dune'));
    await atHorse();
    seen.queries.setQueryData(
      ['horses'],
      fiveHorses().filter(({ name }) => name !== 'Dune')
    );
    await go(-1);
    await waitFor(() => expect(panel()).toHaveFocus());
  });

  it('is left where the player has put it', async () => {
    const user = userEvent.setup();
    serve();
    open();
    await allCards();
    await user.click(card('Dune'));
    await atHorse();
    seen.queries.removeQueries({ queryKey: ['horses'] });
    let answer: () => void = () => {};
    nowSays({
      horses: () =>
        new Promise<Response>((resolve) => {
          answer = () =>
            resolve(
              Response.json({ success: true, data: fiveHorses(), pageInfo: { hasMore: false } })
            );
        }),
    });
    await go(-1);
    await user.click(screen.getByRole('searchbox'));
    await waitFor(() => {
      answer();
      expect(cards()).toEqual(byAge);
    });
    await settle();
    expect(screen.getByRole('searchbox')).toHaveFocus();
  });

  it('is not moved on a visit from the menu, nor by a refresh later', async () => {
    const user = userEvent.setup();
    serve();
    const page = open();
    await allCards();
    await user.click(card('Dune'));
    await atHorse();
    await user.click(screen.getByText('Menu Stable'));
    await allCards();
    await settle();
    expect(card('Dune')).not.toHaveFocus();

    (document.activeElement as HTMLElement).blur(); // the menu closes
    await go(-2);
    await waitFor(() => expect(card('Dune')).toHaveFocus());
    fireEvent(window, new Event('pagehide'));
    page.unmount();
    open();
    await allCards();
    await settle();
    expect(document.body).toHaveFocus();
  });
});

describe('the scroll place after a refresh', () => {
  const noBarns = { slots: 0, horses: [], barns: [] };
  const place = () => JSON.parse(sessionStorage.getItem('equoria:rosterPlace')!).at(-1).scroll;
  let top = 0;
  let asked: { top: number; blanks: number }[] = [];

  beforeEach(() => {
    top = 0;
    asked = [];
    vi.spyOn(window, 'scrollY', 'get').mockImplementation(() => top);
    // As a browser does: the page of blank cards is too short to go far down.
    vi.spyOn(window, 'scrollTo').mockImplementation(((_left: number, to: number) => {
      asked.push({ top: to, blanks: document.querySelectorAll('.stable-blank').length });
      top = cards().length ? to : Math.min(to, 576);
      fireEvent.scroll(window);
    }) as typeof window.scrollTo);
  });

  type Late = ReturnType<typeof later>;
  it.each<[string, (horses: Late, barns: Late) => Promise<void>]>([
    [
      'the horses answer first',
      async (horses, barns) => {
        await horses.come(fiveHorses());
        await settle();
        expect(cards()).toEqual([]);
        await barns.come(noBarns);
      },
    ],
    [
      'the barns answer first',
      async (horses, barns) => {
        await barns.come(noBarns);
        await settle();
        await horses.come(fiveHorses());
      },
    ],
    [
      'the horses answer first, and the barns fail',
      async (horses, barns) => {
        await horses.come(fiveHorses());
        await settle();
        await barns.fail();
      },
    ],
    [
      'the barns fail first',
      async (horses, barns) => {
        await barns.fail();
        await settle();
        await horses.come(fiveHorses());
      },
    ],
  ])('is put back once, with the horses there: %s', async (_when, answerBoth) => {
    serve();
    const page = open();
    await allCards();
    top = 2600;
    fireEvent.scroll(window);
    fireEvent(window, new Event('pagehide'));
    page.unmount();
    expect(place()).toBe(2600);

    top = 0;
    const horses = later();
    const barns = later();
    nowSays({ horses: horses.answer, barns: barns.answer });
    open();
    await answerBoth(horses, barns);
    await allCards();
    await waitFor(() => expect(top).toBe(2600));
    await settle();
    expect(asked).toEqual([{ top: 2600, blanks: 0 }]);
    fireEvent(window, new Event('pagehide'));
    expect(place()).toBe(2600);
  });
});

describe('the next player in the same tab', () => {
  const becomes = async (id: string) => {
    nowSays({ user: player(id, { stableName: `${id} Farm` }) });
    await act(() => seen.queries.refetchQueries({ queryKey: ['profile'] }));
    await screen.findByRole('heading', { level: 1, name: new RegExp(id) });
  };

  it('finds no open sheet, no choices and no first-day card', async () => {
    const user = userEvent.setup();
    screenIs(1024);
    sessionStorage.setItem('equoria-day1', '1');
    serve();
    open('/?barn=mares&search=e');
    await waitFor(() => expect(cards()).toEqual(['Elm', 'Aster']));
    expect(screen.getByText('Getting Started')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Fed/ }));
    expect(sheet()).toBeInTheDocument();
    await becomes('playerB');
    await waitFor(() => expect(sheet()).not.toBeInTheDocument());
    expect(screen.queryByText('Getting Started')).not.toBeInTheDocument();
    expect(cards()).toEqual(byAge);
    expect(openTab()).toHaveAccessibleName('All');
    expect(screen.getByRole('searchbox')).toHaveValue('');
  });

  it('starts the list at both edges', async () => {
    localStorage.setItem('stableViewMode', 'list');
    serve();
    open();
    const list = await screen.findByRole('region', { name: 'Horse ledger' });
    act(() => {
      list.scrollTop = 40;
      list.scrollLeft = 90;
      fireEvent.scroll(list);
    });
    await becomes('playerB');
    await waitFor(() => expect([list.scrollTop, list.scrollLeft]).toEqual([0, 0]));
  });

  it('sees no first-day card after a real Log Out and a new sign-in', async () => {
    const user = userEvent.setup();
    serve();
    const page = open('/');
    await allCards();
    // The wizard ends on another page, and the player comes to the stable from it.
    await go('/elsewhere');
    sessionStorage.setItem('equoria-day1', '1');
    await user.click(screen.getByText('Menu Stable'));
    expect(await screen.findByText('Getting Started')).toBeInTheDocument();
    // From here on the server knows nobody, also if this page asks once more.
    nowSays({ user: () => Response.json({ success: false }, { status: 401 }) });
    await user.click(screen.getByRole('button', { name: 'Log Out' }));
    await waitFor(() => expect(sessionStorage.getItem('equoria-day1')).toBeNull());
    page.unmount();

    nowSays({ user: player('playerB', { stableName: 'Farm B' }) });
    open('/');
    await screen.findByRole('heading', { level: 1, name: /Farm B/ });
    await allCards();
    expect(screen.queryByText('Getting Started')).not.toBeInTheDocument();
  });
});

describe('a double click on the view switch', () => {
  it('opens nothing that comes to stand under the pointer', async () => {
    serve();
    open();
    await allCards();
    fireEvent.click(screen.getByRole('button', { name: 'List view' }), { detail: 1 });
    const refine = await screen.findByRole('button', { name: 'Refine' });
    // A list to choose from opens on the press itself, before the click.
    expect(fireEvent.mouseDown(screen.getByLabelText('Sort horses'), { detail: 2 })).toBe(false);
    fireEvent.click(refine, { detail: 2 });
    fireEvent.click(screen.getByRole('link', { name: 'Aster' }), { detail: 2 });
    expect(refine).toHaveAttribute('aria-expanded', 'false');
    expect(seen.address).toBe('/?mode=ledger');

    // Back to the grid at once with the switch itself, and a keyboard's press counts.
    fireEvent.click(screen.getByRole('button', { name: 'Grid view' }), { detail: 1 });
    expect(cards()).toEqual(byAge);
    fireEvent.click(tab('Mares'), { detail: 0 });
    expect(cards()).toEqual(['Elm', 'Aster']);
  });

  it('holds up no later click', async () => {
    serve();
    open();
    await allCards();
    fireEvent.click(screen.getByRole('button', { name: 'List view' }), { detail: 1 });
    await screen.findByRole('table');
    await act(() => new Promise((resolve) => setTimeout(resolve, 420)));
    fireEvent.click(screen.getByRole('button', { name: 'Refine' }), { detail: 1 });
    await waitFor(() =>
      expect(within(document.body).getByRole('button', { name: 'Refine' })).toHaveAttribute(
        'aria-expanded',
        'true'
      )
    );
  });
});
