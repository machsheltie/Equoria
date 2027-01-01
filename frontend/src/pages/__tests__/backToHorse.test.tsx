/**
 * After hiring from a horse's page, the way back to that horse (Equoria-hxt2t).
 *
 * Owner ruling 2026-12-25 (chat-1225-back-to-horse): "When a groom/rider/trainer is hired,
 * I should have the option to return to the horses page." An option: the page never moves
 * the player.
 *
 * Real pages, router, hooks and api-client; only the network is stubbed (MSW).
 */

import { afterEach, describe, it, expect } from 'vitest';
import { act, screen, waitFor, within } from '@testing-library/react';
import {
  gate,
  horse,
  ownGroom,
  ownRider,
  ownTrainer,
  serveStable,
  visit,
} from '@/test/stableStaff';

afterEach(() => window.history.replaceState(null, '', '/'));

const backLink = (name = 'Back to Comet') => screen.queryByRole('link', { name });
const where = () => screen.getByTestId('where').textContent;
const hireGroom = (name: string) => screen.findByRole('button', { name: `Hire ${name} Reed` });
const slip = () => screen.queryByTestId('staff-joined-slip');
/** Long enough for a wrong thing to have shown itself. */
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 60)));

type User = ReturnType<typeof visit>['user'];

async function openHireGrooms(user: User) {
  await user.click(screen.getByTestId('hire-tab'));
  await waitFor(async () => expect(await hireGroom('Ada')).toBeEnabled());
}
async function hireRider(user: User) {
  await user.click(await screen.findByTestId('returning-rider-1-hire'));
}
async function hireTrainer(user: User, name = 'Ada') {
  const button = await screen.findByTestId(`hire-button-offer${name}`);
  await waitFor(() => expect(button).toBeEnabled());
  await user.click(button);
}
async function pickHorse(user: User, name: string) {
  const picker = await screen.findByTestId('horse-picker-modal');
  await user.click(await within(picker).findByRole('button', { name: new RegExp(name) }));
}

describe('hiring a groom from a horse (Equoria-hxt2t)', () => {
  it('the first groom: the slip, then the window for that horse, then the news on the slip', async () => {
    serveStable();
    const { user } = visit('/grooms?horseId=9');
    await screen.findByText('No Grooms Hired');
    await openHireGrooms(user);
    await user.click(await hireGroom('Ada'));

    const dialog = await screen.findByTestId('assign-groom-modal');
    expect(slip()).toHaveTextContent('Ada ReedJoined your grooms.');
    expect(within(dialog).getByText('Comet')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('radio', { name: /Ada Reed/ }));
    await user.click(within(dialog).getByRole('button', { name: 'Assign groom' }));

    await waitFor(() =>
      expect(slip()).toHaveTextContent('Joined your grooms and now looks after Comet.')
    );
    expect(where()).toBe('/grooms?horseId=9');
    await user.click(backLink()!);
    expect(where()).toBe('/horses/9');
  });

  it('after Cancel the slip still offers the way back', async () => {
    serveStable();
    const { user } = visit('/grooms?horseId=9');
    await screen.findByText('No Grooms Hired');
    await openHireGrooms(user);
    await user.click(await hireGroom('Ada'));
    const dialog = await screen.findByTestId('assign-groom-modal');
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(slip()).toHaveTextContent('Joined your grooms.');
    expect(slip()).not.toHaveTextContent('looks after');
    expect(backLink()).toHaveAttribute('href', '/horses/9');
    await settle();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('a groom back for hire leaves the same slip', async () => {
    const state = serveStable();
    state.grooms = [ownGroom(5, 'Old Hand')];
    state.groomAssignments = [{ groomId: 5, foalId: 9 }];
    state.groomPool = [
      { ...ownGroom(76, 'Abel Marsh'), personalityLabel: 'Gentle', bio: null },
    ] as never;
    const { user } = visit('/grooms?horseId=9');
    await openHireGrooms(user);
    await user.click(await screen.findByTestId('returning-groom-76-hire'));
    await waitFor(() => expect(slip()).toHaveTextContent('Abel MarshJoined your grooms.'));
    expect(backLink()).toHaveAttribute('href', '/horses/9');
  });

  it('with grooms already, assigning one says so above Manage Grooms', async () => {
    const state = serveStable();
    state.grooms = [ownGroom(5, 'Nell Ward')];
    const { user } = visit('/grooms?horseId=9');
    const dialog = await screen.findByTestId('assign-groom-modal');
    await user.click(within(dialog).getByRole('radio', { name: /Nell Ward/ }));
    await user.click(within(dialog).getByRole('button', { name: 'Assign groom' }));

    const news = await screen.findByText('Nell Ward now looks after Comet.');
    // The window that had the keyboard's place is gone: the news has it.
    await waitFor(() => expect(news).toHaveFocus());
    expect(backLink()).toHaveAttribute('href', '/horses/9');
    expect(where()).toBe('/grooms?horseId=9');
  });

  it('the window does not open for a horse that has a groom, nor before that is known', async () => {
    const state = serveStable();
    state.grooms = [ownGroom(5, 'Nell Ward')];
    state.groomAssignments = [{ groomId: 5, foalId: 9 }];
    const reading = gate();
    state.held.groomAssignments = reading.wait;
    visit('/grooms?horseId=9');
    await waitFor(() => expect(state.reads.grooms).toBe(1));
    await settle();
    expect(screen.queryByTestId('assign-groom-modal')).not.toBeInTheDocument();
    reading.open();
    await screen.findByTestId('groom-grid');
    await settle();
    expect(screen.queryByTestId('assign-groom-modal')).not.toBeInTheDocument();
  });

  it('the window opens when who has a groom could not be read', async () => {
    const state = serveStable();
    state.grooms = [ownGroom(5, 'Nell Ward')];
    state.failing.groomAssignments = 500;
    visit('/grooms?horseId=9');
    expect(await screen.findByTestId('assign-groom-modal')).toBeInTheDocument();
  });
});

describe('hiring a rider from a horse (Equoria-hxt2t)', () => {
  it('opens on Hire Riders and leaves a slip with the way back', async () => {
    serveStable();
    const { user } = visit('/riders?horseId=9');
    await hireRider(user);

    await waitFor(() => expect(slip()).toHaveTextContent('Zoe ValeJoined your riders.'));
    // The words are the status line's to say; the link is everyone's.
    expect(backLink()!.closest('[aria-hidden="true"]')).toBeNull();
    expect(screen.getByText('Joined your riders.').closest('[aria-hidden="true"]')).not.toBeNull();
    expect(where()).toBe('/riders?horseId=9');
    await user.click(backLink()!);
    expect(where()).toBe('/horses/9');
  });

  it('Manage Riders: giving a rider the horse says so on their card, horse first in the list', async () => {
    const state = serveStable();
    state.riders = [ownRider(5, 'Zoe Vale')];
    const { user } = visit('/riders?horseId=12');
    await user.click(screen.getByTestId('manage-tab'));
    await user.click(await screen.findByTestId('assign-button-5'));
    const picker = await screen.findByTestId('horse-picker-modal');
    await within(picker).findByRole('button', { name: /Juniper/ });
    expect(within(picker).getAllByRole('button')[0]).toHaveTextContent('Juniper');
    await pickHorse(user, 'Juniper');

    const card = screen.getByTestId('rider-card-5');
    expect(await within(card).findByText('Now rides Juniper.')).toBeInTheDocument();
    expect(within(card).getByRole('link', { name: 'Back to Juniper' })).toHaveAttribute(
      'href',
      '/horses/12'
    );
  });
});

describe('hiring a trainer from a horse (Equoria-hxt2t)', () => {
  it('from the list: the slip says they train the horse, with the way back', async () => {
    serveStable();
    const { user } = visit('/trainers?horseId=9');
    await hireTrainer(user);
    await waitFor(() =>
      expect(slip()).toHaveTextContent('Ada ReedJoined your trainers and now trains Comet.')
    );
    expect(
      screen.getByText('Ada Reed has joined your trainers and now trains Comet.')
    ).toHaveAttribute('role', 'status');
    expect(where()).toBe('/trainers?horseId=9');
    expect(backLink()).toHaveAttribute('href', '/horses/9');
  });

  it('from the list with a chosen horse: the way back is to the horse chosen', async () => {
    serveStable();
    const { user } = visit('/trainers');
    await user.click(screen.getByTestId('hire-tab'));
    const choice = await screen.findByLabelText('Assign to which horse?');
    await within(choice).findByRole('option', { name: 'Juniper' });
    await user.selectOptions(choice, '12');
    await hireTrainer(user);
    await waitFor(() => expect(backLink('Back to Juniper')).toHaveAttribute('href', '/horses/12'));
  });

  it("the horse's present trainer is named above the cards, who would be replaced", async () => {
    const state = serveStable();
    state.trainers = [ownTrainer(5, 'Ada Finch')];
    state.trainerAssignments = [{ trainerId: 5, trainerName: 'Ada Finch', horseId: 9 }];
    visit('/trainers?horseId=9');
    expect(
      await screen.findByText('Comet: now with Ada Finch, who will be replaced')
    ).toBeInTheDocument();
  });

  it("from the trainer's own page: the news has the keyboard, the trail keeps the horse", async () => {
    serveStable();
    const { user } = visit('/trainers/offers/offerAda?horseId=9', { topTrail: true });
    await user.click(await screen.findByTestId('assign-trainer-button'));
    const confirm = await screen.findByTestId('confirm-assign-button');
    await waitFor(() => expect(confirm).toBeEnabled());
    await user.click(confirm);

    const news = await screen.findByText('Ada Reed now trains Comet.');
    await waitFor(() => expect(news).toHaveFocus());
    expect(backLink()).toHaveAttribute('href', '/horses/9');
    expect(
      within(screen.getByRole('navigation', { name: 'Breadcrumb' })).getByRole('link', {
        name: 'Trainers',
      })
    ).toHaveAttribute('href', '/trainers?horseId=9');
  });

  it('a trainer page whose trainer has gone still offers the way back', async () => {
    serveStable();
    visit('/trainers/offers/offerGone?horseId=9');
    await screen.findByText('Trainer Not Found');
    await waitFor(() => expect(backLink()).toHaveAttribute('href', '/horses/9'));
  });

  it('My Trainers: giving a trainer the horse says so on their card', async () => {
    const state = serveStable();
    state.trainers = [ownTrainer(5, 'Bram Holt'), ownTrainer(6, 'Ada Finch')];
    const { user } = visit('/trainers?horseId=9');
    await user.click(await screen.findByRole('button', { name: 'Choose one of my trainers' }));
    await user.click(await screen.findByTestId('assign-button-5'));
    await pickHorse(user, 'Comet');

    const card = screen.getByTestId('trainer-card-5');
    expect(await within(card).findByText('Now trains Comet.')).toBeInTheDocument();
    expect(within(card).getByRole('link', { name: 'Back to Comet' })).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Back to Comet' })).toHaveLength(1);
    expect(where()).toBe('/trainers?horseId=9');
  });

  it('Browse Trainer Marketplace goes to the list and keeps the horse', async () => {
    serveStable();
    const { user } = visit('/trainers?horseId=9');
    await user.click(screen.getByTestId('manage-tab'));
    await user.click(await screen.findByRole('button', { name: 'Browse Trainer Marketplace' }));
    expect(await screen.findByTestId('trainer-list')).toBeInTheDocument();
    expect(where()).toBe('/trainers?horseId=9');
  });
});

describe('the wrong horse is never offered (Equoria-hxt2t)', () => {
  it.each(['/riders', '/riders?horseId=0', '/riders?horseId=abc'])(
    '%s: the news without a link',
    async (url) => {
      serveStable();
      const { user } = visit(url);
      await user.click(screen.getByTestId('hire-tab'));
      await hireRider(user);
      await screen.findByText('Joined your riders.');
      await settle();
      expect(screen.queryByRole('link', { name: /^Back to/ })).not.toBeInTheDocument();
    }
  );

  it('a horse that is not hers: no link after a rider hire', async () => {
    serveStable();
    const { user } = visit('/riders?horseId=77');
    await hireRider(user);
    await screen.findByText('Joined your riders.');
    await settle();
    expect(screen.queryByRole('link', { name: /^Back to/ })).not.toBeInTheDocument();
  });

  it('a horse that is not hers: the trainer list asks which horse, and hires for that one', async () => {
    const state = serveStable();
    const { user } = visit('/trainers?horseId=77');
    const choice = await screen.findByLabelText('Assign to which horse?');
    expect(
      screen.getByText('The horse you came from is not in your stable. Choose another.')
    ).toBeInTheDocument();
    expect(screen.getByTestId('hire-button-offerAda')).toBeDisabled();
    await user.selectOptions(choice, '12');
    await hireTrainer(user);
    await waitFor(() => expect(backLink('Back to Juniper')).toBeInTheDocument());
    expect(state.asked).toEqual([{ marketplaceId: 'offerAda', horseId: 12 }]);
  });

  it("a horse that is not hers: so does the trainer's own page", async () => {
    serveStable();
    const { user } = visit('/trainers/offers/offerAda?horseId=77');
    await user.click(await screen.findByTestId('assign-trainer-button'));
    const dialog = await screen.findByTestId('assign-trainer-dialog');
    expect(await within(dialog).findByRole('combobox', { name: 'Which horse?' })).toBeVisible();
    expect(
      within(dialog).getByText('The horse you came from is not in your stable. Choose another.')
    ).toBeInTheDocument();
  });

  it('sold while she was choosing: the refusal stays on its card and the list asks again', async () => {
    const state = serveStable();
    const { user } = visit('/trainers?horseId=9');
    await screen.findByTestId('hire-button-offerAda');
    state.horses = [horse(12, 'Juniper')];
    state.refusal = { status: 404 };
    await hireTrainer(user);
    expect(await screen.findByLabelText('Assign to which horse?')).toBeInTheDocument();
    expect(
      within(screen.getByTestId('trainer-card-offerAda')).getByRole('alert')
    ).toBeInTheDocument();
    expect(slip()).not.toBeInTheDocument();
  });

  it('no link while the stable is being read, then its name', async () => {
    const state = serveStable();
    const reading = gate();
    state.held.horses = reading.wait;
    const { user } = visit('/riders?horseId=9');
    await hireRider(user);
    await screen.findByText('Joined your riders.');
    expect(screen.queryByRole('link', { name: /^Back to/ })).not.toBeInTheDocument();
    reading.open();
    await waitFor(() => expect(backLink()).toBeInTheDocument());
  });

  it('the stable failed to load: "Back to the horse", to the horse in the address', async () => {
    const state = serveStable();
    state.failing.horses = 500;
    const { user } = visit('/riders?horseId=9');
    await hireRider(user);
    await waitFor(() => expect(backLink('Back to the horse')).toHaveAttribute('href', '/horses/9'));
  });
});

describe('when the offer comes and goes (Equoria-hxt2t)', () => {
  it('a refused hire offers nothing, the next good hire does, the next choice clears it', async () => {
    const state = serveStable();
    state.refusal = { status: 400, code: 'rosterCapReached' };
    const { user } = visit('/riders?horseId=9');
    await hireRider(user);
    const card = screen.getByTestId('returning-rider-1');
    expect(await within(card).findByRole('alert')).toHaveTextContent(/roster/i);
    expect(slip()).not.toBeInTheDocument();
    expect(backLink()).not.toBeInTheDocument();

    state.refusal = null;
    await hireRider(user);
    await waitFor(() => expect(backLink()).toBeInTheDocument());
    await user.selectOptions(screen.getByTestId('sort-select'), 'name');
    expect(backLink()).not.toBeInTheDocument();
  });

  it('a reload forgets the slip and remembers the horse', async () => {
    serveStable();
    const first = visit('/riders?horseId=9');
    await hireRider(first.user);
    await waitFor(() => expect(backLink()).toBeInTheDocument());
    first.unmount();

    const { user } = visit('/riders?horseId=9');
    await screen.findByTestId('returning-rider-2-hire');
    expect(slip()).not.toBeInTheDocument();
    await user.click(screen.getByTestId('returning-rider-2-hire'));
    await waitFor(() => expect(backLink()).toBeInTheDocument());
  });
});

describe('who trains the horse, just after a hire (Equoria-hxt2t, review 1)', () => {
  it('the new trainer is not called the one to be replaced, until she chooses again', async () => {
    serveStable();
    const { user } = visit('/trainers?horseId=9');
    await hireTrainer(user);
    expect(await screen.findByText('Comet is now with Ada Reed.')).toHaveAttribute(
      'role',
      'status'
    );
    await settle();
    expect(screen.queryByText(/will be replaced/)).not.toBeInTheDocument();

    // Choosing another trainer for a horse that has one: the warning is due.
    await user.selectOptions(screen.getByTestId('sort-select'), 'rate-asc');
    expect(
      await screen.findByText('Comet: now with Ada Reed, who will be replaced')
    ).toBeInTheDocument();
  });

  it('the trainer just replaced is not named again, though the newest list never came', async () => {
    const state = serveStable();
    state.trainers = [ownTrainer(5, 'Ada Finch')];
    state.trainerAssignments = [{ trainerId: 5, trainerName: 'Ada Finch', horseId: 9 }];
    const { user } = visit('/trainers?horseId=9');
    await screen.findByText('Comet: now with Ada Finch, who will be replaced');
    state.failing.trainerAssignments = 500;
    await hireTrainer(user, 'Bea');
    expect(await screen.findByText('Comet is now with Bea Reed.')).toBeInTheDocument();
    await settle();
    expect(screen.queryByText(/Ada Finch/)).not.toBeInTheDocument();
  });
});

describe('the assignment worked and the next read failed (Equoria-hxt2t, review 1)', () => {
  it('a groom: the news and the way back stay', async () => {
    const state = serveStable();
    state.grooms = [ownGroom(5, 'Nell Ward')];
    const { user } = visit('/grooms?horseId=9');
    const dialog = await screen.findByTestId('assign-groom-modal');
    state.failing.groomAssignments = 500;
    const readBefore = state.reads.groomAssignments!;
    await user.click(within(dialog).getByRole('radio', { name: /Nell Ward/ }));
    await user.click(within(dialog).getByRole('button', { name: 'Assign groom' }));

    await waitFor(() => expect(state.reads.groomAssignments).toBeGreaterThan(readBefore));
    await settle();
    expect(screen.getByText('Nell Ward now looks after Comet.')).toBeInTheDocument();
    expect(backLink()).toHaveAttribute('href', '/horses/9');
  });

  it('a rider: the news and the way back stay on their card', async () => {
    const state = serveStable();
    state.riders = [ownRider(5, 'Zoe Vale')];
    const { user } = visit('/riders?horseId=9');
    await user.click(screen.getByTestId('manage-tab'));
    await user.click(await screen.findByTestId('assign-button-5'));
    state.failing.riderAssignments = 500;
    await pickHorse(user, 'Comet');

    await screen.findByText("The newest list of your riders didn't load.");
    const card = screen.getByTestId('rider-card-5');
    expect(within(card).getByText('Now rides Comet.')).toBeInTheDocument();
    expect(within(card).getByRole('link', { name: 'Back to Comet' })).toBeInTheDocument();
  });

  it('a trainer: the news and the way back stay on their card, until a list says otherwise', async () => {
    const state = serveStable();
    state.trainers = [ownTrainer(5, 'Bram Holt'), ownTrainer(6, 'Ada Finch')];
    const { user } = visit('/trainers?horseId=9');
    await user.click(await screen.findByRole('button', { name: 'Choose one of my trainers' }));
    await user.click(await screen.findByTestId('assign-button-5'));
    state.failing.trainerAssignments = 500;
    await pickHorse(user, 'Comet');

    await screen.findByText("The newest list of your trainers didn't load.");
    const card = screen.getByTestId('trainer-card-5');
    expect(within(card).getByText('Now trains Comet.')).toBeInTheDocument();
    expect(within(card).getByRole('link', { name: 'Back to Comet' })).toBeInTheDocument();

    // Given to somebody else in another tab: the first list that loads ends the news.
    state.trainerAssignments = [{ trainerId: 6, trainerName: 'Ada Finch', horseId: 9 }];
    state.failing = {};
    await user.click(screen.getByRole('button', { name: 'Try Again' }));
    await waitFor(() => expect(screen.queryByText('Now trains Comet.')).not.toBeInTheDocument());
    expect(backLink()).not.toBeInTheDocument();
  });
});

describe('who trains the horse, after a hire whose re-read failed (Equoria-am134)', () => {
  const replaced = (horseName: string, trainer: string) =>
    `${horseName}: now with ${trainer}, who will be replaced`;
  const sortAgain = (user: User) =>
    user.selectOptions(screen.getByTestId('sort-select'), 'rate-asc');
  /** The status lines a screen reader would speak. */
  const spoken = () =>
    screen
      .getAllByRole('status')
      .filter((line) => line.textContent !== '' && line.getAttribute('aria-live') !== 'off')
      .map((line) => line.textContent);

  /** Comet's page, Bea Reed hired, and no list of who trains whom read since. */
  async function hireBeaUnread(earlier?: string) {
    const state = serveStable();
    if (earlier) {
      state.trainers = [ownTrainer(5, earlier)];
      state.trainerAssignments = [{ trainerId: 5, trainerName: earlier, horseId: 9 }];
    }
    const page = visit('/trainers?horseId=9');
    await screen.findByTestId('hire-button-offerBea');
    if (earlier) await screen.findByText(replaced('Comet', earlier));
    await waitFor(() => expect(state.reads.trainerAssignments).toBe(1));
    await settle();
    state.failing.trainerAssignments = 500;
    await hireTrainer(page.user, 'Bea');
    await screen.findByText('Comet is now with Bea Reed.');
    await settle();
    return { state, ...page };
  }

  it('choosing again still names the trainer just hired, not the one before', async () => {
    const { user } = await hireBeaUnread('Ada Finch');
    await sortAgain(user);
    expect(screen.getByText(replaced('Comet', 'Bea Reed'))).toBeInTheDocument();
    expect(screen.queryByText(/Ada Finch/)).not.toBeInTheDocument();
  });

  it('with no trainer before, the line does not go blank', async () => {
    const { user } = await hireBeaUnread();
    await sortAgain(user);
    expect(screen.getByText(replaced('Comet', 'Bea Reed'))).toBeInTheDocument();
  });

  it('a switch to Manage Trainers and back still names the trainer just hired', async () => {
    const { user } = await hireBeaUnread('Ada Finch');
    await user.click(screen.getByTestId('manage-tab'));
    await waitFor(() => expect(screen.queryByTestId('sort-select')).not.toBeInTheDocument());
    await user.click(screen.getByTestId('hire-tab'));
    expect(await screen.findByText(replaced('Comet', 'Bea Reed'))).toBeInTheDocument();
    expect(screen.queryByText(/now with Ada Finch/)).not.toBeInTheDocument();
  });

  it('two horses, one hire each: each keeps its own trainer', async () => {
    const state = serveStable();
    const { user } = visit('/trainers');
    await user.click(screen.getByTestId('hire-tab'));
    const choice = await screen.findByLabelText('Assign to which horse?');
    await within(choice).findByRole('option', { name: 'Juniper' });
    await waitFor(() => expect(state.reads.trainerAssignments).toBe(1));
    await settle();
    state.failing.trainerAssignments = 500;

    await user.selectOptions(choice, '9');
    await hireTrainer(user, 'Ada');
    await screen.findByText('Comet is now with Ada Reed.');
    await user.selectOptions(choice, '12');
    await hireTrainer(user, 'Bea');
    await screen.findByText('Juniper is now with Bea Reed.');

    await user.selectOptions(choice, '9');
    expect(screen.getByText(replaced('Comet', 'Ada Reed'))).toBeInTheDocument();
    await user.selectOptions(choice, '12');
    expect(screen.getByText(replaced('Juniper', 'Bea Reed'))).toBeInTheDocument();
  });

  it('a list read after the hire wins over the memory of it', async () => {
    const { state, user, qc } = await hireBeaUnread('Ada Finch');
    // Given to somebody else in another tab, and this page reads the list again.
    state.trainerAssignments = [{ trainerId: 6, trainerName: 'Cy Stone', horseId: 9 }];
    state.failing = {};
    await act(() => qc.invalidateQueries({ queryKey: ['trainers', 'assignments'] }));
    await sortAgain(user);
    expect(await screen.findByText(replaced('Comet', 'Cy Stone'))).toBeInTheDocument();
    expect(screen.queryByText(/now with Bea Reed/)).not.toBeInTheDocument();
  });

  it('a hire is announced once, and the next choice is heard again', async () => {
    const { user } = await hireBeaUnread();
    expect(spoken()).toEqual(['Bea Reed has joined your trainers and now trains Comet.']);
    await sortAgain(user);
    expect(spoken()).toEqual([replaced('Comet', 'Bea Reed')]);
  });
});
