/** The Sale Catalog's four choices, search strip, chips and More filters (Equoria-aqxv4.5). */
import { beforeEach, describe, expect, it } from 'vitest';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import { answerSearch, asked, lastAsked, openCatalog } from './saleCatalogHarness';

const address = () => screen.getByTestId('address').textContent;
const findBox = () => screen.getByRole('textbox', { name: 'Horse name or number' });
const breedList = () => screen.getByRole('combobox', { name: 'Breed' });

beforeEach(() => answerSearch({ total: 200 }));

describe('the address', () => {
  it('draws the search it holds, and a new breed starts at page 1', async () => {
    const user = userEvent.setup();
    openCatalog('?forSale=1&atStud=0&breedId=5&page=3');

    expect(screen.getByRole('button', { name: 'For sale' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(screen.getByRole('button', { name: 'All offers' })).toHaveAttribute(
      'aria-pressed',
      'false'
    );
    await waitFor(() => expect(breedList()).toHaveDisplayValue('American Saddlebred'));
    expect(await screen.findByRole('textbox', { name: 'Page' })).toHaveValue('3');
    expect(lastAsked().get('page')).toBe('3');
    expect(lastAsked().get('limit')).toBe('30');

    await user.selectOptions(breedList(), 'Any breed');
    expect(address()).toBe('?atStud=0');
    await waitFor(() => expect(screen.getByRole('textbox', { name: 'Page' })).toHaveValue('1'));
  });

  it('opens a search saved before the one box, and typing replaces it', async () => {
    const user = userEvent.setup();
    openCatalog('?name=Storm');
    expect(findBox()).toHaveValue('Storm');
    await waitFor(() => expect(lastAsked().get('name')).toBe('Storm'));

    await user.clear(findBox());
    await user.type(findBox(), '#100004');
    await waitFor(() => expect(lastAsked().get('find')).toBe('#100004'));
    expect(lastAsked().has('name')).toBe(false);
  });
});

describe('the strip', () => {
  it('asks once the typing stops, not for each letter', async () => {
    const user = userEvent.setup();
    openCatalog('?page=2');
    await waitFor(() => expect(asked).toHaveLength(1));
    await user.type(findBox(), 'Storm');
    await waitFor(() => expect(lastAsked().get('find')).toBe('Storm'));
    expect(asked).toHaveLength(2);
    expect(address()).toBe('?find=Storm');
  });

  it('keeps a space typed at a pause', async () => {
    const user = userEvent.setup();
    openCatalog();
    await user.type(findBox(), 'Storm ');
    await waitFor(() => expect(lastAsked()?.get('find')).toBe('Storm'));
    await user.type(findBox(), 'Cat');
    expect(findBox()).toHaveValue('Storm Cat');
  });

  it('limits both prices in All offers, and one of them in the other choices', async () => {
    const user = userEvent.setup();
    openCatalog();
    await user.type(screen.getByRole('textbox', { name: 'Max offer in EQ' }), '4000{Enter}');
    await waitFor(() => expect(lastAsked().get('maxStudFee')).toBe('4000'));
    expect(lastAsked().get('maxPrice')).toBe('4000');

    await user.click(screen.getByRole('button', { name: 'At stud' }));
    expect(screen.getByRole('textbox', { name: 'Max fee in EQ' })).toHaveValue('4000');
    await waitFor(() => expect(lastAsked().get('forSale')).toBe('false'));
    expect(lastAsked().has('maxPrice')).toBe(false);

    await user.click(screen.getByRole('button', { name: 'All horses' }));
    expect(screen.queryByRole('textbox', { name: /in EQ$/ })).not.toBeInTheDocument();
  });

  it('takes digits only for a price', async () => {
    const user = userEvent.setup();
    openCatalog('?atStud=0');
    const box = screen.getByRole('textbox', { name: 'Max price in EQ' });
    await user.type(box, '-1,5e0.');
    expect(box).toHaveValue('150');
  });

  it('searches for a breed and a sex together', async () => {
    const user = userEvent.setup();
    openCatalog('?breedId=5');
    await waitFor(() => expect(breedList()).toHaveDisplayValue('American Saddlebred'));
    await user.selectOptions(screen.getByRole('combobox', { name: 'Sex' }), 'Mare');
    await waitFor(() => expect(lastAsked().get('sex')).toBe('Mare'));
    expect(lastAsked().get('breedId')).toBe('5');
  });

  it('sends any number as it is typed, for the server to look up', async () => {
    const user = userEvent.setup();
    openCatalog();
    for (const typed of ['100038', '#0', '9999999999']) {
      await user.clear(findBox());
      await user.type(findBox(), typed);
      await waitFor(() => expect(lastAsked().get('find')).toBe(typed));
    }
  });

  it('says that a sex takes in the young horses', () => {
    openCatalog();
    const sexes = within(screen.getByRole('combobox', { name: 'Sex' })).getAllByRole('option');
    expect(sexes.map((each) => [each.textContent, each.getAttribute('value')])).toEqual([
      ['Any sex', ''],
      ['Mares & Fillies', 'Mare'],
      ['Stallions & Colts', 'Stallion'],
    ]);
  });

  it('says when the breeds could not be read, still shows one is chosen, and reads them again', async () => {
    const user = userEvent.setup();
    let isDown = true;
    server.use(
      http.get('*/api/v1/breeds', () =>
        isDown
          ? HttpResponse.json({ success: false, message: 'down' }, { status: 500 })
          : HttpResponse.json({
              success: true,
              data: [{ id: 5, name: 'American Saddlebred', description: null }],
            })
      )
    );
    openCatalog('?breedId=5');
    expect(await screen.findByRole('alert')).toHaveTextContent('The breeds could not be read.');
    expect(breedList()).toHaveDisplayValue('The breed you chose');
    isDown = false;
    await user.click(screen.getByRole('button', { name: 'Read the breeds again' }));
    await waitFor(() => expect(breedList()).toHaveDisplayValue('American Saddlebred'));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('empties its boxes when the search is cleared', async () => {
    const user = userEvent.setup();
    openCatalog('?atStud=0&find=Storm&maxPrice=4000&minAge=3&sort=priceAsc');
    await user.click(screen.getByRole('button', { name: 'Clear' }));
    expect(address()).toBe('');
    expect(findBox()).toHaveValue('');
    expect(screen.getByRole('textbox', { name: 'Max offer in EQ' })).toHaveValue('');
  });

  it('does not bring back words that were still being typed when it was cleared', async () => {
    const user = userEvent.setup();
    openCatalog();
    await user.type(findBox(), 'Sto');
    await user.click(screen.getByRole('button', { name: 'Clear' }));
    await waitFor(() => expect(findBox()).toHaveValue(''));
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(address()).toBe('');
  });
});

/**
 * A tap on a touch screen. The box is left and the button pressed before the page is drawn
 * again, so both happen in one `act`; user-event draws between them, as a slow mouse does.
 * Some browsers never leave the box for a tap on a button: `keepsBox`.
 */
describe.each([
  ['the tap leaves the box', false],
  ['the box keeps the keyboard', true],
])('a tap while the typing still waits, when %s', (_, keepsBox) => {
  const capBox = () => screen.queryByRole('textbox', { name: /in EQ$/ });
  const type = (box: HTMLElement, value: string) => {
    act(() => box.focus());
    fireEvent.change(box, { target: { value } });
  };
  const tap = (...presses: (() => void)[]) =>
    act(() => {
      if (!keepsBox) (document.activeElement as HTMLElement).blur();
      presses.forEach((press) => press());
    });
  const press = (name: string) => () => screen.getByRole('button', { name }).click();
  /** The boxes, the address and the last request say the same, now and after the wait. */
  const expectAll = async (search: string, find: string, cap: string | null) => {
    const check = () => {
      expect(address()).toBe(search);
      expect(findBox()).toHaveValue(find);
      if (cap === null) expect(capBox()).not.toBeInTheDocument();
      else expect(capBox()).toHaveValue(cap);
    };
    await waitFor(check);
    await act(() => new Promise((resolve) => setTimeout(resolve, 400)));
    check();
    expect(lastAsked().get('find') ?? '').toBe(find);
    expect(lastAsked().get('maxPrice') ?? lastAsked().get('maxStudFee') ?? '').toBe(cap ?? '');
  };

  it('Clear clears the words', async () => {
    openCatalog('?minAge=3');
    type(findBox(), 'Storm');
    tap(press('Clear'));
    await expectAll('', '', '');
  });

  it('Clear clears the words when nothing else was searched', async () => {
    openCatalog();
    await waitFor(() => expect(asked).toHaveLength(1));
    type(findBox(), 'Storm');
    tap(press('Clear'));
    await expectAll('', '', '');
  });

  it('Clear clears the most the player will pay', async () => {
    openCatalog();
    await waitFor(() => expect(asked).toHaveLength(1));
    type(capBox()!, '4000');
    tap(press('Clear'));
    await expectAll('', '', '');
  });

  it('All horses, then All offers, leave no limit behind', async () => {
    openCatalog();
    await waitFor(() => expect(asked).toHaveLength(1));
    type(capBox()!, '4000');
    tap(press('All horses'));
    tap(press('All offers'));
    await expectAll('', '', '');
  });

  it('two choices pressed before the page is drawn are both kept', async () => {
    openCatalog('?minAge=3&maxAge=8');
    type(findBox(), 'Storm');
    tap(press('Remove Age from 3'), press('For sale'));
    await expectAll('?atStud=0&maxAge=8&find=Storm', 'Storm', '');
  });

  it('a choice searches for the words too', async () => {
    openCatalog();
    type(capBox()!, '4000');
    tap(press('For sale'));
    await expectAll('?atStud=0&maxPrice=4000', '', '4000');
    type(findBox(), 'Storm');
    tap(press('All horses'));
    await expectAll('?forSale=0&atStud=0&find=Storm', 'Storm', null);
  });

  it('a chip and a list search for the words too', async () => {
    openCatalog('?minAge=3');
    type(findBox(), 'Storm');
    tap(press('Remove Age from 3'));
    await expectAll('?find=Storm', 'Storm', '');
    type(findBox(), 'Moon');
    tap(() => {
      fireEvent.change(screen.getByRole('combobox', { name: 'Sex' }), {
        target: { value: 'Mare' },
      });
    });
    await expectAll('?find=Moon&sex=Mare', 'Moon', '');
  });

  it.each(['Next', 'Prev'])('%s opens the first page of the words, not another', async (name) => {
    openCatalog('?page=3');
    await screen.findByRole('button', { name });
    type(findBox(), 'Storm');
    tap(press(name));
    await expectAll('?find=Storm', 'Storm', '');
    expect(lastAsked().get('page')).toBe('1');
  });

  it('Next after a choice opens the first page of the choice', async () => {
    openCatalog('?page=3');
    await screen.findByRole('button', { name: 'Next' });
    tap(press('For sale'), press('Next'));
    await expectAll('?atStud=0', '', '');
  });

  it('More filters does not lose the limit that was just typed', async () => {
    openCatalog('?atStud=0');
    type(capBox()!, '4000');
    tap(press('More filters'));
    const refine = within(await screen.findByRole('dialog', { name: 'Refine the catalog' }));
    fireEvent.change(refine.getByRole('textbox', { name: 'Minimum age' }), {
      target: { value: '3' },
    });
    fireEvent.click(refine.getByRole('button', { name: 'See horses' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await expectAll('?atStud=0&minAge=3&maxPrice=4000', '', '4000');
  });
});

describe('the step back from a page past the end', () => {
  it('leaves words that still wait as they are, and they start at page 1', async () => {
    let answer = () => undefined as void;
    const answered = new Promise<void>((resolve) => (answer = resolve));
    answerSearch(async () => {
      await answered;
      return { total: 61 };
    });
    openCatalog('?page=9');
    await waitFor(() => expect(asked).toHaveLength(1));
    fireEvent.change(findBox(), { target: { value: 'Storm ' } });
    answer();
    await waitFor(() => expect(address()).toBe('?page=3'));
    expect(findBox()).toHaveValue('Storm ');
    await waitFor(() => expect(address()).toBe('?find=Storm'));
    expect(findBox()).toHaveValue('Storm ');
  });
});

describe('the chips', () => {
  it('take their filter away, go to page 1, and hand the keyboard on', async () => {
    const user = userEvent.setup();
    openCatalog('?minAge=3&maxAge=8&page=3');
    await user.click(screen.getByRole('button', { name: 'Remove Age from 3' }));
    expect(address()).toBe('?maxAge=8');
    const next = screen.getByRole('button', { name: 'Remove Age to 8' });
    expect(next).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(address()).toBe('');
    expect(screen.getByRole('button', { name: 'More filters' })).toHaveFocus();
  });
});

describe('More filters', () => {
  const open = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(screen.getByRole('button', { name: 'More filters' }));
    return within(await screen.findByRole('dialog', { name: 'Refine the catalog' }));
  };

  it('changes nothing until "See horses", then searches from page 1', async () => {
    const user = userEvent.setup();
    openCatalog('?page=4');
    const refine = await open(user);
    await user.type(refine.getByRole('textbox', { name: 'Min. sale price EQ' }), '500');
    await user.type(refine.getByRole('textbox', { name: 'Max. stud fee EQ' }), '800');
    await user.type(refine.getByRole('textbox', { name: 'Minimum age' }), '3');
    await user.selectOptions(
      refine.getByRole('combobox', { name: 'Stud availability' }),
      'Private'
    );
    await waitFor(() =>
      expect(refine.getByRole('option', { name: 'Standard Bay' })).toBeInTheDocument()
    );
    await user.selectOptions(refine.getByRole('combobox', { name: 'Coat color' }), 'Standard Bay');
    expect(address()).toBe('?page=4');

    await user.click(refine.getByRole('button', { name: 'See horses' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() =>
      expect(Object.fromEntries(lastAsked())).toEqual({
        forSale: 'true',
        atStud: 'true',
        minPrice: '500',
        maxStudFee: '800',
        minAge: '3',
        studMode: 'private',
        color: 'Standard Bay',
        sort: 'newest',
        page: '1',
        limit: '30',
      })
    );
    expect(screen.getByRole('button', { name: 'Remove Stud to 800' })).toBeInTheDocument();
  });

  it('closes without a change', async () => {
    const user = userEvent.setup();
    openCatalog('?minAge=3');
    const refine = await open(user);
    expect(refine.getByRole('textbox', { name: 'Minimum age' })).toHaveValue('3');
    await user.type(refine.getByRole('textbox', { name: 'Maximum age' }), '9');
    await user.click(refine.getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(address()).toBe('?minAge=3');
    expect(screen.getByRole('button', { name: 'More filters' })).toHaveFocus();
  });

  it('asks only what the choice can answer', async () => {
    const user = userEvent.setup();
    openCatalog('?forSale=0&atStud=0');
    const refine = await open(user);
    expect(refine.getAllByRole('textbox')).toHaveLength(2);
    expect(refine.getAllByRole('combobox')).toHaveLength(1);
  });
});
