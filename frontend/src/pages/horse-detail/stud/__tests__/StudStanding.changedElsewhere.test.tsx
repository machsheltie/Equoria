/**
 * Stud standing on the horse page when another tab changed the listing (Equoria-aqxv4.6):
 * a choice or a fee written over older terms ends with them, and what the player left alone
 * is never sent.
 *
 * Real StudStanding on the page's own read of the horse, real hooks and apiClient. The network
 * is answered by a stand-in that keeps one listing as the server does (its rules are proven on
 * the real one in studFeeOnly.integration.test.mjs).
 */
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { delay, http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import { useHorse } from '@/hooks/api/useHorses';
import StudStanding from '../StudStanding';

const atPublic = 'At Public Stud';
const atPrivate = 'At Private Stud';
const notAtStud = 'Not at Stud';

interface Terms {
  studStatus: string;
  studFee: number;
}

function StandingOnPage() {
  const horse = useHorse(5).data as (Terms & { name: string }) | undefined;
  return horse ? (
    <StudStanding
      horseId={5}
      horseName={horse.name}
      ageYears={6}
      studStatus={horse.studStatus}
      studFee={horse.studFee}
    />
  ) : null;
}

/** The page of a stallion with `terms`, and the server that keeps them. */
async function openPage(terms: Terms) {
  const held = { ...terms };
  const sent: { search: string; body: unknown }[] = [];
  let reads = 0;
  /** What another tab does between the answer to a save and the page's next read. */
  let afterSave = () => {};
  let isAnswerLost = false;
  let areReadsDown = false;
  /** While set, no read is answered yet. */
  let heldBack: Promise<void> | undefined;
  server.use(
    http.get('*/api/v1/horses/5', async () => {
      reads += 1;
      await heldBack;
      if (areReadsDown) return HttpResponse.error();
      return HttpResponse.json({
        success: true,
        data: { id: 5, name: 'Thunder Orchard', ...held },
      });
    }),
    http.post('*/api/v1/horses/5/stud-listing', async ({ request }) => {
      const { search, searchParams } = new URL(request.url);
      const body = (await request.json()) as { studFee?: number; mode?: string };
      sent.push({ search, body });
      const refuse = (code: string) =>
        HttpResponse.json({ success: false, code, message: 'RAW' }, { status: 409 });
      const isListed = held.studStatus !== notAtStud;
      if (searchParams.has('newListing') && isListed) return refuse('alreadyAtStud');
      if ((searchParams.has('feeOnly') || searchParams.has('modeChange')) && !isListed) {
        return refuse('notAtStud');
      }
      if (body.mode || !isListed) held.studStatus = body.mode === 'private' ? atPrivate : atPublic;
      held.studFee = body.studFee ?? held.studFee;
      const answer = HttpResponse.json({ success: true, data: { ...held } });
      afterSave();
      return isAnswerLost ? HttpResponse.error() : answer;
    })
  );
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <StandingOnPage />
    </QueryClientProvider>
  );
  const user = userEvent.setup();
  await screen.findByRole('radiogroup', { name: 'Stud standing' });
  const radio = (name: string) => screen.getByRole('radio', { name });
  const fee = () => screen.getByLabelText('Stud fee (EQ)');
  return {
    held,
    sent,
    reads: () => reads,
    radio,
    fee,
    setAfterSave: (change: () => void) => {
      afterSave = change;
    },
    failReads: () => {
      areReadsDown = true;
    },
    /** Returns what lets the reads held back from now on be answered. */
    holdReads: () => {
      let answer = () => {};
      heldBack = new Promise<void>((resolve) => {
        answer = resolve;
      });
      return () =>
        act(async () => {
          answer();
          await delay(20);
        });
    },
    loseAnswers: () => {
      isAnswerLost = true;
    },
    choose: (name: string) => user.click(radio(name)),
    write: async (text: string) => {
      await user.clear(fee());
      await user.type(fee(), text);
    },
    save: () => user.click(screen.getByRole('button', { name: 'Save' })),
    /** Coming back to the tab reads him again, and the page shows what was read. */
    readAgain: () =>
      act(async () => {
        await client.refetchQueries({ queryKey: ['horses', 5], exact: true });
        await delay(20);
      }),
  };
}

const isChosen = (radio: HTMLElement) =>
  waitFor(() => expect(radio).toHaveAttribute('aria-checked', 'true'));

describe('StudStanding, when the listing changed in another tab', () => {
  it('never brings back a Public choice that was saved and then undone elsewhere', async () => {
    const page = await openPage({ studStatus: atPrivate, studFee: 500 });
    await page.choose('Public Stud');
    await page.save();
    await screen.findByText('Thunder Orchard stands at Public Stud for 500 EQ.');
    await isChosen(page.radio('Public Stud'));
    await page.readAgain();
    page.held.studStatus = atPrivate;
    await page.readAgain();
    await isChosen(page.radio('Private Stud'));
    await page.write('700');
    await page.save();
    await screen.findByText('Thunder Orchard stands at Private Stud for 700 EQ.');
    expect(page.sent.at(-1)).toEqual({ search: '?feeOnly=true', body: { studFee: 700 } });
    expect(page.held).toEqual({ studStatus: atPrivate, studFee: 700 });
  });

  it('never brings it back when it was undone before the page could read him again', async () => {
    const page = await openPage({ studStatus: atPrivate, studFee: 500 });
    page.setAfterSave(() => {
      page.held.studStatus = atPrivate;
    });
    await page.choose('Public Stud');
    await page.save();
    await screen.findByText('Thunder Orchard stands at Public Stud for 500 EQ.');
    await isChosen(page.radio('Private Stud'));
    await page.write('700');
    await page.save();
    await screen.findByText('Thunder Orchard stands at Private Stud for 700 EQ.');
    expect(page.sent.at(-1)).toEqual({ search: '?feeOnly=true', body: { studFee: 700 } });
  });

  it('shows what was saved also while he cannot be read again', async () => {
    const page = await openPage({ studStatus: atPrivate, studFee: 500 });
    page.failReads();
    await page.choose('Public Stud');
    await page.write('600');
    await page.save();
    await screen.findByText('Thunder Orchard stands at Public Stud for 600 EQ.');
    await waitFor(() => expect(page.reads()).toBe(2));
    await isChosen(page.radio('Public Stud'));
    expect(page.fee()).toHaveValue(600);
  });

  it('never brings it back when it was saved and the answer was lost', async () => {
    const page = await openPage({ studStatus: atPrivate, studFee: 500 });
    page.loseAnswers();
    await page.choose('Public Stud');
    await page.write('600');
    await page.save();
    // He is read again, so the page knows that it was saved.
    await waitFor(() => expect(page.fee()).not.toHaveAttribute('readonly'));
    await waitFor(() => expect(page.reads()).toBe(2));
    page.held.studStatus = atPrivate;
    await page.readAgain();
    await isChosen(page.radio('Private Stud'));
  });

  it('drops a choice that was never saved once his standing changed, for good', async () => {
    const page = await openPage({ studStatus: atPrivate, studFee: 500 });
    await page.choose('Public Stud');
    page.held.studStatus = atPublic;
    await page.readAgain();
    page.held.studStatus = atPrivate;
    await page.readAgain();
    await isChosen(page.radio('Private Stud'));
  });

  it('keeps a fee that was raised elsewhere when only the mode is changed', async () => {
    const page = await openPage({ studStatus: atPrivate, studFee: 500 });
    page.held.studFee = 5000;
    await page.choose('Public Stud');
    await page.save();
    expect(
      await screen.findByText('Thunder Orchard stands at Public Stud for 5,000 EQ.')
    ).toBeInTheDocument();
    expect(page.sent).toEqual([{ search: '?modeChange=true', body: { mode: 'public' } }]);
    expect(page.held).toEqual({ studStatus: atPublic, studFee: 5000 });
    await waitFor(() => expect(page.fee()).toHaveValue(5000));
  });

  it('sends the fee beside the mode when the player wrote one', async () => {
    const page = await openPage({ studStatus: atPrivate, studFee: 500 });
    await page.choose('Public Stud');
    await page.write('600');
    await page.save();
    await screen.findByText('Thunder Orchard stands at Public Stud for 600 EQ.');
    expect(page.sent).toEqual([
      { search: '?modeChange=true', body: { mode: 'public', studFee: 600 } },
    ]);
  });

  it.each([[''], ['600']])(
    'never puts him back at stud by a change of the mode (fee written: "%s")',
    async (fee) => {
      const page = await openPage({ studStatus: atPrivate, studFee: 500 });
      Object.assign(page.held, { studStatus: notAtStud, studFee: 0 });
      await page.choose('Public Stud');
      if (fee) await page.write(fee);
      await page.save();
      expect(
        await screen.findByText(
          'The stud listing was not saved. Thunder Orchard is no longer at stud.'
        )
      ).toBeInTheDocument();
      expect(page.held).toEqual({ studStatus: notAtStud, studFee: 0 });
      await isChosen(page.radio('Not at stud'));
    }
  );

  it('shows a fee that changed elsewhere, and never brings back the one saved before', async () => {
    const page = await openPage({ studStatus: atPrivate, studFee: 500 });
    await page.write('600');
    await page.save();
    await screen.findByText('Thunder Orchard stands at Private Stud for 600 EQ.');
    page.held.studFee = 5000;
    await page.readAgain();
    await waitFor(() => expect(page.fee()).toHaveValue(5000));
    await page.choose('Public Stud');
    await page.save();
    await screen.findByText('Thunder Orchard stands at Public Stud for 5,000 EQ.');
    expect(page.sent.at(-1)).toEqual({ search: '?modeChange=true', body: { mode: 'public' } });
  });

  it('changes nothing when nothing was changed, and says how he stands now', async () => {
    const page = await openPage({ studStatus: atPublic, studFee: 500 });
    Object.assign(page.held, { studStatus: atPrivate, studFee: 5000 });
    await page.save();
    expect(
      await screen.findByText('Thunder Orchard stands at Private Stud for 5,000 EQ.')
    ).toBeInTheDocument();
    expect(page.sent).toEqual([]);
    expect(page.held).toEqual({ studStatus: atPrivate, studFee: 5000 });
    await isChosen(page.radio('Private Stud'));
  });

  it('says that the listing was not saved when only the fee was written on an ended listing', async () => {
    const page = await openPage({ studStatus: atPrivate, studFee: 500 });
    Object.assign(page.held, { studStatus: notAtStud, studFee: 0 });
    await page.write('600');
    await page.save();
    // The words of owner ruling Q-DESK-1322.
    expect(
      await screen.findByText(
        'The stud listing was not saved. Thunder Orchard is no longer at stud.'
      )
    ).toBeInTheDocument();
    expect(page.sent).toEqual([{ search: '?feeOnly=true', body: { studFee: 600 } }]);
  });

  it('states no terms for a Save that changes nothing before he is read again', async () => {
    const page = await openPage({ studStatus: atPublic, studFee: 500 });
    Object.assign(page.held, { studStatus: atPrivate, studFee: 5000 });
    const answerReads = page.holdReads();
    await page.save();
    await waitFor(() => expect(page.reads()).toBe(2));
    expect(screen.queryByText(/stands at/)).not.toBeInTheDocument();
    await answerReads();
    expect(
      await screen.findByText('Thunder Orchard stands at Private Stud for 5,000 EQ.')
    ).toBeInTheDocument();
    expect(screen.queryByText(/stands at Public Stud/)).not.toBeInTheDocument();
  });

  it('says that he could not be read, and states no terms, when that read fails', async () => {
    const page = await openPage({ studStatus: atPublic, studFee: 500 });
    page.failReads();
    await page.save();
    expect(
      await screen.findByText("Can't reach the stable. Check your connection and try again.")
    ).toBeInTheDocument();
    expect(screen.queryByText(/stands at/)).not.toBeInTheDocument();
    expect(page.sent).toEqual([]);
  });

  it('says nothing about an older Save once the player has chosen something else', async () => {
    const page = await openPage({ studStatus: atPublic, studFee: 500 });
    const answerReads = page.holdReads();
    await page.save();
    await waitFor(() => expect(page.reads()).toBe(2));
    await page.choose('Private Stud');
    await answerReads();
    expect(screen.queryByText(/stands at/)).not.toBeInTheDocument();
  });
});
