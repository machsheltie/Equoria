/**
 * Where a hire's answer stands, and where the keyboard stands after it, for new grooms,
 * grooms back for hire and trainers (Equoria-k47sw; riders: Equoria-srgmd).
 *
 * Real pages, hooks and api-client; only the network is stubbed (MSW).
 */

import { afterEach, describe, it, expect } from 'vitest';
import { act, screen, waitFor, within } from '@testing-library/react';
import { gate, offer, poolGroom, serveStable, visit } from '@/test/stableStaff';
import type { StableState } from '@/test/stableStaff';

afterEach(() => window.history.replaceState(null, '', '/'));

const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 60)));

/** New grooms and trainers: the same promises on two pages. */
const lists = [
  {
    who: 'groom',
    url: '/grooms',
    offers: 'groomOffers' as const,
    news: 'Bea Reed has joined your grooms.',
    card: (name: string) => screen.queryByTestId(`groom-card-offer${name}`),
    hire: (name: string) => screen.queryByRole('button', { name: `Hire ${name} Reed` }),
    refresh: 'refresh-button',
    place: 'groom-marketplace',
  },
  {
    who: 'trainer',
    url: '/trainers?horseId=9',
    offers: 'trainerOffers' as const,
    news: 'Bea Reed has joined your trainers and now trains Comet.',
    card: (name: string) => screen.queryByTestId(`trainer-card-offer${name}`),
    hire: (name: string) => screen.queryByRole('button', { name: `Assign Trainer ${name} Reed` }),
    refresh: 'refresh-marketplace-button',
    place: 'trainer-marketplace',
  },
];

describe.each(lists)('hiring a new $who (Equoria-k47sw)', (list) => {
  const { url, offers, news, card, hire } = list;
  async function open(change?: (_state: StableState) => void) {
    const state = serveStable();
    change?.(state);
    const { user } = visit(url);
    await user.click(await screen.findByTestId('hire-tab'));
    const [{ firstName }] = state[offers];
    await waitFor(() => expect(hire(firstName)).toBeEnabled());
    return { state, user };
  }

  it('a refusal shows on its card though a filter change left the card out', async () => {
    const answer = gate();
    const { state, user } = await open((s) => {
      s.answer = answer.wait;
      s.refusal = { status: 400, code: 'rosterCapReached' };
    });
    await user.click(hire('Bea')!);
    await user.selectOptions(screen.getByTestId('star-level-filter'), 'expert');
    // On its way: its answer has yet to come, so the card stays.
    expect(card('Bea')).toBeInTheDocument();
    expect(card('Ada')).not.toBeInTheDocument();
    answer.open();

    const alert = await within(card('Bea')!).findByRole('alert');
    expect(alert).toHaveTextContent(/roster/i);
    expect(hire('Bea')).toBeEnabled();
    expect(screen.queryByText(/RAW-SERVER-TEXT/)).not.toBeInTheDocument();
    expect(state.asked).toHaveLength(1);

    // It belongs to that click: the next choice clears it.
    await user.selectOptions(screen.getByTestId('star-level-filter'), 'novice');
    expect(card('Bea')).not.toBeInTheDocument();
    await user.selectOptions(screen.getByTestId('star-level-filter'), 'all');
    expect(within(card('Bea')!).queryByRole('alert')).not.toBeInTheDocument();
  });

  it('the news still comes when the filter changed during the hire', async () => {
    const answer = gate();
    const { user } = await open((s) => {
      s.answer = answer.wait;
    });
    await user.click(hire('Bea')!);
    await user.selectOptions(screen.getByTestId('star-level-filter'), 'expert');
    answer.open();
    expect(await screen.findByText(news)).toBeInTheDocument();
    expect(card('Bea')).not.toBeInTheDocument();
  });

  it('the refusal takes the keyboard when its button cannot', async () => {
    const { state, user } = await open((s) => {
      s.refusal = { status: 404 };
    });
    hire('Bea')!.focus();
    // Gone from the list by the time it is read again.
    state[offers] = [offer('Ada'), offer('Cal')];
    await user.keyboard('{Enter}');
    await within(await waitFor(() => card('Bea')!)).findByRole('alert');
    if (list.who === 'trainer') {
      // The reloaded list no longer has them: the reason stands in the button's place.
      await waitFor(() => expect(hire('Bea')).not.toBeInTheDocument());
      expect(within(card('Bea')!).getByRole('alert')).toBeInTheDocument();
      await waitFor(() => expect(document.body).not.toHaveFocus());
      expect(card('Bea')).toContainElement(document.activeElement as HTMLElement);
    }
  });

  it("the keyboard goes to the name in the hired one's place, never to a button that pays", async () => {
    const { user } = await open();
    hire('Bea')!.focus();
    await user.keyboard('{Enter}');

    await screen.findByText(news);
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Cal Reed' })).toHaveFocus());
    const grid = within(screen.getByTestId(list.place));
    const slip = grid.getByTestId('staff-joined-slip');
    expect(slip.nextElementSibling).toBe(card('Cal'));
    expect(slip.previousElementSibling).toBe(card('Ada'));
  });

  it('the last one hired leaves the keyboard on the list', async () => {
    const { user } = await open((s) => {
      s[offers] = [offer('Bea')];
    });
    hire('Bea')!.focus();
    await user.keyboard('{Enter}');
    await screen.findByText(news);
    await waitFor(() => expect(screen.getByTestId(list.place)).toHaveFocus());
    expect(screen.getByTestId('staff-joined-slip')).toBeVisible();
    expect(screen.queryByText(/No Grooms Available|No Trainers Match/)).not.toBeInTheDocument();
  });

  it('leaves the keyboard alone when the player has moved on', async () => {
    const answer = gate();
    const { user } = await open((s) => {
      s.answer = answer.wait;
    });
    await user.click(hire('Bea')!);
    screen.getByTestId('sort-select').focus();
    answer.open();
    await screen.findByText(news);
    await settle();
    expect(screen.getByTestId('sort-select')).toHaveFocus();
  });

  it('Refresh stays off until the paid-for list has answered', async () => {
    const { state, user } = await open();
    const reload = gate();
    state.held[offers] = reload.wait;
    await user.click(screen.getByTestId(list.refresh));
    await waitFor(() => expect(state.reads[offers]).toBe(2));
    await settle();
    expect(screen.getByTestId(list.refresh)).toBeDisabled();
    reload.open();
    await waitFor(() => expect(screen.getByTestId(list.refresh)).toBeEnabled());
  });

  it('a failed reload keeps the cards and says so, with one Try Again', async () => {
    const { state, user } = await open();
    state.failing[offers] = 500;
    await user.click(screen.getByTestId(list.refresh));
    expect(
      await screen.findByText(`The newest list of ${list.who}s didn't load.`)
    ).toBeInTheDocument();
    expect(hire('Ada')).toBeEnabled();

    state.failing = {};
    await user.click(screen.getByRole('button', { name: 'Try Again' }));
    await waitFor(() => expect(screen.queryByText(/didn't load/)).not.toBeInTheDocument());
    // Its place goes to the page's own words, never to Refresh, which pays.
    expect(document.activeElement?.tagName).toBe('H2');
  });
});

describe('the two kinds of groom in one list (Equoria-k47sw)', () => {
  async function open(change?: (_state: StableState) => void) {
    const state = serveStable();
    state.groomPool = [poolGroom(76, 'Abel Marsh'), poolGroom(77, 'Zed Marsh')];
    change?.(state);
    const { user } = visit('/grooms');
    await user.click(await screen.findByTestId('hire-tab'));
    await screen.findByTestId('returning-groom-76-hire');
    await screen.findByRole('button', { name: 'Hire Ada Reed' });
    return { state, user };
  }
  const newGroom = () => screen.getByRole('button', { name: 'Hire Ada Reed' });
  const back = () => screen.getByTestId('returning-groom-77-hire');

  it.each([
    ['a new groom', newGroom],
    ['a groom back for hire', back],
  ])('while %s is being hired nobody else can be', async (_who, button) => {
    const answer = gate();
    const { state, user } = await open((s) => {
      s.answer = answer.wait;
    });
    await user.click(button());
    await waitFor(() => expect(state.asked).toHaveLength(1));
    expect(newGroom()).toBeDisabled();
    expect(back()).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Hire Bea Reed' })).toBeDisabled();
    answer.open();
    await waitFor(() => expect(screen.getByTestId('staff-joined-slip')).toBeInTheDocument());
  });

  it("a groom back for hire: the keyboard goes to the next name in the list's order", async () => {
    const { user } = await open();
    screen.getByTestId('returning-groom-76-hire').focus();
    await user.keyboard('{Enter}');
    await screen.findByText('Abel Marsh has joined your grooms.');
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Ada Reed' })).toHaveFocus());
  });
});
