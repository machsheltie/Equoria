/**
 * Edit listing when another tab changed the listing, or an answer was lost (Equoria-aqxv4.6):
 * what this window did not know of is said, and never overwritten.
 */
import { act, screen, waitFor } from '@testing-library/react';
import type userEvent from '@testing-library/user-event';
import { delay } from 'msw';
import { describe, expect, it } from 'vitest';
import type { SaleListing } from '@/lib/api-client';
import {
  answerListings,
  atServer,
  editGone,
  listing,
  lookFirst,
  openEdit,
  searches,
  setVisitDown,
  type Refusal,
} from './saleBooksHarness';

describe('Edit listing, when the listing changed elsewhere or an answer is lost', () => {
  const theHorse = () => atServer.find(({ id }) => id === 100002)!;
  const paste = async (
    user: ReturnType<typeof userEvent.setup>,
    box: HTMLElement,
    text: string
  ) => {
    await user.clear(box);
    await user.click(box);
    await user.paste(text);
  };
  const lost = (isMade = false): Refusal => ({ status: 0, isMade });

  it('never puts a horse back on sale that was taken off elsewhere', async () => {
    const sent = answerListings([listing()], ({ path }) =>
      path.includes('/marketplace/list/') && !theHorse().sale
        ? { status: 400, message: 'Horse is not listed for sale' }
        : undefined
    );
    const { user, edit, write, save } = await openEdit();
    theHorse().sale = null;
    await user.click(edit.getByRole('button', { name: 'Take off sale' }));
    await edit.findByText(/isn't listed for sale any more/);
    expect(edit.getByLabelText('Sale price EQ')).toHaveValue('');
    await write('Stud fee EQ', '500');
    await lookFirst();
    await user.click(save);
    await editGone();
    expect(sent.map(({ method, path }) => `${method} ${path}`)).toEqual([
      'DELETE /api/v1/marketplace/list/100002',
      'POST /api/v1/horses/100002/stud-listing',
    ]);
    expect(theHorse().sale).toBeNull();
  });

  it('forgets a new price when the horse turns out to be off sale', async () => {
    const sent = answerListings([listing()], ({ method }) =>
      method === 'PATCH' ? { status: 409, code: 'listingGone' } : undefined
    );
    const { user, edit, write, save } = await openEdit();
    theHorse().sale = null;
    await write('Sale price EQ', '2000');
    await user.click(save);
    await edit.findByText(/no longer for sale/);
    expect(edit.getByLabelText('Sale price EQ')).toHaveValue('');
    await lookFirst();
    await user.click(save);
    await editGone();
    expect(sent).toHaveLength(1);
  });

  it('sends a fee alone with its mark, and a chosen mode with its own', async () => {
    answerListings([listing()]);
    const { user, write, save } = await openEdit();
    await write('Stud fee EQ', '500');
    await user.click(save);
    await editGone();
    expect(searches).toEqual(['?feeOnly=true']);
    await screen.findByText('Stud 500 EQ');
    await user.click(screen.getByRole('button', { name: 'Edit Champagne Waltz' }));
    await user.selectOptions(await screen.findByLabelText('Stud availability'), 'public');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    await editGone();
    expect(searches).toEqual(['?feeOnly=true', '?modeChange=true']);
  });

  it('says that a stallion has left stud, shows it, and does not put him back', async () => {
    const sent = answerListings([listing()]);
    const { user, edit, write, save } = await openEdit();
    theHorse().stud = null;
    await write('Stud fee EQ', '500');
    await user.click(save);
    expect(
      await edit.findByText('The stud listing was not saved. Champagne Waltz is no longer at stud.')
    ).toBeInTheDocument();
    expect(edit.getByLabelText('Stud fee EQ')).toHaveValue('');
    expect(edit.queryByRole('button', { name: 'End stud listing' })).not.toBeInTheDocument();
    await lookFirst();
    await user.click(save);
    await editGone();
    expect(sent).toHaveLength(1);
    expect(theHorse().stud).toBeNull();
  });

  it('keeps a fee that was raised meanwhile when only the mode is changed', async () => {
    const sent = answerListings([listing()], ({ method }) =>
      method === 'PATCH' ? { status: 500 } : undefined
    );
    const { user, edit, write, save } = await openEdit();
    theHorse().stud = { mode: 'private', fee: 5000 };
    await write('Sale price EQ', '2000');
    await user.selectOptions(edit.getByLabelText('Stud availability'), 'public');
    await user.click(save);
    // The other change failed, so the window is still there to say what was saved.
    expect(await edit.findByText('The stud listing is saved: 5,000 EQ.')).toBeInTheDocument();
    expect(theHorse().stud).toEqual({ mode: 'public', fee: 5000 });
    expect(edit.getByLabelText('Stud fee EQ')).toHaveValue('5000');
    expect(sent.at(-1)?.body).toEqual({ mode: 'public' });
  });

  it('writes a fee beside the mode when the player wrote one', async () => {
    const sent = answerListings([listing()]);
    const { user, edit, write, save } = await openEdit();
    await user.selectOptions(edit.getByLabelText('Stud availability'), 'public');
    await write('Stud fee EQ', '600');
    await user.click(save);
    await editGone();
    expect(sent.map(({ body }) => body)).toEqual([{ mode: 'public', studFee: 600 }]);
    expect(searches).toEqual(['?modeChange=true']);
  });

  it.each([[''], ['600']])(
    'never puts a stallion back at stud by a change of the mode (fee written: "%s")',
    async (fee) => {
      const sent = answerListings([listing()]);
      const { user, edit, write, save } = await openEdit();
      theHorse().stud = null;
      await user.selectOptions(edit.getByLabelText('Stud availability'), 'public');
      if (fee) await write('Stud fee EQ', fee);
      await user.click(save);
      expect(
        await edit.findByText(
          'The stud listing was not saved. Champagne Waltz is no longer at stud.'
        )
      ).toBeInTheDocument();
      expect(edit.getByLabelText('Stud fee EQ')).toHaveValue('');
      await lookFirst();
      await user.click(save);
      await editGone();
      expect(sent).toHaveLength(1);
      expect(theHorse().stud).toBeNull();
    }
  );

  /** Every answer is lost and nothing is made; after each, another tab has set `elsewhere`. */
  async function loseTwice(elsewhere: SaleListing['stud'][]) {
    const sent = answerListings([listing()], () => {
      const next = elsewhere.shift();
      if (next === undefined) return undefined;
      theHorse().stud = next;
      return lost();
    });
    const { user, edit, write, save } = await openEdit();
    await write('Stud fee EQ', '600');
    await user.selectOptions(edit.getByLabelText('Stud availability'), 'public');
    await user.click(save);
    await edit.findByText(/^No answer came back\. Champagne Waltz is at .* Stud for/);
    await lookFirst();
    await user.click(save);
    await edit.findByText(/ Private Stud for 700 EQ\.$/);
    return { sent, user, edit, save };
  }

  it('forgets a written fee once the listing has it', async () => {
    const { sent, edit } = await loseTwice([
      { mode: 'private', fee: 600 },
      { mode: 'private', fee: 700 },
    ]);
    expect(sent.map(({ body }) => body)).toEqual([
      { mode: 'public', studFee: 600 },
      { mode: 'public' },
    ]);
    expect(edit.getByLabelText('Stud fee EQ')).toHaveValue('700');
  });

  it('forgets a chosen mode once the listing has it, and never sends it later', async () => {
    const { sent, user, edit, save } = await loseTwice([
      { mode: 'public', fee: 5000 },
      { mode: 'private', fee: 700 },
    ]);
    expect(edit.getByLabelText('Stud availability')).toHaveValue('private');
    await lookFirst();
    await user.click(save);
    await editGone();
    expect(sent.slice(1).map(({ body }) => body)).toEqual([{ studFee: 600 }, { studFee: 600 }]);
    expect(theHorse().stud).toEqual({ mode: 'private', fee: 600 });
  });

  it('stands a stallion at Public Stud by a fee alone', async () => {
    const sent = answerListings([listing({ stud: null })]);
    const { user, write, save } = await openEdit();
    await write('Stud fee EQ', '700');
    await user.click(save);
    await editGone();
    expect(sent.map(({ body }) => body)).toEqual([{ studFee: 700 }]);
    expect(theHorse().stud).toEqual({ mode: 'public', fee: 700 });
  });

  it('never makes a stallion Public who was put at Private Stud meanwhile', async () => {
    const sent = answerListings([listing({ stud: null })]);
    const { user, edit, write, save } = await openEdit();
    theHorse().stud = { mode: 'private', fee: 500 };
    await write('Stud fee EQ', '700');
    await user.click(save);
    expect(
      await edit.findByText(
        'The stud listing was not saved. Champagne Waltz is at Private Stud for 500 EQ.'
      )
    ).toBeInTheDocument();
    expect(theHorse().stud).toEqual({ mode: 'private', fee: 500 });
    expect(edit.getByLabelText('Stud availability')).toHaveValue('private');
    expect(edit.getByLabelText('Stud fee EQ')).toHaveValue('700');
    await lookFirst();
    await user.click(save);
    await editGone();
    expect(theHorse().stud).toEqual({ mode: 'private', fee: 700 });
    expect(sent.map(({ body }) => body)).toEqual([{ studFee: 700 }, { studFee: 700 }]);
  });

  it('warns of the waiting requests before a chosen Public ends a newer Private listing', async () => {
    answerListings([listing({ stud: null })]);
    const { user, edit, write, save } = await openEdit();
    theHorse().stud = { mode: 'private', fee: 500 };
    await write('Stud fee EQ', '700');
    for (const mode of ['private', 'public']) {
      await user.selectOptions(edit.getByLabelText('Stud availability'), mode);
    }
    await user.click(save);
    expect(await edit.findByText(/^The stud listing was not saved/)).toBeInTheDocument();
    expect(edit.getByText(/will be declined/)).toBeInTheDocument();
    expect(theHorse().stud).toEqual({ mode: 'private', fee: 500 });
    await lookFirst();
    await user.click(save);
    await editGone();
    expect(theHorse().stud).toEqual({ mode: 'public', fee: 700 });
  });

  it('says that he is at stud already, also when the listing cannot be read', async () => {
    answerListings([listing({ stud: null })]);
    setVisitDown(true);
    const { user, edit, write, save } = await openEdit();
    theHorse().stud = { mode: 'private', fee: 500 };
    await write('Stud fee EQ', '700');
    await user.click(save);
    expect(
      await edit.findByText('The stud listing was not saved. Champagne Waltz is already at stud.')
    ).toBeInTheDocument();
  });

  it.each(['18.50', '1.800', 'abc', ' '])(
    'refuses "%s" as the first sale price of a stallion at stud, and saves nothing beside it',
    async (text) => {
      const sent = answerListings([listing({ sale: null })]);
      const { user, edit, write, save } = await openEdit();
      await write('Stud fee EQ', '500');
      await paste(user, edit.getByLabelText('Sale price EQ'), text);
      await user.click(save);
      expect(
        edit.getByText('Write the sale price as a whole number, like 1,800.')
      ).toBeInTheDocument();
      await act(() => delay(60));
      expect(sent).toHaveLength(0);
    }
  );

  it('says that a number is too high, and never saves another one', async () => {
    const sent = answerListings([listing()]);
    const { user, edit, save } = await openEdit();
    const price = edit.getByLabelText('Sale price EQ');
    const fee = edit.getByLabelText('Stud fee EQ');
    for (const text of ['10,000,000', '10000000', '99999999999999999999']) {
      await paste(user, price, text);
      await user.click(save);
      expect(price).toHaveValue(text);
      expect(
        edit.getByText('That sale price is too high. Set one from 100 to 9,999,999 EQ.')
      ).toBeInTheDocument();
    }
    await paste(user, price, '1,800');
    await paste(user, fee, '2147483648');
    await user.click(save);
    expect(
      edit.getByText('That stud fee is too high. The highest is 2,147,483,647 EQ.')
    ).toBeInTheDocument();
    await paste(user, fee, '18.50');
    await user.click(save);
    expect(edit.getByText('Write the stud fee as a whole number, like 1,800.')).toBeInTheDocument();
    expect(sent).toHaveLength(0);
    await paste(user, fee, '2,147,483,647');
    await user.click(save);
    await editGone();
    expect(sent[0].body).toEqual({ studFee: 2147483647 });
  });

  it('closes when the change was made and only its answer was lost', async () => {
    const sent = answerListings([listing()], () => lost(true));
    const { user, write, save } = await openEdit();
    await write('Sale price EQ', '2000');
    await user.click(save);
    await editGone();
    expect(await screen.findByText('Sale 2,000 EQ')).toBeInTheDocument();
    expect(sent).toHaveLength(1);
  });

  it('shows the listing as it is when an answer was lost and nothing was changed', async () => {
    let isFirst = true;
    const sent = answerListings([listing()], () => {
      if (!isFirst) return undefined;
      isFirst = false;
      theHorse().sale = { price: 1900 };
      return lost();
    });
    const { user, edit, write, save } = await openEdit();
    await write('Sale price EQ', '2000');
    await user.click(save);
    expect(
      await edit.findByText('No answer came back. Champagne Waltz is for sale at 1,900 EQ.')
    ).toBeInTheDocument();
    expect(edit.queryByText(/not saved/)).not.toBeInTheDocument();
    await lookFirst();
    await user.click(save);
    await editGone();
    expect(sent[1].body).toEqual({ price: 2000, expectedPrice: 1900 });
  });

  it('says it is not known yet while nothing can be read, and only reads until it is', async () => {
    const sent = answerListings([listing()], () => lost(true));
    setVisitDown(true);
    const { user, edit, write, save } = await openEdit();
    await write('Stud fee EQ', '500');
    await user.click(save);
    expect(
      await edit.findByText(
        'No answer came back, so it is not known yet whether the stud listing of Champagne Waltz was saved.'
      )
    ).toBeInTheDocument();
    expect(edit.queryByRole('button', { name: 'Save changes' })).not.toBeInTheDocument();
    const again = edit.getByRole('button', { name: 'Read the listing again' });
    await waitFor(() => expect(again).toHaveFocus());
    setVisitDown(false);
    await user.click(again);
    await editGone();
    expect(await screen.findByText('Stud 500 EQ')).toBeInTheDocument();
    expect(sent).toHaveLength(1);
  });

  it('says in My listings that a change is not known, not that it was refused', async () => {
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    answerListings([listing()], async () => {
      await held;
      return lost();
    });
    setVisitDown(true);
    const { user, edit, write, save } = await openEdit();
    await write('Sale price EQ', '2000');
    await user.click(save);
    await user.click(edit.getByRole('button', { name: 'Close' }));
    await editGone();
    release();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /^No answer came back, so it is not known yet whether the sale price of Champagne Waltz was saved\.$/
    );
  });
});
