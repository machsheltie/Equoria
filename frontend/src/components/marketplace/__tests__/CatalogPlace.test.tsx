/**
 * The Sale Catalog remembers its place: the page, the row, and how far the book and the
 * page were scrolled (Equoria-aqxv4.7).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { address, answerShortlist, openCatalogPage } from './catalogPageHarness';
import { answerSearch, saleHorse } from './saleCatalogHarness';

const row = (name: string) => screen.getByRole('button', { name: new RegExp(`^${name} `) });
const list = () => screen.getByRole('list', { name: 'Horses' });
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const follow = (name: string) => fireEvent.click(screen.getByRole('link', { name }));

/** Horses named by the page they are on. */
const answerPages = (held?: Promise<void>) =>
  answerSearch(async (query) => {
    await held;
    const page = query.get('page') ?? '1';
    return {
      horses: [1, 2, 3].map((at) =>
        saleHorse({ id: Number(page) * 1000 + at, name: `Page ${page} Horse ${at}` })
      ),
      total: 200,
    };
  });

/** Every read waits until the returned function is called. */
function holdPages() {
  let answer = () => {};
  answerPages(
    new Promise<void>((resolve) => {
      answer = resolve;
    })
  );
  return () => answer();
}

function scrollTo(listTop: number, pageTop: number) {
  list().scrollTop = listTop;
  fireEvent.scroll(list());
  window.scrollTo(0, pageTop);
}

const nextFrame = () => new Promise<void>((done) => requestAnimationFrame(() => done()));
/** Long enough for a place to be put back, had there been one. */
const twoFrames = () =>
  act(async () => {
    await nextFrame();
    await nextFrame();
  });

type Opened = ReturnType<typeof openCatalogPage>;

/** Page 2, its third horse in the ring, scrolled in the book and on the page. */
async function openWithPlace(query = '?atStud=0&page=2') {
  const opened = openCatalogPage(query);
  await screen.findByText('Page 2 Horse 3');
  await twoFrames();
  fireEvent.click(row('Page 2 Horse 3'));
  scrollTo(400, 120);
  return opened;
}

function goAway(opened: Opened) {
  follow('Horse details');
  expect(address()).toBe('away');
  opened.forgetScroll();
}

/** Back at the catalog, whose horses are still being read. */
async function waitForHorses() {
  const opened = await openWithPlace();
  goAway(opened);
  opened.client.removeQueries({ queryKey: ['marketplace'] });
  const answer = holdPages();
  press('Back');
  await twoFrames();
  return { opened, answer };
}

async function expectPlace() {
  await waitFor(() => expect(window.scrollY).toBe(120));
  expect(list().scrollTop).toBe(400);
  expect(row('Page 2 Horse 3')).toHaveAttribute('aria-current', 'true');
  expect(address()).toBe('?atStud=0&page=2');
}

beforeEach(() => {
  answerPages();
  answerShortlist(
    Array.from({ length: 31 }, (_, at) => saleHorse({ id: 200001 + at, name: `Starred ${at + 1}` }))
  );
});

describe('Back to the catalog', () => {
  it('shows the page, the row and the scroll at once when the horses are still known', async () => {
    const opened = await openWithPlace();
    goAway(opened);
    press('Back');
    expect(row('Page 2 Horse 3')).toBeInTheDocument();
    expect(list().scrollTop).toBe(400);
    await expectPlace();
  });

  it('still knows the place after a long stay on a horse’s page', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const opened = await openWithPlace();
      goAway(opened);
      await act(() => vi.advanceTimersByTimeAsync(6 * 60_000));
      press('Back');
      await screen.findByText('Page 2 Horse 3');
      await expectPlace();
    } finally {
      vi.useRealTimers();
    }
  });

  it.each<[string, () => void]>([
    ['the wheel', () => fireEvent.wheel(window)],
    ['a finger', () => fireEvent.touchMove(window)],
    ['a key', () => fireEvent.keyDown(document.body, { key: 'PageDown' })],
  ])('does not pull away a player who scrolled with %s while it was read', async (_, move) => {
    const opened = await openWithPlace();
    goAway(opened);
    opened.client.removeQueries({ queryKey: ['marketplace'] });
    const answer = holdPages();
    press('Back');
    await twoFrames();
    move();
    window.scrollTo(0, 50);
    opened.scrolledTo.mockClear();
    answer();
    await screen.findByText('Page 2 Horse 3');
    await twoFrames();
    expect(opened.scrolledTo).not.toHaveBeenCalled();
    expect(window.scrollY).toBe(50);
  });

  it.each<[string, () => void]>([
    ...['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].map(
      (key): [string, () => void] => [
        `the key "${key}"`,
        () => fireEvent.keyDown(document.body, { key }),
      ]
    ),
    [
      'a wheel that goes down and a little sideways',
      () => fireEvent.wheel(window, { deltaX: 5, deltaY: 60 }),
    ],
  ])('takes %s on the page for the player’s own scrolling', async (_, move) => {
    const { opened, answer } = await waitForHorses();
    move();
    window.scrollTo(0, 50);
    opened.scrolledTo.mockClear();
    answer();
    await screen.findByText('Page 2 Horse 3');
    await twoFrames();
    expect(opened.scrolledTo).not.toHaveBeenCalled();
    expect(window.scrollY).toBe(50);
  });

  it.each<[string, () => void]>([
    ['a sideways wheel', () => fireEvent.wheel(window, { deltaX: -60 })],
    ['a sideways wheel that trembles', () => fireEvent.wheel(window, { deltaX: -60, deltaY: 1 })],
    ['the key "a"', () => fireEvent.keyDown(document.body, { key: 'a' })],
    ['the Tab key', () => fireEvent.keyDown(document.body, { key: 'Tab' })],
    [
      'the End key in a box',
      () =>
        fireEvent.keyDown(screen.getByRole('textbox', { name: 'Horse name or number' }), {
          key: 'End',
        }),
    ],
    [
      'the Down key in a list',
      () => fireEvent.keyDown(screen.getByRole('combobox', { name: 'Sex' }), { key: 'ArrowDown' }),
    ],
    [
      'the space bar on a button',
      () => fireEvent.keyDown(screen.getByRole('button', { name: 'More filters' }), { key: ' ' }),
    ],
  ])('puts them back after %s, which does not scroll the page', async (_, happens) => {
    const { answer } = await waitForHorses();
    happens();
    answer();
    await screen.findByText('Page 2 Horse 3');
    await expectPlace();
  });

  it('puts them back once the horses are there, when they must be read again', async () => {
    const opened = await openWithPlace();
    goAway(opened);
    opened.client.removeQueries({ queryKey: ['marketplace'] });
    const answer = holdPages();
    press('Back');
    await twoFrames();
    expect(opened.scrolledTo).not.toHaveBeenCalled();
    answer();
    await screen.findByText('Page 2 Horse 3');
    await expectPlace();
  });

  it('keeps the place when the player goes away again before the horses came', async () => {
    const opened = await openWithPlace();
    goAway(opened);
    opened.client.removeQueries({ queryKey: ['marketplace'] });
    const answer = holdPages();
    press('Back');
    await twoFrames();
    // The short page that is still being read cannot be scrolled as far.
    fireEvent.scroll(window);
    goAway(opened);
    answer();
    press('Back');
    await screen.findByText('Page 2 Horse 3');
    await expectPlace();
  });

  it('keeps the place when the player goes away again in the moment it is put back', async () => {
    const opened = await openWithPlace();
    goAway(opened);
    press('Back');
    // The list is back already and says so; the page follows a frame later.
    fireEvent.scroll(list());
    goAway(opened);
    press('Back');
    await screen.findByText('Page 2 Horse 3');
    await expectPlace();
  });

  it('comes back to a page of the shortlist, and from there to the catalog’s own place', async () => {
    const opened = await openWithPlace();
    fireEvent.click(await screen.findByRole('button', { name: 'Shortlist · 31' }));
    await screen.findByText('Starred 1');
    press('Next');
    await screen.findByText('Starred 31');
    await twoFrames();
    scrollTo(30, 60);
    goAway(opened);
    press('Back');
    expect(await screen.findByText('Starred 31')).toBeInTheDocument();
    await waitFor(() => expect(window.scrollY).toBe(60));
    expect(list().scrollTop).toBe(30);

    press('Close shortlist');
    await screen.findByText('Page 2 Horse 3');
    await expectPlace();
  });

  it('starts a new search at the top, also one made before the horses came', async () => {
    const opened = await openWithPlace();
    goAway(opened);
    opened.client.removeQueries({ queryKey: ['marketplace'] });
    const answer = holdPages();
    press('Back');
    press('At stud');
    answer();
    await screen.findByText('Page 1 Horse 1');
    await twoFrames();
    expect(list().scrollTop).toBe(0);
    expect(opened.scrolledTo).not.toHaveBeenCalled();
  });

  it('knows nothing of the player before, once signing out has emptied the cache', async () => {
    const opened = await openWithPlace();
    goAway(opened);
    opened.client.clear();
    press('Back');
    await screen.findByText('Page 2 Horse 3');
    await twoFrames();
    expect(row('Page 2 Horse 3')).not.toHaveAttribute('aria-current');
    expect(list().scrollTop).toBe(0);
    expect(opened.scrolledTo).not.toHaveBeenCalled();
  });
});

describe('in the open catalog', () => {
  it('keeps the horse in the ring when the search changes', async () => {
    await openWithPlace();
    press('All offers');
    await screen.findByText('Page 1 Horse 1');
    expect(address()).toBe('');
    press('Next');
    await screen.findByText('Page 2 Horse 3');
    expect(row('Page 2 Horse 3')).toHaveAttribute('aria-current', 'true');
  });

  it('opens the shortlist at its top every time', async () => {
    await openWithPlace();
    fireEvent.click(await screen.findByRole('button', { name: 'Shortlist · 31' }));
    await screen.findByText('Starred 1');
    await twoFrames();
    scrollTo(300, 120);
    press('Close shortlist');
    await screen.findByText('Page 2 Horse 3');
    await twoFrames();
    press('Shortlist · 31');
    await screen.findByText('Starred 1');
    await twoFrames();
    expect(list().scrollTop).toBe(0);
  });

  it('the menu’s own link is a new visit', async () => {
    await openWithPlace('?page=2');
    follow('Marketplace in the menu');
    await screen.findByText('Page 1 Horse 1');
    press('Next');
    await screen.findByText('Page 2 Horse 3');
    expect(row('Page 2 Horse 3')).not.toHaveAttribute('aria-current');
    expect(list().scrollTop).toBe(0);
  });
});
