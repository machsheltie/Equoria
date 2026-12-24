/**
 * The horse page while there is no horse to show, when a read fails, and when one
 * horse, visit or player follows another (Equoria-mz0at.15).
 */
import { focusManager } from '@tanstack/react-query';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveRosterPlace } from '@/lib/rosterPlace';
import {
  asked,
  board,
  button,
  go,
  later,
  nameOnPlate,
  never,
  nowSays,
  open,
  readAgain,
  refuse,
  seen,
  serve,
  signsIn,
  sonata,
  stall,
  tab,
  thunder,
} from './horsePageHelpers';

let scrolledTo: number[] = [];
beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  scrolledTo = [];
  vi.spyOn(window, 'scrollTo').mockImplementation(((_left: number, top: number) => {
    scrolledTo.push(top);
  }) as typeof window.scrollTo);
});

const backLinks = () => screen.getAllByRole('link', { name: 'Back to Horse List' });
const failed = () => screen.findByRole('heading', { name: 'Error Loading Horse' });
const rename = async (words: string) => {
  fireEvent.click(button('Edit horse name'));
  await userEvent.clear(screen.getByLabelText('Horse name'));
  await userEvent.type(screen.getByLabelText('Horse name'), words);
};

describe('with no horse to show, the stall says so above the menu', () => {
  it('while she is read', async () => {
    serve({ '/horses/7': never });
    open();
    const loading = screen.getByLabelText('Loading horse details');
    expect(board()).toContainElement(loading);
    expect(stall()).toContainElement(board());
    expect(loading).not.toHaveTextContent(/^$/);
    expect(document.querySelector('.animate-pulse, [class*="skeleton"]')).toBeNull();
    expect(backLinks()).toHaveLength(1);
    expect(screen.queryByRole('tab')).toBeNull();
  });

  it('while the visitor read is on its way', async () => {
    serve({ '/horses/99/visit': never });
    open('/horses/99');
    await waitFor(() => expect(asked).toContain('GET /horses/99/visit'));
    expect(screen.getByLabelText('Loading horse details')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('when she cannot be read: today’s words, Retry, and one way back to the remembered place', async () => {
    saveRosterPlace({ search: 'barn=mares', page: 3, scroll: 640 });
    serve({ '/horses/7': refuse(500, 'RAW-SERVER-TEXT') });
    open();
    const heading = await failed();
    const alert = screen.getByRole('alert');
    expect(board()).toContainElement(alert);
    expect(alert).toContainElement(heading);
    expect(alert).toHaveTextContent(
      'An error occurred while loading the horse details. Please try again.'
    );
    expect(document.body).not.toHaveTextContent('RAW-SERVER-TEXT');
    // Nothing else had the focus.
    expect(heading).toHaveFocus();
    expect(backLinks()).toHaveLength(1);
    expect(stall()).toContainElement(backLinks()[0]);
    fireEvent.click(backLinks()[0]);
    expect(seen.address).toBe('/stable?barn=mares');
    expect(seen.state).toMatchObject({ rosterReturn: true });
  });

  it('when there is no such horse: no Retry', async () => {
    serve({ '/horses/99/visit': refuse(404, 'Horse not found') });
    open('/horses/99');
    expect(await screen.findByRole('heading', { name: 'Horse Not Found' })).toBeInTheDocument();
    expect(board()).toHaveTextContent(
      'The horse you are looking for does not exist or has been removed.'
    );
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
    expect(backLinks()).toHaveLength(1);
  });

  it('leaves the focus where the player has it', async () => {
    const horse = later();
    serve({ '/horses/7': horse.answer });
    open();
    backLinks()[0].focus();
    nowSays({ '/horses/7': refuse(500) });
    await act(async () => void seen.queries.cancelQueries());
    await readAgain('horses');
    await failed();
    expect(backLinks()[0]).toHaveFocus();
  });
});

describe('Retry', () => {
  it('leaves with its message, and the focus stays on the board, then goes to the page', async () => {
    serve({ '/horses/7': refuse(500) });
    open();
    await failed();
    const horse = later();
    nowSays({ '/horses/7': horse.answer });
    const retry = button('Retry');
    retry.focus();
    fireEvent.click(retry);
    expect(await screen.findByLabelText('Loading horse details')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(board()).toContainElement(document.activeElement as HTMLElement);
    await horse.come(thunder);
    await nameOnPlate('Thunder');
    expect(document.body).not.toHaveFocus();
  });

  it('asks the visitor read again when that is what failed', async () => {
    serve({ '/horses/99/visit': refuse(500) });
    open('/horses/99');
    await failed();
    const own = () => asked.filter((each) => each === 'GET /horses/99').length;
    const before = own();
    nowSays({ '/horses/99/visit': sonata });
    fireEvent.click(button('Retry'));
    await nameOnPlate('Moonrise Sonata');
    expect(own()).toBe(before);
  });

  it('a visit that says the horse is her own is an error, and Retry opens it as her own', async () => {
    serve({ '/horses/99/visit': { ...sonata, isOwn: true } });
    open('/horses/99');
    await failed();
    expect(screen.queryByText('Moonrise Sonata')).toBeNull();
    nowSays({ '/horses/99': { ...thunder, id: 99, name: 'Moonrise Sonata' } });
    fireEvent.click(button('Retry'));
    await nameOnPlate('Moonrise Sonata');
    expect(screen.getByTestId('horse-action-bar')).toBeInTheDocument();
  });
});

describe('a later read', () => {
  it('that fails keeps the page and a half-typed name', async () => {
    serve();
    open();
    await nameOnPlate('Thunder');
    await rename('Moonfl');
    nowSays({ '/horses/7': refuse(500) });
    await readAgain('horses');
    expect(seen.queries.getQueryState(['horses', 7])?.status).toBe('error');
    expect(screen.getByLabelText('Horse name')).toHaveValue('Moonfl');
    expect(screen.queryByText('Error Loading Horse')).toBeNull();
    expect(screen.getByRole('tablist')).toBeInTheDocument();
  });

  it('that fails keeps a visitor’s page too', async () => {
    serve();
    open('/horses/99');
    await nameOnPlate('Moonrise Sonata');
    nowSays({ '/horses/99/visit': refuse(500) });
    await readAgain();
    expect(screen.getByRole('heading', { level: 1, name: 'Moonrise Sonata' })).toBeInTheDocument();
  });

  it('that says the horse is gone takes the page away', async () => {
    serve();
    open();
    await nameOnPlate('Thunder');
    nowSays({ '/horses/7': refuse(404, 'Horse not found') });
    await readAgain('horses');
    expect(await screen.findByRole('heading', { name: 'Horse Not Found' })).toBeInTheDocument();
  });

  it('that says she has been sold opens her as a visitor sees her', async () => {
    serve();
    open();
    await nameOnPlate('Thunder');
    nowSays({
      '/horses/7': refuse(404, 'Horse not found'),
      '/horses/7/visit': { ...sonata, id: 7, name: 'Thunder' },
    });
    await readAgain('horses');
    expect(await screen.findByTestId('horse-owner-line')).toHaveTextContent('Alder Hollow');
    expect(screen.queryByTestId('horse-action-bar')).toBeNull();
  });
});

describe('back to the browser tab on another player’s horse', () => {
  const standing = { ...sonata, stud: { mode: 'public', fee: 500 } };
  const comesBack = () =>
    act(async () => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
      await new Promise((drawn) => setTimeout(drawn, 20));
    });
  const ownReads = () => asked.filter((each) => each === 'GET /horses/99').length;
  const opensHisPicker = async () => {
    serve({ '/horses/99/visit': standing, '/horses': [] });
    open('/horses/99?tab=stud-sale');
    await nameOnPlate('Moonrise Sonata');
    fireEvent.click(await screen.findByRole('button', { name: /^Breed to Moonrise Sonata/ }));
    expect(await screen.findByText('You have no mares in your stable yet.')).toBeInTheDocument();
  };
  const stillOpen = () => {
    expect(screen.queryByLabelText('Loading horse details')).toBeNull();
    expect(screen.queryByText('Error Loading Horse')).toBeNull();
    expect(screen.getByText('You have no mares in your stable yet.')).toBeInTheDocument();
    expect(screen.getByTestId('horse-owner-line')).toHaveTextContent('Alder Hollow');
  };
  afterEach(() => focusManager.setFocused(undefined));

  it('keeps the page and the open picker while the player’s own read is asked again', async () => {
    await opensHisPicker();
    const own = later();
    nowSays({ '/horses/99': own.answer });
    const before = ownReads();
    await comesBack();
    expect(ownReads()).toBe(before + 1);
    stillOpen();
    await own.come({ ...thunder, id: 99, name: 'Moonrise Sonata' });
    // She has bought him meanwhile.
    expect(await screen.findByTestId('horse-action-bar')).toBeInTheDocument();
    expect(screen.queryByTestId('horse-owner-line')).toBeNull();
  });

  it.each([404, 500])('keeps them when that read ends in %i', async (status) => {
    await opensHisPicker();
    nowSays({ '/horses/99': refuse(status, 'Horse not found') });
    await comesBack();
    await waitFor(() => expect(seen.queries.isFetching()).toBe(0));
    expect(seen.queries.getQueryState(['horses', 99])?.status).toBe('error');
    stillOpen();
  });

  it('still says a horse is gone when the visitor read said so', async () => {
    serve();
    open('/horses/99');
    await nameOnPlate('Moonrise Sonata');
    nowSays({ '/horses/99/visit': refuse(404, 'Horse not found') });
    await readAgain('horses');
    expect(await screen.findByRole('heading', { name: 'Horse Not Found' })).toBeInTheDocument();
    nowSays({ '/horses/99': never });
    await comesBack();
    expect(screen.queryByRole('heading', { level: 1, name: 'Moonrise Sonata' })).toBeNull();
  });
});

describe('another horse, or another player', () => {
  it('finds no half-typed name, refusal or window of the horse before', async () => {
    serve();
    open();
    await nameOnPlate('Thunder');
    fireEvent.click(screen.getByTestId('action-feed'));
    await within(screen.getByTestId('stall-action-notes')).findByRole('alert');
    fireEvent.click(screen.getByTestId('action-list-for-sale'));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    await rename('Moonfl');
    await go('/horses/8');
    await nameOnPlate('Willow');
    expect(screen.queryByLabelText('Horse name')).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('signing in finds no name or window of the first player', async () => {
    serve();
    open();
    await nameOnPlate('Thunder');
    fireEvent.click(screen.getByTestId('action-list-for-sale'));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    await rename('Moonfl');
    signsIn('playerB');
    nowSays({ '/riders/user/playerB': [] });
    await readAgain('profile');
    await waitFor(() => expect(asked).toContain('GET /riders/user/playerB'));
    expect(screen.queryByLabelText('Horse name')).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('where the page starts', () => {
  it('at the top on a new visit; a tab, or the horse read again, does not move it', async () => {
    serve();
    open('/somewhere');
    await go('/horses/7');
    await nameOnPlate('Thunder');
    expect(scrolledTo).toEqual([0]);
    await userEvent.click(tab('Pedigree'));
    await readAgain('horses');
    expect(scrolledTo).toEqual([0]);
    fireEvent.click(button('View Parents'));
    await nameOnPlate('Midnight Ledger');
    expect(scrolledTo).toEqual([0, 0]);
  });

  it('where it was left on Back, and where #care says', async () => {
    serve();
    open('/horses/7', '/somewhere');
    await go('/horses/8#care');
    await nameOnPlate('Willow');
    expect(scrolledTo).toEqual([]);
    await go(-2);
    await nameOnPlate('Thunder');
    expect(scrolledTo).toEqual([]);
  });
});
