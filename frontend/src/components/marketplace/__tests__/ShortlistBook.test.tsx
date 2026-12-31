/** The opened shortlist: its button, its address and its pages (Equoria-aqxv4.7). */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import { address, answerShortlist, openCatalogPage } from './catalogPageHarness';
import { answerSearch, saleHorse } from './saleCatalogHarness';

const starred = Array.from({ length: 31 }, (_, at) =>
  saleHorse({ id: 200001 + at, name: `Starred ${at + 1}` })
);
const book = () => screen.getByRole('region', { name: 'Your shortlist' });
const shortlistButton = () => screen.getByRole('button', { name: /^Shortlist( · |$)/ });
const findBox = () => screen.getByRole('textbox', { name: 'Horse name or number' });

type User = ReturnType<typeof userEvent.setup>;

beforeEach(() => {
  answerSearch({ horses: [saleHorse({ name: 'Elegant Beauty' })], total: 200 });
  answerShortlist(starred);
});

describe('the shortlist', () => {
  it('opens over the results, turns a page, and closes back to the same search and page', async () => {
    const user = userEvent.setup();
    openCatalogPage('?atStud=0&page=3');
    await screen.findByRole('button', { name: 'Shortlist · 31' });
    expect(shortlistButton()).toHaveAttribute('aria-pressed', 'false');

    await user.click(shortlistButton());
    expect(await screen.findByText('Starred 1')).toBeInTheDocument();
    expect(shortlistButton()).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByText('Elegant Beauty')).not.toBeInTheDocument();
    expect(address()).toBe('?atStud=0&page=3&shortlist=1');

    await user.click(within(book()).getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('Starred 31')).toBeInTheDocument();
    expect(address()).toBe('?atStud=0&page=3&shortlist=2');

    await user.click(shortlistButton());
    expect(await screen.findByText('Elegant Beauty')).toBeInTheDocument();
    expect(address()).toBe('?atStud=0&page=3');
    expect(screen.getByRole('textbox', { name: 'Page' })).toHaveValue('3');
  });

  it('closes from inside the book too', async () => {
    const user = userEvent.setup();
    openCatalogPage('?shortlist=1');
    await screen.findByText('Starred 1');
    await user.click(screen.getByRole('button', { name: 'Close shortlist' }));
    expect(await screen.findByText('Elegant Beauty')).toBeInTheDocument();
    expect(address()).toBe('');
  });

  it('leaves the keyboard on the shortlist button when it is closed from inside', async () => {
    const user = userEvent.setup();
    openCatalogPage('?shortlist=1');
    await screen.findByText('Starred 1');
    screen.getByRole('button', { name: 'Close shortlist' }).focus();
    await user.keyboard('{Enter}');
    expect(await screen.findByText('Elegant Beauty')).toBeInTheDocument();
    expect(shortlistButton()).toHaveFocus();
  });

  /** Enter held down as a browser gives it: each repeat goes to what has the keyboard then. */
  function holdEnter(repeats: number) {
    for (let at = 0; at <= repeats; at += 1) {
      const button = document.activeElement!;
      if (fireEvent.keyDown(button, { key: 'Enter', repeat: at > 0 })) fireEvent.click(button);
    }
  }

  it.each([1, 2, 3])('stays closed when Enter is held on Close for %i repeats', async (repeats) => {
    openCatalogPage('?shortlist=1');
    await screen.findByText('Starred 1');
    screen.getByRole('button', { name: 'Close shortlist' }).focus();
    holdEnter(repeats);
    expect(await screen.findByText('Elegant Beauty')).toBeInTheDocument();
    expect(address()).toBe('');
    expect(shortlistButton()).toHaveFocus();
    // A new press opens it.
    holdEnter(0);
    expect(await screen.findByText('Starred 1')).toBeInTheDocument();
  });

  it('does not move the page to the shortlist button when it is closed', async () => {
    const user = userEvent.setup();
    openCatalogPage('?shortlist=1');
    await screen.findByText('Starred 1');
    const focus = vi.spyOn(shortlistButton(), 'focus');
    await user.click(screen.getByRole('button', { name: 'Close shortlist' }));
    expect(await screen.findByText('Elegant Beauty')).toBeInTheDocument();
    expect(shortlistButton()).toHaveFocus();
    expect(focus.mock.calls).toEqual([[{ preventScroll: true }]]);
  });

  it('leaves the keyboard at the results’ count where there is no shortlist button', async () => {
    const user = userEvent.setup();
    openCatalogPage('?shortlist=1', { hasShortlistButton: false });
    await screen.findByText('Starred 1');
    screen.getByRole('button', { name: 'Close shortlist' }).focus();
    await user.keyboard('{Enter}');
    expect(await screen.findByText('Elegant Beauty')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '200 horses' })).toHaveFocus();
  });

  it('announces its page buttons as its own, and the catalog’s as the catalog’s', async () => {
    const user = userEvent.setup();
    openCatalogPage('?shortlist=1');
    await screen.findByText('Starred 1');
    expect(screen.getByRole('navigation', { name: 'Pages of your shortlist' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Close shortlist' }));
    await screen.findByText('Elegant Beauty');
    expect(screen.getByRole('navigation', { name: 'Pages of the catalog' })).toBeInTheDocument();
  });

  it('shows a horse with both its terms, and one that is on no market', async () => {
    answerShortlist([
      saleHorse({ id: 1, sex: 'Stallion', stud: { mode: 'public', fee: 600 } }),
      saleHorse({ id: 2, sale: null }),
    ]);
    openCatalogPage('?atStud=0&shortlist=1');
    await screen.findByText('Unlisted');
    const [first, second] = within(screen.getByRole('list', { name: 'Horses' })).getAllByRole(
      'listitem'
    );
    expect(first).toHaveTextContent('3,250 EQ');
    expect(first).toHaveTextContent('Public stud · 600 EQ');
    expect(second).toHaveTextContent('Unlisted');
  });

  it.each<[string, (user: User) => Promise<void>, string]>([
    [
      'a choice',
      (user) => user.click(screen.getByRole('button', { name: 'For sale' })),
      '?atStud=0',
    ],
    [
      'the choice it was in already',
      (user) => user.click(screen.getByRole('button', { name: 'All offers' })),
      '',
    ],
    ['typed words', (user) => user.type(findBox(), 'Storm{Enter}'), '?find=Storm'],
  ])('is closed by %s, in one change of the address', async (_, change, after) => {
    const user = userEvent.setup();
    openCatalogPage('?shortlist=2');
    await screen.findByText('Starred 31');
    await change(user);
    expect(await screen.findByText('Elegant Beauty')).toBeInTheDocument();
    expect(address()).toBe(after);
  });

  it('stays open when the player only passes through a search box', async () => {
    const user = userEvent.setup();
    openCatalogPage('?find=Storm&shortlist=2');
    await screen.findByText('Starred 31');
    // A space is no other search.
    await user.type(findBox(), ' {Enter}');
    await user.tab();
    expect(address()).toBe('?find=Storm&shortlist=2');
  });

  it('keeps words typed a moment before it was opened', async () => {
    openCatalogPage();
    await screen.findByText('Elegant Beauty');
    // Pressed without leaving the box first, as Safari does.
    fireEvent.change(findBox(), { target: { value: 'Storm' } });
    fireEvent.click(shortlistButton());
    expect(await screen.findByText('Starred 1')).toBeInTheDocument();
    // Past the pause after which typed words are searched for.
    await new Promise((done) => setTimeout(done, 400));
    expect(address()).toBe('?find=Storm&shortlist=1');
  });

  it('steps back when the last horse of its last page loses its star, and keeps the keyboard', async () => {
    const user = userEvent.setup();
    openCatalogPage('?shortlist=2');
    await screen.findByText('Starred 31');
    await user.click(within(book()).getByRole('button', { name: 'Shortlist Starred 31' }));
    expect(await screen.findByText('Starred 1')).toBeInTheDocument();
    expect(address()).toBe('?shortlist=1');
    expect(await screen.findByRole('button', { name: 'Shortlist · 30' })).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: '30 horses' })).toHaveFocus();
  });

  it('says how to fill an empty one', async () => {
    answerShortlist([]);
    openCatalogPage('?shortlist=1');
    expect(await screen.findByText(/Press the star beside a horse/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '0 horses' })).toBeInTheDocument();
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
  });

  it('never calls a failed read empty, and Try again reads it at once', async () => {
    const user = userEvent.setup();
    server.use(
      http.get('*/api/v1/marketplace/shortlist', () =>
        HttpResponse.json({ success: false, message: 'down' }, { status: 500 })
      )
    );
    openCatalogPage('?shortlist=1');
    // At the first failure: the client goes on trying by itself for seven seconds.
    await user.click(await screen.findByRole('button', { name: 'Try again' }));
    const again = await screen.findByRole('button', { name: 'Try again' });
    expect(screen.queryByText(/Press the star beside a horse/)).not.toBeInTheDocument();
    expect(shortlistButton()).toHaveAccessibleName('Shortlist');
    answerShortlist(starred);
    await user.click(again);
    await waitFor(() => expect(screen.getByText('Starred 1')).toBeInTheDocument(), {
      timeout: 900,
    });
  });

  it('does not show the horses of one page under the failure of another', async () => {
    const user = userEvent.setup();
    openCatalogPage('?shortlist=1');
    await screen.findByText('Starred 1');
    server.use(
      http.get('*/api/v1/marketplace/shortlist', () =>
        HttpResponse.json({ success: false, message: 'down' }, { status: 500 })
      )
    );
    await user.click(within(book()).getByRole('button', { name: 'Next' }));
    expect(await screen.findByRole('button', { name: 'Try again' })).toBeInTheDocument();
    expect(screen.queryByText('Starred 1')).not.toBeInTheDocument();
  });

  it.each(['0', 'x', '-1', '1.5'])(
    'is not opened by an address with shortlist=%s',
    async (page) => {
      openCatalogPage(`?shortlist=${page}`);
      expect(await screen.findByText('Elegant Beauty')).toBeInTheDocument();
    }
  );
});
