/**
 * The horse pickers on My Trainers, My Riders and My Grooms, by keyboard (Equoria-zygxz):
 * opening one moves the keyboard into it, Tab stays inside, Escape closes it, and the
 * keyboard goes back to the button that opened it. One Back press closes it too.
 *
 * Real pages, router, hooks and history; only the network is stubbed (MSW).
 */

import { afterEach, describe, it, expect } from 'vitest';
import { act, screen, waitFor, within } from '@testing-library/react';
import { gate, ownGroom, ownRider, ownTrainer, serveStable, visit } from '@/test/stableStaff';

afterEach(() => window.history.replaceState(null, '', '/'));

const pages = [
  {
    who: 'trainers',
    url: '/trainers',
    picker: 'horse-picker-modal',
    title: 'Select a Horse to Assign',
    button: () => screen.findByTestId('assign-button-5'),
  },
  {
    who: 'riders',
    url: '/riders',
    picker: 'horse-picker-modal',
    title: 'Select a Horse to Assign',
    button: () => screen.findByTestId('assign-button-5'),
  },
  {
    who: 'grooms',
    url: '/grooms',
    picker: 'groom-assign-horse-picker',
    title: 'Pick a horse to assign',
    button: () => screen.findByRole('button', { name: /assign .*horse/i }),
  },
];

function serve() {
  const state = serveStable();
  state.trainers = [ownTrainer(5, 'Bram Holt')];
  state.riders = [ownRider(5, 'Zoe Vale')];
  state.grooms = [ownGroom(5, 'Nell Ward')];
  return state;
}

describe.each(pages)('the horse picker for $who by keyboard (Equoria-zygxz)', (page) => {
  async function openPicker() {
    const state = serve();
    const { user } = visit(page.url);
    const button = await page.button();
    button.focus();
    await user.keyboard('{Enter}');
    const picker = await screen.findByTestId(page.picker);
    await within(picker).findByRole('button', { name: /Comet/ });
    return { state, user, button, picker };
  }

  it('takes the keyboard, holds Tab, and Escape gives it back', async () => {
    const { user, button, picker } = await openPicker();
    expect(picker).toHaveAttribute('role', 'dialog');
    expect(picker).toHaveAccessibleName(page.title);
    expect(picker).toContainElement(document.activeElement as HTMLElement);
    const stops = within(picker).getAllByRole('button').length;
    for (let i = 0; i <= stops; i += 1) {
      await user.tab();
      expect(picker).toContainElement(document.activeElement as HTMLElement);
    }
    await user.tab({ shift: true });
    expect(picker).toContainElement(document.activeElement as HTMLElement);

    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByTestId(page.picker)).not.toBeInTheDocument());
    expect(button).toHaveFocus();
  });

  it('one Back press closes it, and the next leaves the page', async () => {
    await openPicker();
    const marked = () =>
      (window.history.state as Record<string, unknown> | null)?.equoriaDialogEntry;
    await waitFor(() => expect(marked()).toBeTruthy());
    const length = window.history.length;
    await act(async () => {
      window.history.back();
      await new Promise((resolve) => setTimeout(resolve, 40));
    });
    await waitFor(() => expect(screen.queryByTestId(page.picker)).not.toBeInTheDocument());
    expect(screen.getByTestId('where')).toHaveTextContent(page.url);
    // One entry for one picker: the page's own entry is under foot again.
    expect(marked()).toBeFalsy();
    expect(window.history.length).toBe(length);
  });
});

describe.each(pages.slice(0, 2))('a $who assignment under way (Equoria-zygxz)', (page) => {
  it('cannot be closed over, and a refusal keeps the picker and the keyboard', async () => {
    const state = serve();
    const answer = gate();
    state.answer = answer.wait;
    state.refusal = { status: 400, code: 'staffRetired' };
    const { user } = visit(page.url);
    await user.click(await page.button());
    const picker = await screen.findByTestId(page.picker);
    (await within(picker).findByRole('button', { name: /Comet/ })).focus();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(state.asked).toHaveLength(1));
    await user.keyboard('{Escape}');
    expect(screen.getByTestId(page.picker)).toBeInTheDocument();

    answer.open();
    expect(await within(picker).findByRole('alert')).toHaveTextContent(/left your staff/);
    expect(picker).toContainElement(document.activeElement as HTMLElement);
  });
});
