/**
 * An old /stable link leads to the stable page at `/` (Equoria-7ho8q.6.9) with all that
 * was in it, and never with what another player at the same computer left in it. The
 * page protects its own entries from that, but it sees this one arrive as a new one.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { cards, go, open, openTab, player, screenIs, seen, serve } from './stablePageHelpers';

const everyone = ['Birch', 'Elm', 'Aster', 'Dune', 'Cedar'];
const shows = (names: string[]) => waitFor(() => expect(cards()).toEqual(names));
let top = 0;

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  screenIs(1440);
  top = 0;
  vi.spyOn(window, 'scrollY', 'get').mockImplementation(() => top);
  vi.spyOn(window, 'scrollTo').mockImplementation(((_left: number, to: number) => {
    top = to;
    fireEvent.scroll(window);
  }) as typeof window.scrollTo);
});
afterEach(() => vi.restoreAllMocks());

describe('an old /stable link', () => {
  it('keeps every choice in it, and leaves no spare Back press', async () => {
    serve();
    open('/world', '/stable?barn=mares&order=oldest&search=e#list');
    await shows(['Aster', 'Elm']);
    expect(seen.address).toBe('/?barn=mares&order=oldest&search=e');
    expect(seen.hash).toBe('#list');
    await go(-1);
    expect(screen.getByText('Elsewhere')).toBeInTheDocument();
  });

  it('works for a player who followed it, whoever played here before', async () => {
    sessionStorage.setItem('equoria:rosterOwner', 'playerB');
    serve({ user: player('playerB') });
    open('/world');
    await go('/stable?barn=mares');
    await shows(['Elm', 'Aster']);
  });

  it('gives the scroll place back to the player who left it, on Back', async () => {
    sessionStorage.setItem('equoria:rosterOwner', 'playerA');
    sessionStorage.setItem(
      'equoria:rosterPlace',
      JSON.stringify([{ entry: 'old', search: 'barn=mares', page: 1, scroll: 800 }])
    );
    serve();
    const state = { rosterOwner: 'playerA', rosterEntry: 'old' };
    open('/world', { pathname: '/stable', search: '?barn=mares', state }, '/world');
    await go(-1);
    await shows(['Elm', 'Aster']);
    await waitFor(() => expect(top).toBe(800));
  });

  it('gives back its own place on Back, not a newer visit with the same choices', async () => {
    sessionStorage.setItem('equoria:rosterOwner', 'playerA');
    sessionStorage.setItem(
      'equoria:rosterPlace',
      JSON.stringify([
        { entry: 'old', search: 'barn=mares', page: 1, scroll: 800 },
        { entry: 'newer', search: 'barn=mares', page: 1, scroll: 300 },
      ])
    );
    serve();
    const state = { rosterOwner: 'playerA', rosterEntry: 'old' };
    open('/world', { pathname: '/stable', search: '?barn=mares', state }, '/world');
    await go(-1);
    await shows(['Elm', 'Aster']);
    await waitFor(() => expect(top).toBeGreaterThan(0));
    expect(top).toBe(800);
  });

  it.each([
    ['with their mark on it', { rosterOwner: 'playerA' }],
    ['with no mark on it', null],
  ])('that another player left, %s, is the plain page on Back', async (_which, state) => {
    sessionStorage.setItem('equoria:rosterOwner', 'playerB');
    serve({ user: player('playerB') });
    open('/world', { pathname: '/stable', search: '?search=e&barn=mares', state }, '/world');
    await act(() => seen.queries.refetchQueries({ queryKey: ['profile'] }));
    await go(-1);
    await shows(everyone);
    expect(seen.address).toBe('/');
    expect(screen.getByRole('searchbox')).toHaveValue('');
    expect(openTab()).toHaveAccessibleName('All');
  });
});
