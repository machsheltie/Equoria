/**
 * StaffPremiumTokens: the Owner gives a player Premium Tokens and takes them back in the Steward's
 * Office (Equoria-li9s4.2, owner rulings Q-DESK-468, 618, 619, 622).
 *
 * The real hooks over the real apiClient; MSW stands in for the server and keeps its books.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { server } from '@/test/msw/server';
import type { PlayerTokens, TokenGift } from '@/lib/api/staffPremiumTokens';
import StaffPremiumTokens from '../StaffPremiumTokens';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const staff = `${base}/api/v1/staff`;
const playerUrl = `${base}/api/v1/admin/premium-tokens/moon-1`;

let queryClient: QueryClient;
beforeEach(() => {
  window.sessionStorage.clear();
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
});

const gift = (extra: Partial<TokenGift> = {}): TokenGift => ({
  id: 7,
  tokens: 5,
  from: 'gift',
  givenAt: '2026-12-25T17:00:00.000Z',
  takenBack: null,
  ...extra,
});

/** What the server has for Moonrise; a test changes it the way the server would. */
function serve(extra: Partial<PlayerTokens> = {}) {
  const books: PlayerTokens = {
    username: 'Moonrise',
    isPlayer: true,
    balance: 0,
    gifts: [],
    ...extra,
  };
  server.use(
    http.post(`${staff}/roles/lookup`, () =>
      HttpResponse.json({ id: 'moon-1', username: 'Moonrise', role: 'user' })
    ),
    http.get(playerUrl, () => HttpResponse.json({ success: true, data: books }))
  );
  return books;
}

const refusal = (code: string, status: number) =>
  HttpResponse.json({ success: false, message: 'RAW-SERVER-TEXT', data: { code } }, { status });

async function find(onCheckinRequired = () => undefined as void) {
  render(
    <QueryClientProvider client={queryClient}>
      <StaffPremiumTokens onCheckinRequired={onCheckinRequired} />
    </QueryClientProvider>
  );
  const user = userEvent.setup();
  await user.type(screen.getByRole('textbox', { name: "Player's username" }), ' Moonrise ');
  await user.click(screen.getByRole('button', { name: 'Find' }));
  return user;
}

const again = 'Something went wrong on our end. Try again in a moment.';
const earlier = 'Your earlier gift already went through. Check the list before giving more.';
const amount = () => screen.findByRole('textbox', { name: 'Tokens to give' });
const button = (name: string) => screen.getByRole('button', { name });

describe('the player that was found', () => {
  it('has a balance, and each gift in words with its date', async () => {
    serve({
      balance: 1234,
      gifts: [
        gift({ id: 9, tokens: 1, from: 'showWin' }),
        gift({ id: 8, tokens: 4, from: 'membership' }),
        gift({ takenBack: { taken: 2, writtenOff: 3 } }),
      ],
    });
    await find();
    expect(await screen.findByText('Moonrise has 1,234 Premium Tokens.')).toBeInTheDocument();
    const list = within(screen.getByRole('region', { name: 'Tokens given to Moonrise' }));
    expect(list.getAllByRole('listitem').map((line) => line.textContent)).toEqual([
      '1 token, December 25, 2026Take back 1 of 1',
      '4 monthly tokens, December 25, 2026Take back 4 of 4',
      '5 tokens from you, December 25, 2026Taken back: 2. Written off: 3.',
    ]);
  });

  it('gets no form when the account is a staff account, but the old tokens can go', async () => {
    serve({ isPlayer: false, balance: 1, gifts: [gift({ tokens: 1 })] });
    await find();
    expect(await screen.findByText('Tokens go only to player accounts.')).toBeInTheDocument();
    expect(screen.getByText('Moonrise has 1 Premium Token.')).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Tokens to give' })).not.toBeInTheDocument();
    expect(button('Take back 1 of 1')).toBeEnabled();
  });
});

describe('a player who cannot be shown', () => {
  it('has no list and no button when no tokens were ever given', async () => {
    serve();
    await find();
    expect(await screen.findByText('Moonrise has no Premium Tokens.')).toBeInTheDocument();
    expect(screen.getByText('No tokens given yet.')).toBeInTheDocument();
    expect(screen.queryByText(/left to take back/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Take back/ })).not.toBeInTheDocument();
  });

  it('is not found when no player has that name', async () => {
    server.use(http.post(`${staff}/roles/lookup`, () => refusal('notFound', 404)));
    await find();
    expect(await screen.findByText('No player goes by that name.')).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Tokens to give' })).not.toBeInTheDocument();
    expect(screen.queryByText(/RAW-SERVER-TEXT/)).not.toBeInTheDocument();
  });

  it('is loading first, and can be read again after a failure', async () => {
    serve({ balance: 3 });
    let answer = () => undefined as void;
    const held = new Promise<void>((resolve) => {
      answer = resolve;
    });
    server.use(
      http.get(
        playerUrl,
        async () => {
          await held;
          return HttpResponse.json({ success: false, message: 'RAW-SERVER-TEXT' }, { status: 500 });
        },
        { once: true }
      )
    );
    const user = await find();
    expect(await screen.findByText("Loading the player's tokens")).toBeInTheDocument();
    answer();
    expect(await screen.findByText(again)).toBeInTheDocument();
    expect(screen.queryByText(/RAW-SERVER-TEXT/)).not.toBeInTheDocument();
    await user.click(button('Try Again'));
    expect(await screen.findByText('Moonrise has 3 Premium Tokens.')).toBeInTheDocument();
  });

  it('says so when the account is gone by the time the list is read', async () => {
    serve();
    server.use(http.get(playerUrl, () => refusal('playerNotFound', 404)));
    await find();
    expect(await screen.findByText('That player could not be found.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Try Again' })).not.toBeInTheDocument();
  });
});

describe('giving tokens', () => {
  /**
   * A server that gives once for each request id, refuses a page that has not seen the newest gift,
   * and can lose its answer.
   */
  function gifts(books: PlayerTokens) {
    const sent: { id: string | null; body: unknown }[] = [];
    const state = { loseAnswer: false };
    const done = new Map<string, { tokens: number; entryId: number }>();
    server.use(
      http.post(`${playerUrl}/gifts`, async ({ request }) => {
        const id = request.headers.get('Idempotency-Key') ?? '';
        const body = (await request.json()) as { tokens: number; lastGiftId: number | null };
        sent.push({ id, body });
        const before = done.get(id);
        if (before && before.tokens !== body.tokens) {
          return refusal('operationKeyReused', 409);
        }
        const newest = books.gifts.find((one) => one.from === 'gift')?.id ?? null;
        if (!before && newest !== body.lastGiftId) {
          return refusal('changedMeanwhile', 409);
        }
        const given = before ?? { tokens: body.tokens, entryId: 21 + done.size };
        if (!before) {
          done.set(id, given);
          books.balance += given.tokens;
          books.gifts = [gift({ id: given.entryId, tokens: given.tokens }), ...books.gifts];
        }
        if (state.loseAnswer) {
          state.loseAnswer = false;
          return HttpResponse.json({ success: false }, { status: 500 });
        }
        return HttpResponse.json({ success: true, data: given });
      })
    );
    return { sent, state };
  }

  it('names the amount on the button and gives once for a double click', async () => {
    const { sent } = gifts(serve({ balance: 2, gifts: [gift({ from: 'membership', tokens: 2 })] }));
    const user = await find();
    const box = await amount();
    expect(button('Give tokens')).toBeDisabled();
    await user.type(box, '5');
    await user.dblClick(button('Give 5 tokens'));
    expect(await screen.findByText('Moonrise has 7 Premium Tokens.')).toBeInTheDocument();
    // Monthly tokens are not a gift, so the page has seen no gift yet.
    expect(sent.map(({ body }) => body)).toEqual([{ tokens: 5, lastGiftId: null }]);
  });

  it('keeps the id when the amount is edited after a lost answer, and the next gift works', async () => {
    const { sent, state } = gifts(serve());
    state.loseAnswer = true;
    const user = await find();
    await user.type(await amount(), '5');
    await user.click(button('Give 5 tokens'));
    await screen.findByText('Moonrise has 5 Premium Tokens.');
    await user.clear(await amount());
    await user.type(await amount(), '7');
    await user.click(button('Give 7 tokens'));
    expect(await screen.findByText(earlier)).toBeInTheDocument();
    await waitFor(() => expect(button('Give 7 tokens')).toBeEnabled());
    await user.click(button('Give 7 tokens'));
    expect(await screen.findByText('Moonrise has 12 Premium Tokens.')).toBeInTheDocument();
    expect(sent[1].id).toBe(sent[0].id);
    expect(sent[2].id).not.toBe(sent[0].id);
  });

  it('gives once when the same amount is sent again after a lost answer, and says so', async () => {
    const { sent, state } = gifts(serve());
    state.loseAnswer = true;
    const user = await find();
    await user.type(await amount(), '5');
    await user.click(button('Give 5 tokens'));
    expect(await screen.findByText(again)).toBeInTheDocument();
    expect(await screen.findByText('Moonrise has 5 Premium Tokens.')).toBeInTheDocument();
    await user.click(button('Give 5 tokens'));
    expect(await screen.findByText(earlier)).toBeInTheDocument();
    expect(screen.getByText('Moonrise has 5 Premium Tokens.')).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    expect(sent[1].id).toBe(sent[0].id);
  });

  it('empties the amount once told it had gone through, so it is not given again', async () => {
    const { sent, state } = gifts(serve());
    state.loseAnswer = true;
    const user = await find();
    const box = await amount();
    await user.type(box, '5');
    await user.click(button('Give 5 tokens'));
    await screen.findByText('Moonrise has 5 Premium Tokens.');
    await waitFor(() => expect(button('Give 5 tokens')).toBeEnabled());
    await user.click(button('Give 5 tokens'));
    expect(await screen.findByText(earlier)).toBeInTheDocument();
    await waitFor(() => expect(box).toHaveValue(''));
    expect(button('Give tokens')).toBeDisabled();
    expect(screen.getByText(earlier)).toBeInTheDocument();
    expect(sent).toHaveLength(2);
  });

  it('gives a second gift an id of its own, and names the gift the page has seen', async () => {
    const { sent } = gifts(serve());
    const user = await find();
    await user.type(await amount(), '5');
    await user.click(button('Give 5 tokens'));
    await screen.findByText('Moonrise has 5 Premium Tokens.');
    await waitFor(() => expect(screen.getByLabelText('Tokens to give')).toHaveValue(''));
    await user.type(await amount(), '5');
    await user.click(button('Give 5 tokens'));
    expect(await screen.findByText('Moonrise has 10 Premium Tokens.')).toBeInTheDocument();
    expect(screen.queryByText(earlier)).not.toBeInTheDocument();
    expect(sent.map(({ body }) => body)).toEqual([
      { tokens: 5, lastGiftId: null },
      { tokens: 5, lastGiftId: 21 },
    ]);
    expect(sent[1].id).not.toBe(sent[0].id);
  });

  it('gives nothing when another tab gave first, then shows that gift', async () => {
    const books = serve();
    const { sent } = gifts(books);
    const user = await find();
    await user.type(await amount(), '5');
    books.balance = 5;
    books.gifts = [gift({ id: 15 })];
    await user.click(button('Give 5 tokens'));
    expect(await screen.findByText('This changed a moment ago. Look again.')).toBeInTheDocument();
    expect(await screen.findByText('Moonrise has 5 Premium Tokens.')).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    await user.click(button('Give 5 tokens'));
    expect(await screen.findByText('Moonrise has 10 Premium Tokens.')).toBeInTheDocument();
    expect(sent.map(({ body }) => body)).toEqual([
      { tokens: 5, lastGiftId: null },
      { tokens: 5, lastGiftId: 15 },
    ]);
  });

  it('offers no gift for an amount that is not one', async () => {
    const { sent } = gifts(serve());
    const user = await find();
    const box = await amount();
    for (const typed of ['0', '1.5', '-5', 'five', '2147483648']) {
      await user.clear(box);
      await user.type(box, `${typed}{Enter}`);
      expect(button('Give tokens')).toBeDisabled();
    }
    expect(screen.getByText('That is more tokens than one player can hold.')).toBeInTheDocument();
    await user.clear(box);
    await user.type(box, '2147483647');
    expect(button('Give 2,147,483,647 tokens')).toBeEnabled();
    expect(screen.queryByText(/more tokens than/)).not.toBeInTheDocument();
    expect(sent).toEqual([]);
  });

  it.each([
    ['playerNotFound', 404, 'That player could not be found.'],
    ['recipientNotAPlayer', 403, 'Tokens go only to player accounts.'],
    ['walletFull', 400, 'That is more tokens than one player can hold.'],
    ['changedMeanwhile', 409, 'This changed a moment ago. Look again.'],
  ])('says why when the server refuses it: %s', async (code, status, words) => {
    serve();
    server.use(http.post(`${playerUrl}/gifts`, () => refusal(code, status)));
    const user = await find();
    await user.type(await amount(), '5');
    await user.click(button('Give 5 tokens'));
    expect(await screen.findByText(words)).toBeInTheDocument();
    expect(screen.queryByText(/RAW-SERVER-TEXT/)).not.toBeInTheDocument();
  });

  it('hands a lapsed check-in back to the office', async () => {
    serve();
    server.use(
      http.post(`${playerUrl}/gifts`, () =>
        HttpResponse.json({ success: false, code: 'staffCheckinRequired' }, { status: 403 })
      )
    );
    const onCheckinRequired = vi.fn();
    const user = await find(onCheckinRequired);
    await user.type(await amount(), '5');
    await user.click(button('Give 5 tokens'));
    await waitFor(() => expect(onCheckinRequired).toHaveBeenCalled());
  });
});

describe('taking tokens back', () => {
  it('names what is left on the button, then says what was taken and written off', async () => {
    const books = serve({ balance: 2, gifts: [gift(), gift({ id: 6, tokens: 1 })] });
    server.use(
      http.post(`${playerUrl}/gifts/7/take-back`, () => {
        books.balance = 0;
        books.gifts = [gift({ takenBack: { taken: 2, writtenOff: 3 } }), books.gifts[1]];
        return HttpResponse.json({ success: true, data: { taken: 2, writtenOff: 3 } });
      })
    );
    const user = await find();
    await user.click(await screen.findByRole('button', { name: 'Take back 2 of 5' }));
    expect(await screen.findByText('Taken back: 2. Written off: 3.')).toBeInTheDocument();
    expect(screen.getByText('Moonrise has no tokens left to take back.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Take back/ })).not.toBeInTheDocument();
  });

  it.each([
    ['grantNotFound', 404, 'That gift could not be found.'],
    ['alreadyTakenBack', 409, 'That gift was already taken back.'],
  ])('says why when the server refuses it: %s', async (code, status, words) => {
    serve({ balance: 5, gifts: [gift()] });
    server.use(http.post(`${playerUrl}/gifts/7/take-back`, () => refusal(code, status)));
    const user = await find();
    await user.click(await screen.findByRole('button', { name: 'Take back 5 of 5' }));
    expect(await screen.findByText(words)).toBeInTheDocument();
    expect(screen.queryByText(/RAW-SERVER-TEXT/)).not.toBeInTheDocument();
  });

  it('shows what happened, and no error, when only the answer was lost', async () => {
    const books = serve({ balance: 5, gifts: [gift()] });
    server.use(
      http.post(`${playerUrl}/gifts/7/take-back`, () => {
        books.balance = 0;
        books.gifts = [gift({ takenBack: { taken: 5, writtenOff: 0 } })];
        return HttpResponse.json({ success: false }, { status: 500 });
      })
    );
    const user = await find();
    await user.click(await screen.findByRole('button', { name: 'Take back 5 of 5' }));
    expect(await screen.findByText('Taken back: 5. Written off: 0.')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText(again)).not.toBeInTheDocument());
  });
});
