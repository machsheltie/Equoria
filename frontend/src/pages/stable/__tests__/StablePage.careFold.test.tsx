/**
 * Tonight's Care and the Almanac fold away beside the horses (Equoria-7ho8q.6.14;
 * Stacey, 2026-12-28: "make the right side bar with the almanac and tonights care
 * collapsible as it eats up space").
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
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
  seen,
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

const wait = (ms: number) => act(() => new Promise((resolve) => setTimeout(resolve, ms)));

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

describe('a second press as it opens again (Equoria-f0wo0)', () => {
  const at = { clientX: 1238, clientY: 215 };
  const pressAt = (target: Element, detail: number, place = at) => {
    fireEvent.mouseDown(target, { detail, ...place });
    fireEvent.click(target, { detail, ...place });
  };
  /** The strip pressed once: the vet's link now stands under the pointer. */
  async function opened() {
    serve({ horses: [horse(1, 'Aster', { displayedHealth: 'Bad', vetHealth: 'Bad' })] });
    open();
    await waitFor(() => expect(hide()).toBeInTheDocument());
    await press(hide());
    await wait(420); // the fold's own double click is over
    pressAt(show()!, 1);
    expect(hide()).toBeInTheDocument();
    return care()
      .getAllByRole('link')
      .find((link) => link.getAttribute('href')?.startsWith('/vet'))!;
  }

  it('is no press of the vet link when it is a slow double click', async () => {
    const vet = await opened();
    await wait(470); // Windows lets half a second pass between the two
    pressAt(vet, 2);
    expect(seen.address).toBe('/');
  });

  it('is no press of the vet link when the pointer has not moved', async () => {
    const vet = await opened();
    await wait(550);
    pressAt(vet, 1);
    expect(seen.address).toBe('/');
  });

  it('follows the vet link once the player has moved to it, or a moment later', async () => {
    const vet = await opened();
    await wait(450);
    pressAt(vet, 1, { clientX: 1200, clientY: 215 });
    expect(seen.address).toBe('/vet?horseId=1');
    cleanup();

    const again = await opened();
    await wait(1050);
    pressAt(again, 1);
    expect(seen.address).toBe('/vet?horseId=1');
  });
});

it('counts a press again, though the one before came too soon after the turn', async () => {
  await openPage();
  await press(hide());
  const refine = screen.getByRole('button', { name: 'Refine' });
  const place = { clientX: 700, clientY: 437 };
  fireEvent.mouseDown(refine, { detail: 1, ...place });
  fireEvent.click(refine, { detail: 1, ...place });
  expect(refine).toHaveAttribute('aria-expanded', 'false');
  await wait(450);
  fireEvent.mouseDown(refine, { detail: 2, ...place });
  fireEvent.click(refine, { detail: 2, ...place });
  await waitFor(() => expect(refine).toHaveAttribute('aria-expanded', 'true'));
});

it('can be folded again at once where it was opened', async () => {
  await openPage();
  await press(hide());
  await wait(420);
  const place = { clientX: 1238, clientY: 80 };
  fireEvent.mouseDown(show()!, { detail: 1, ...place });
  fireEvent.click(show()!, { detail: 1, ...place });
  await wait(450);
  fireEvent.mouseDown(hide()!, { detail: 1, ...place });
  fireEvent.click(hide()!, { detail: 1, ...place });
  expect(show()).toBeInTheDocument();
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
