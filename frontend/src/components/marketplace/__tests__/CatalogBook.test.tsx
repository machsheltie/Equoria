/** The Sale Catalog's book: its rows, its pages, and what it says when it has none (Equoria-aqxv4.5). */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { onlineManager } from '@tanstack/react-query';
import { server } from '@/test/msw/server';
import { answerSearch, asked, lastAsked, openCatalog, saleHorse } from './saleCatalogHarness';

const address = () => screen.getByTestId('address').textContent;
const pageBox = () => screen.getByRole('textbox', { name: 'Page' });
const rowOf = async (name: string) =>
  (await screen.findByRole('button', { name: new RegExp(`^${name}`) })).closest('li')!;

const stallion = saleHorse({
  id: 100002,
  name: 'Midnight Sovereign',
  sex: 'Stallion',
  sale: { price: 4700 },
  stud: { mode: 'private', fee: 500 },
});

describe('a row', () => {
  it('shows the horse, its facts, its seller and its price', async () => {
    answerSearch({ horses: [saleHorse({ name: 'Elegant Beauty' })] });
    openCatalog();
    const row = await rowOf('Elegant Beauty');
    expect(row).toHaveTextContent('American Saddlebred · 7 yr · Mare');
    expect(row).toHaveTextContent('Red Chestnut');
    expect(row).toHaveTextContent('Alder Hollow');
    expect(row).toHaveTextContent('3,250 EQ');
    expect(row.querySelector('img')).toHaveAttribute(
      'src',
      '/images/breeds/american_saddlebred/redchestnut.webp'
    );
  });

  it('shows the number of a horse with no painting, and of one whose painting fails', async () => {
    answerSearch({
      horses: [
        saleHorse({ id: 100004, name: 'Bold Heritage', breed: 'Standardbred', imageUrl: null }),
        saleHorse({ id: 100005, name: 'Ivory Lullaby' }),
      ],
    });
    openCatalog();
    const unpainted = await rowOf('Bold Heritage');
    expect(unpainted.querySelector('img')).toBeNull();
    expect(unpainted).toHaveTextContent('№ 100004');

    const failing = await rowOf('Ivory Lullaby');
    fireEvent.error(failing.querySelector('img')!);
    expect(failing.querySelector('img')).toBeNull();
    expect(failing).toHaveTextContent('№ 100005');
  });

  it.each([
    ['', ['4,700 EQ', 'Private stud · 500 EQ']],
    ['?atStud=0', ['4,700 EQ']],
    ['?forSale=0', ['Private stud · 500 EQ']],
    ['?forSale=0&atStud=0', ['4,700 EQ', 'Private stud · 500 EQ']],
  ])('shows the terms of the choice in "%s"', async (query, terms) => {
    answerSearch({ horses: [stallion] });
    openCatalog(query);
    const row = await rowOf('Midnight Sovereign');
    for (const each of ['4,700 EQ', 'Private stud · 500 EQ']) {
      if (terms.includes(each)) expect(row).toHaveTextContent(each);
      else expect(row).not.toHaveTextContent(each);
    }
  });

  it('marks the player’s own horse in place of a price, without a star, and says "Unlisted"', async () => {
    answerSearch({
      horses: [
        saleHorse({ id: 1, name: 'My Own', isOwnHorse: true }),
        saleHorse({ id: 2, name: 'Not Listed', sale: null }),
      ],
    });
    openCatalog('?forSale=0&atStud=0');
    const own = await rowOf('My Own');
    expect(own).toHaveTextContent('Your horse');
    expect(own).not.toHaveTextContent('EQ');
    expect(within(own).getAllByRole('button')).toHaveLength(1);
    expect(await rowOf('Not Listed')).toHaveTextContent('Unlisted');
  });

  it('says what is not known instead of leaving it out', async () => {
    answerSearch({ horses: [saleHorse({ name: 'Foundling', age: null, color: null })] });
    openCatalog();
    const row = await rowOf('Foundling');
    expect(row).toHaveTextContent('Age unknown');
    expect(row).toHaveTextContent('Color unknown');
  });

  it('is chosen with the keyboard, and its star is a button of its own', async () => {
    const user = userEvent.setup();
    answerSearch({
      horses: [saleHorse({ id: 1, name: 'First' }), saleHorse({ id: 2, name: 'Second' })],
    });
    openCatalog();
    const second = within(await rowOf('Second'));
    const choose = second.getByRole('button', { name: /^Second/ });
    choose.focus();
    await user.keyboard('{Enter}');
    expect(choose).toHaveAttribute('aria-current', 'true');
    expect(
      within(await rowOf('First')).getByRole('button', { name: /^First/ })
    ).not.toHaveAttribute('aria-current');

    await user.tab();
    const star = second.getByRole('button', { name: 'Shortlist Second' });
    expect(star).toHaveFocus();
    expect(choose).not.toContainElement(star);
    await user.keyboard('{Enter}');
    expect(star).toHaveAttribute('aria-pressed', 'true');
  });
});

describe('the pages', () => {
  it('turns with Next and Prev, and stops at both ends', async () => {
    const user = userEvent.setup();
    answerSearch({ total: 61 });
    openCatalog();
    expect(await screen.findByRole('heading', { name: '61 horses' })).toBeInTheDocument();
    const prev = screen.getByRole('button', { name: 'Prev' });
    const next = screen.getByRole('button', { name: 'Next' });
    expect(prev).toHaveAttribute('aria-disabled', 'true');
    await user.click(prev);
    expect(address()).toBe('');

    await user.click(next);
    expect(address()).toBe('?page=2');
    await waitFor(() => expect(lastAsked().get('page')).toBe('2'));
    await user.click(next);
    expect(address()).toBe('?page=3');
    // Still under the keyboard, though there is nothing after it.
    expect(next).toHaveFocus();
    expect(next).toHaveAttribute('aria-disabled', 'true');
    await user.click(next);
    expect(address()).toBe('?page=3');
  });

  it('goes to the page typed, kept between 1 and the last', async () => {
    const user = userEvent.setup();
    answerSearch({ total: 185389 });
    openCatalog();
    expect(await screen.findByText('of 6,180')).toBeInTheDocument();

    await user.clear(pageBox());
    await user.type(pageBox(), '3000{Enter}');
    expect(address()).toBe('?page=3000');
    await user.clear(pageBox());
    await user.type(pageBox(), '99999');
    await user.click(screen.getByRole('button', { name: 'Go' }));
    expect(address()).toBe('?page=6180');
    expect(pageBox()).toHaveValue('6180');
    await user.clear(pageBox());
    await user.type(pageBox(), '0{Enter}');
    expect(address()).toBe('');
    expect(pageBox()).toHaveValue('1');
    await user.clear(pageBox());
    await user.type(pageBox(), '{Enter}');
    expect(pageBox()).toHaveValue('1');
  });

  it('opens the last page when the address asks for one past it', async () => {
    answerSearch((query) => ({
      total: 61,
      horses: Number(query.get('page')) > 3 ? [] : [saleHorse({ name: 'Last One' })],
    }));
    openCatalog('?page=9');
    await rowOf('Last One');
    expect(address()).toBe('?page=3');
    expect(screen.queryByText(/No horses match/)).not.toBeInTheDocument();
  });

  it('keeps the page before in the book, marked busy, until the next is read', async () => {
    const user = userEvent.setup();
    let release = () => undefined as void;
    answerSearch({ horses: [saleHorse({ name: 'Page One' })], total: 60 });
    openCatalog();
    const row = await rowOf('Page One');
    server.use(
      http.get('*/api/v1/marketplace/search', async () => {
        await new Promise<void>((resolve) => (release = resolve));
        return HttpResponse.json({
          success: true,
          data: {
            horses: [saleHorse({ id: 9, name: 'Page Two' })],
            pagination: { page: 2, limit: 30, total: 60, totalPages: 2 },
          },
        });
      })
    );
    const list = row.closest('ul')!;
    list.scrollTop = 500;
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(row).toBeInTheDocument();
    expect(list).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByRole('heading', { name: '60 horses' })).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByRole('status')).toHaveTextContent('Looking for horses…');
    await waitFor(() => {
      release();
      expect(screen.getByRole('button', { name: /^Page Two/ })).toBeInTheDocument();
    });
    expect(screen.getByRole('list', { name: 'Horses' })).toHaveAttribute('aria-busy', 'false');
    expect(screen.getByRole('list', { name: 'Horses' }).scrollTop).toBe(0);
    expect(screen.getByRole('status')).toHaveTextContent('60 horses, page 2 of 2');
  });
});

describe('a slow new search', () => {
  it('marks the count of the search before busy, as its horses are', async () => {
    let answer = () => undefined as void;
    const answered = new Promise<void>((resolve) => (answer = resolve));
    answerSearch(async (query) => {
      if (query.get('sort') !== 'priceAsc') return { total: 185389 };
      await answered;
      return { total: 12 };
    });
    openCatalog();
    const count = await screen.findByRole('heading', { name: '185,389 horses' });
    expect(count).toHaveAttribute('aria-busy', 'false');
    fireEvent.change(screen.getByRole('combobox', { name: 'Order' }), {
      target: { value: 'priceAsc' },
    });
    await waitFor(() => expect(count).toHaveAttribute('aria-busy', 'true'));
    expect(screen.getByRole('list', { name: 'Horses' })).toHaveAttribute('aria-busy', 'true');
    answer();
    await waitFor(() => expect(count).toHaveTextContent('12 horses'));
    expect(count).toHaveAttribute('aria-busy', 'false');
  });

  it('keeps the page controls waiting until the horses of the new search have arrived', async () => {
    const user = userEvent.setup();
    let answer = () => undefined as void;
    const answered = new Promise<void>((resolve) => (answer = resolve));
    answerSearch(async (query) => {
      if (query.get('sort') !== 'priceAsc') return { total: 185389 };
      await answered;
      return { total: 90 };
    });
    openCatalog();
    await screen.findByRole('heading', { name: '185,389 horses' });
    const next = screen.getByRole('button', { name: 'Next' });
    const go = screen.getByRole('button', { name: 'Go' });
    fireEvent.change(screen.getByRole('combobox', { name: 'Order' }), {
      target: { value: 'priceAsc' },
    });
    await waitFor(() => expect(lastAsked().get('sort')).toBe('priceAsc'));

    await user.click(next);
    expect(address()).toBe('?sort=priceAsc');
    expect(next).toHaveFocus();
    for (const name of ['Prev', 'Next', 'Go']) {
      expect(screen.getByRole('button', { name })).toHaveAttribute('aria-disabled', 'true');
    }
    expect(screen.getByText('of 6,180')).toHaveAttribute('aria-busy', 'true');
    await user.clear(pageBox());
    await user.type(pageBox(), '7{Enter}');
    await user.click(go);
    expect(address()).toBe('?sort=priceAsc');
    // What was typed waits in the box with the keyboard's place.
    expect(pageBox()).toHaveValue('7');

    answer();
    await waitFor(() => expect(next).toHaveAttribute('aria-disabled', 'false'));
    expect(go).toHaveAttribute('aria-disabled', 'false');
    expect(screen.getByText('of 3')).toHaveAttribute('aria-busy', 'false');
    // A page of the search before is no page of this one.
    expect(pageBox()).toHaveValue('1');
    await user.click(next);
    expect(address()).toBe('?sort=priceAsc&page=2');
  });

  it('turns page after page of one search without waiting for the horses', async () => {
    const user = userEvent.setup();
    answerSearch(async (query) => {
      if ((query.get('page') ?? '1') !== '1') await new Promise<void>(() => undefined);
      return { total: 185389 };
    });
    openCatalog();
    await screen.findByRole('heading', { name: '185,389 horses' });
    const next = screen.getByRole('button', { name: 'Next' });
    await user.click(next);
    await user.click(next);
    expect(address()).toBe('?page=3');
    expect(next).toHaveAttribute('aria-disabled', 'false');
    expect(screen.getByText('of 6,180')).toHaveAttribute('aria-busy', 'false');
  });
});

describe('a new search', () => {
  /** The first read answers at once; every later one waits for `answer`. */
  const holdLaterReads = () => {
    let answer = () => undefined as void;
    const answered = new Promise<void>((resolve) => (answer = resolve));
    answerSearch(async () => {
      if (asked.length > 1) await answered;
      return { total: 185389 };
    });
    return () => answer();
  };
  const horses = () => screen.getByRole('list', { name: 'Horses' });

  type User = ReturnType<typeof userEvent.setup>;
  it.each<[string, string, (user: User) => Promise<void>]>([
    [
      'another order',
      '',
      (user) => user.selectOptions(screen.getByRole('combobox', { name: 'Order' }), 'priceAsc'),
    ],
    [
      'Clear',
      '?sort=priceAsc',
      (user) => user.click(screen.getByRole('button', { name: 'Clear' })),
    ],
    ['a choice', '', (user) => user.click(screen.getByRole('button', { name: 'For sale' }))],
    [
      'a filter taken away',
      '?minAge=3',
      (user) => user.click(screen.getByRole('button', { name: 'Remove Age from 3' })),
    ],
    [
      'typed words',
      '',
      (user) =>
        user.type(screen.getByRole('textbox', { name: 'Horse name or number' }), 'Storm{Enter}'),
    ],
  ])('opens at the top of the list after %s', async (_, query, change) => {
    const user = userEvent.setup();
    const answer = holdLaterReads();
    openCatalog(query);
    await screen.findByRole('heading', { name: '185,389 horses' });
    const list = horses();
    list.scrollTop = 500;
    await change(user);
    await waitFor(() => expect(list).toHaveAttribute('aria-busy', 'true'));
    // The horses on their way out stay where the player left them.
    expect(list.scrollTop).toBe(500);
    const held = document.activeElement;
    answer();
    await waitFor(() => expect(list).toHaveAttribute('aria-busy', 'false'));
    expect(horses().scrollTop).toBe(0);
    expect(document.activeElement).toBe(held);
  });

  it('opens at the top of the list also when its horses were read before', async () => {
    const user = userEvent.setup();
    answerSearch({ total: 185389 });
    openCatalog('', { retry: false, staleTime: 60_000 });
    await screen.findByRole('heading', { name: '185,389 horses' });
    const order = screen.getByRole('combobox', { name: 'Order' });
    await user.selectOptions(order, 'priceAsc');
    await waitFor(() => expect(horses()).toHaveAttribute('aria-busy', 'false'));
    horses().scrollTop = 500;
    await user.selectOptions(order, 'newest');
    await waitFor(() => expect(horses().scrollTop).toBe(0));
    expect(asked).toHaveLength(2);
  });

  it('does not move the page for a turn that was left for another search', async () => {
    const user = userEvent.setup();
    const answer = holdLaterReads();
    openCatalog();
    // As on a phone, where the page itself has scrolled past the top of the book.
    const heading = await screen.findByRole('heading', { name: '185,389 horses' });
    heading.getBoundingClientRect = () => ({ top: -400 }) as DOMRect;
    const scrollToHeading = vi.fn();
    heading.scrollIntoView = scrollToHeading;

    await user.click(screen.getByRole('button', { name: 'Next' }));
    await user.selectOptions(screen.getByRole('combobox', { name: 'Order' }), 'priceAsc');
    answer();
    await waitFor(() => expect(horses()).toHaveAttribute('aria-busy', 'false'));
    expect(scrollToHeading).not.toHaveBeenCalled();

    // A turn inside the search still goes to the top of the book.
    await user.click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() => expect(scrollToHeading).toHaveBeenCalledTimes(1));
  });

  it('forgets a page number typed and not sent for the search before', async () => {
    const user = userEvent.setup();
    answerSearch({ total: 185389 });
    openCatalog();
    await screen.findByRole('heading', { name: '185,389 horses' });
    await user.clear(pageBox());
    await user.type(pageBox(), '7');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Order' }), 'priceAsc');
    await waitFor(() => expect(pageBox()).toHaveValue('1'));
  });
});

describe('the order', () => {
  it('is sent to the server and starts at page 1', async () => {
    const user = userEvent.setup();
    answerSearch({ total: 200 });
    openCatalog('?page=3');
    const order = screen.getByRole('combobox', { name: 'Order' });
    expect(
      within(order)
        .getAllByRole('option')
        .map((each) => each.textContent)
    ).toEqual(['Newest first', 'Lowest first', 'Highest first', 'Youngest first']);
    await user.selectOptions(order, 'Lowest first');
    expect(address()).toBe('?sort=priceAsc');
    await waitFor(() => expect(lastAsked().get('sort')).toBe('priceAsc'));
  });
});

describe('with no connection', () => {
  const loseConnection = () => {
    onlineManager.setOnline(false);
    server.use(
      http.get('*/api/v1/marketplace/search', () => HttpResponse.error()),
      http.get('*/api/v1/breeds', () => HttpResponse.error()),
      http.get('*/api/v1/marketplace/colors', () => HttpResponse.error())
    );
  };
  const findTrouble = async () => {
    const title = await screen.findByRole('heading', { name: 'Connection problem' });
    const trouble = title.closest<HTMLElement>('[role="alert"]')!;
    expect(trouble).toHaveTextContent(/Check your connection and try again/);
    return trouble;
  };
  afterEach(() => onlineManager.setOnline(true));

  it('says so when the book is opened, and Try again reads it', async () => {
    const user = userEvent.setup();
    loseConnection();
    openCatalog();
    const trouble = await findTrouble();
    expect(screen.getByRole('status')).not.toHaveTextContent('Looking for horses');
    expect(await screen.findByText(/The breeds could not be read/)).toBeInTheDocument();

    answerSearch({ horses: [saleHorse({ name: 'Elegant Beauty' })] });
    await user.click(within(trouble).getByRole('button', { name: 'Try again' }));
    await rowOf('Elegant Beauty');
  });

  // As the app does: a connection error is tried again a few times, over seconds.
  const appRetries = { retry: 3, retryDelay: 60_000 };
  const again = () => screen.findByRole('button', { name: 'Try again' });

  it('Try again reads the book at once, though the next try by itself is far off', async () => {
    const user = userEvent.setup();
    loseConnection();
    openCatalog('', appRetries);
    await findTrouble();
    answerSearch({ horses: [saleHorse({ name: 'Elegant Beauty' })] });
    await user.click(await again());
    await rowOf('Elegant Beauty');
    expect(asked).toHaveLength(1);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it.each([
    ['while it still tries', appRetries],
    ['after the last try', { retry: false }],
  ])('keeps the keyboard in the book when Next fails, %s', async (_, queries) => {
    const user = userEvent.setup();
    answerSearch({ horses: [saleHorse({ name: 'Page One' })], total: 90 });
    openCatalog('', queries);
    await rowOf('Page One');
    loseConnection();
    screen.getByRole('button', { name: 'Next' }).focus();
    await user.keyboard('{Enter}');
    await findTrouble();
    expect(await again()).toHaveFocus();

    // Still no connection: the keyboard comes back to the button.
    await user.keyboard('{Enter}');
    await waitFor(async () => expect(await again()).toHaveFocus());

    answerSearch({ horses: [saleHorse({ name: 'Page Two' })], total: 90 });
    await user.keyboard('{Enter}');
    await rowOf('Page Two');
    expect(screen.getByRole('heading', { name: '90 horses' })).toHaveFocus();
  });

  it('does not take the keyboard from a player who is elsewhere', async () => {
    answerSearch({ horses: [saleHorse({ name: 'Page One' })], total: 90 });
    openCatalog();
    await rowOf('Page One');
    loseConnection();
    const order = screen.getByRole('combobox', { name: 'Order' });
    order.focus();
    fireEvent.change(order, { target: { value: 'priceAsc' } });
    await findTrouble();
    expect(order).toHaveFocus();
    act(() => order.blur());
    fireEvent.click(await again());
    await findTrouble();
    expect(document.body).toHaveFocus();
  });

  it('says that the coat colors could not be read', async () => {
    const user = userEvent.setup();
    loseConnection();
    openCatalog();
    await user.click(screen.getByRole('button', { name: 'More filters' }));
    expect(await screen.findByText(/The coat colors could not be read/)).toBeInTheDocument();
  });

  it('reads the book and the lists by itself when the connection is back', async () => {
    loseConnection();
    openCatalog();
    await findTrouble();
    await screen.findByText(/The breeds could not be read/);
    answerSearch({ horses: [saleHorse({ name: 'Elegant Beauty' })] });
    act(() => onlineManager.setOnline(true));
    await rowOf('Elegant Beauty');
    expect(await screen.findByRole('option', { name: 'Arabian' })).toBeInTheDocument();
  });

  it.each([
    ['the next page', () => fireEvent.click(screen.getByRole('button', { name: 'Next' }))],
    [
      'another search',
      () =>
        fireEvent.change(screen.getByRole('combobox', { name: 'Order' }), {
          target: { value: 'priceAsc' },
        }),
    ],
  ])('never leaves the old horses under %s, even while it still tries', async (_, turn) => {
    answerSearch({ horses: [saleHorse({ name: 'Page One' })], total: 90 });
    // As the app does: a connection error is tried again a few times, over seconds.
    openCatalog('', { retry: 3, retryDelay: 60_000 });
    await rowOf('Page One');
    loseConnection();
    turn();
    await findTrouble();
    expect(screen.queryByRole('button', { name: /^Page One/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: '90 horses' })).not.toBeInTheDocument();
  });

  it('keeps a page that was read when only a new look at it fails', async () => {
    answerSearch({ horses: [saleHorse({ name: 'Page One' })], total: 90 });
    const { client } = openCatalog();
    await rowOf('Page One');
    loseConnection();
    void client.invalidateQueries({ queryKey: ['marketplace'] });
    await findTrouble();
    expect(screen.getByRole('button', { name: /^Page One/ })).toBeInTheDocument();
  });
});

describe('a book with no horses', () => {
  it('says none match, and draws no pages', async () => {
    answerSearch({ horses: [], total: 0 });
    openCatalog('?find=nonexistent');
    expect(
      await screen.findByText('No horses match. Change a filter or clear the search.')
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '0 horses' })).toBeInTheDocument();
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
  });

  it('says what to do about a search the server refuses, in words that are true', async () => {
    const user = userEvent.setup();
    answerSearch({ horses: [saleHorse({ name: 'Elegant Beauty' })] });
    server.use(
      http.get(
        '*/api/v1/marketplace/search',
        () => HttpResponse.json({ success: false, message: 'secret detail' }, { status: 400 }),
        { once: true }
      )
    );
    openCatalog('?minAge=99999');
    const trouble = await screen.findByRole('alert');
    expect(trouble).toHaveTextContent('Change a filter or clear the search.');
    expect(trouble).not.toHaveTextContent(/highlighted|check your input|secret detail/i);
    await user.click(screen.getByRole('button', { name: 'Clear' }));
    await rowOf('Elegant Beauty');
  });

  it('never calls a failed search empty, and reads it again', async () => {
    const user = userEvent.setup();
    answerSearch({ horses: [saleHorse({ name: 'Elegant Beauty' })] });
    server.use(
      http.get(
        '*/api/v1/marketplace/search',
        () => HttpResponse.json({ success: false, message: 'secret detail' }, { status: 500 }),
        { once: true }
      )
    );
    openCatalog();
    expect(screen.getByRole('status')).toHaveTextContent('Looking for horses');
    const trouble = await screen.findByRole('alert');
    expect(trouble).not.toHaveTextContent('secret detail');
    expect(screen.queryByText(/No horses match/)).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /^\d/ })).not.toBeInTheDocument();
    await user.click(within(trouble).getByRole('button', { name: 'Try again' }));
    await rowOf('Elegant Beauty');
  });
});
