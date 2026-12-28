/**
 * Tonight's Care and the Almanac fold away beside the horses (Equoria-7ho8q.6.14;
 * Stacey, 2026-12-28: "make the right side bar with the almanac and tonights care
 * collapsible as it eats up space").
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  beside,
  cards,
  go,
  horse,
  never,
  nowSays,
  open,
  player,
  screenIs,
  serve,
  sheet,
} from './stablePageHelpers';

const allCards = () => waitFor(() => expect(cards()).toHaveLength(5));
const care = () => within(beside()!);
const hide = () => screen.queryByRole('button', { name: "Hide Tonight's Care and the Almanac" });
const show = () => screen.queryByRole('button', { name: "Show Tonight's Care and the Almanac" });
const stablePage = () => document.querySelector('.stable-page')!;

async function openPage() {
  open();
  await allCards();
  await waitFor(() => expect(beside()).toBeInTheDocument());
}

/** With the keyboard: focus and all. */
async function press(button: HTMLElement | null) {
  button!.focus();
  await userEvent.keyboard('{Enter}');
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  screenIs(1440);
  serve();
});
afterEach(() => vi.restoreAllMocks());

describe("folding Tonight's Care", () => {
  it('stands open at first, folds away with one button, and opens again', async () => {
    await openPage();
    expect(hide()).toHaveAttribute('aria-expanded', 'true');
    expect(care().getByRole('heading', { name: 'The Almanac' })).toBeInTheDocument();
    expect(stablePage()).not.toHaveAttribute('data-care-folded');

    await press(hide());
    expect(show()).toHaveAttribute('aria-expanded', 'false');
    expect(hide()).toBeNull();
    expect(care().queryByRole('link')).toBeNull();
    expect(care().queryByRole('heading', { name: 'The Almanac' })).toBeNull();
    expect(stablePage()).toHaveAttribute('data-care-folded');
    expect(cards()).toHaveLength(5);

    await press(show());
    expect(hide()).toHaveAttribute('aria-expanded', 'true');
    expect(care().getByRole('heading', { name: 'The Almanac' })).toBeInTheDocument();
    expect(stablePage()).not.toHaveAttribute('data-care-folded');
  });

  it('keeps focus on the button both ways', async () => {
    await openPage();
    await press(hide());
    expect(show()).toHaveFocus();
    await press(show());
    expect(hide()).toHaveFocus();
  });

  it('still says how many horses need care, and follows them', async () => {
    await openPage();
    await press(hide());
    expect(care().getByText('2')).toBeInTheDocument();
    expect(show()).toHaveAccessibleDescription('2 horses need care');
    cleanup();

    serve({ horses: [horse(1, 'Aster', { lastShod: null }), horse(2, 'Birch')] });
    open();
    await waitFor(() => expect(show()).toHaveAccessibleDescription('1 horse needs care'));
  });

  it('shows a dash, never 0, until the horses are known', async () => {
    await openPage();
    await press(hide());
    cleanup();
    serve({ horses: never });
    open();
    await waitFor(() => expect(show()).toHaveAccessibleDescription('– not known yet'));
    expect(care().queryByText('0')).toBeNull();
  });

  it('is skipped to folded and open, and the skip changes nothing', async () => {
    await openPage();
    const skip = () => screen.getByRole('link', { name: "Skip to Tonight's Care" });
    await press(hide());
    await press(skip());
    expect(show()).toHaveFocus();
    await press(show());
    await press(skip());
    expect(care().getByRole('heading', { name: "Tonight's Care" })).toHaveFocus();
  });

  it('gives Refine its room, and is out of reach under it', async () => {
    await openPage();
    await press(hide());
    await press(screen.getByRole('button', { name: 'Refine' }));
    await waitFor(() => expect(beside()).toHaveAttribute('inert'));
    expect(stablePage()).not.toHaveAttribute('data-care-folded');
    expect(stablePage()).toHaveAttribute('data-care-beside');
  });

  it('takes the second half of a double click for no press of its own', async () => {
    const user = userEvent.setup();
    await openPage();
    await user.dblClick(hide()!);
    expect(show()).toBeInTheDocument();
  });
});

describe('the choice is remembered', () => {
  it('after another page, after a reload, and once open again', async () => {
    await openPage();
    await press(hide());
    await go('/bank');
    expect(screen.getByText('Elsewhere')).toBeInTheDocument();
    await go('/');
    await allCards();
    expect(show()).toBeInTheDocument();

    cleanup();
    sessionStorage.clear(); // a new tab, or the browser opened again
    await openPage();
    await waitFor(() => expect(show()).toBeInTheDocument());

    await press(show());
    cleanup();
    await openPage();
    expect(hide()).toBeInTheDocument();
  });

  it('for each player on their own', async () => {
    await openPage();
    await press(hide());
    cleanup();

    nowSays({ user: player('playerB') });
    await openPage();
    await screen.findByText('Lvl 18');
    expect(hide()).toBeInTheDocument();
    cleanup();

    nowSays({ user: player('playerA') });
    await openPage();
    await waitFor(() => expect(show()).toBeInTheDocument());
  });

  it('folds even where the browser keeps nothing', async () => {
    await openPage();
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    await press(hide());
    expect(show()).toHaveFocus();
  });
});

it('changes nothing on a narrower screen: the sheet has no such button', async () => {
  await openPage();
  await press(hide());
  cleanup();

  screenIs(1024);
  open();
  await allCards();
  expect(beside()).toBeNull();
  expect(stablePage()).not.toHaveAttribute('data-care-folded');
  await press(screen.getByRole('button', { name: /3\/4 Fed/ }));
  expect(within(sheet()!).getByRole('heading', { name: 'The Almanac' })).toBeInTheDocument();
  expect(hide()).toBeNull();
  expect(show()).toBeNull();
});
