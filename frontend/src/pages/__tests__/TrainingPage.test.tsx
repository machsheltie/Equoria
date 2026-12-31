/**
 * The Training Grounds page (Equoria-dcpyc.12; Q-DESK-1215 A): which horse is open, the
 * address, one side at a time on a phone, and what a session leaves on screen. One press
 * pays, so the page must never put another horse under the pointer. Real page, hooks and
 * apiClient; only HTTP and the screen's width are answered.
 */

import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom';
import { delay } from 'msw';
import { describe, expect, it } from 'vitest';
import {
  address,
  groupButton,
  none,
  onAPhone,
  open,
  route,
  row,
  serveStable,
  sheetName,
  sheets,
  trainButtons,
  trainIn,
} from './trainingGroundsPage';

describe('which horse is open', () => {
  it('a link to a trained horse shows its next date and nothing to press', async () => {
    serveStable({ 1: 'trained', 2: 'ready' });
    open('/training?horseId=1');
    await sheetName('Elegant Beauty');
    expect(within(sheets()[0]).getByText(/^Ready Tue/)).toBeInTheDocument();
    expect(trainButtons()).toHaveLength(0);
    // The list opens on that horse's group, and the address keeps it.
    expect(await groupButton(/^Trained/)).toBeInTheDocument();
    await waitFor(() => expect(address()).toEqual({ horseId: '1', group: 'trained' }));
  });

  it('an older ?horse= link opens that horse, though its row is in another group', async () => {
    serveStable({ 1: 'ready', 2: 'trained' });
    open('/training?horse=2');
    await sheetName('Bold Heritage');
    await waitFor(() => expect(address()).toEqual({ horseId: '2', group: 'trained' }));
  });

  it('on a computer the first ready horse is open on arrival', async () => {
    serveStable();
    open();
    await sheetName('Elegant Beauty');
    expect(address()).toEqual({ horseId: '1', group: 'ready' });
    expect(await row('Elegant Beauty')).toHaveAttribute('aria-pressed', 'true');
  });

  it('that horse stays when the list is read again with another first', async () => {
    const stable = serveStable();
    open();
    await userEvent.click(await trainIn('Elegant Beauty'));
    expect(await screen.findByText('Elegant Beauty · Barrel Racing · 15 → 15')).toBeVisible();
    await waitFor(() =>
      expect(
        within(screen.getByRole('list', { name: 'Horses' })).getAllByRole('button')
      ).toHaveLength(1)
    );
    expect(await sheetName('Elegant Beauty')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 2, name: 'Bold Heritage' })).toBeNull();
    expect(trainButtons()).toHaveLength(0);
    expect(stable.sent).toEqual([{ horseId: 1, discipline: 'Barrel Racing', price: 400 }]);
  });

  it.each(['computer', 'phone'])(
    'a stable with no horses is told the next step, on a %s',
    async (size) => {
      if (size === 'phone') onAPhone();
      serveStable({});
      open();
      expect(await screen.findByText('You have no horses to train yet.')).toBeInTheDocument();
      // The stable page's own words and ways (StablePage.tsx).
      expect(await screen.findByText('Buy your first horse to get started.')).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Horse Trader' })).toHaveAttribute(
        'href',
        '/marketplace/horse-trader'
      );
      expect(screen.getByRole('link', { name: 'Horse Marketplace' })).toHaveAttribute(
        'href',
        '/marketplace/horses'
      );
      // There is no name to select.
      expect(screen.queryByText(none)).toBeNull();
    }
  );

  it('a change of group, or a search, leaves no horse open', async () => {
    serveStable({ 1: 'ready', 2: 'trained' });
    open();
    await sheetName('Elegant Beauty');
    await userEvent.click(screen.getByRole('button', { name: /^Trained/ }));
    expect(sheets()).toHaveLength(0);
    expect(screen.getByText(none)).toBeInTheDocument();
    expect(address()).toEqual({ group: 'trained' });

    await userEvent.click(await row('Bold Heritage'));
    await sheetName('Bold Heritage');
    await userEvent.type(screen.getByRole('searchbox'), 'b');
    expect(sheets()).toHaveLength(0);
    expect(screen.getByText(none)).toBeInTheDocument();
    expect(screen.getByRole('searchbox')).toHaveFocus();
  });

  it('a pick puts keyboard focus on that horse’s name and takes the last line away', async () => {
    serveStable();
    open();
    await userEvent.click(await trainIn('Elegant Beauty'));
    await screen.findByText('Elegant Beauty · Barrel Racing · 15 → 15');
    await userEvent.click(await row('Bold Heritage'));
    expect(await sheetName('Bold Heritage')).toHaveFocus();
    expect(screen.queryByText(/· Barrel Racing ·/)).toBeNull();
    expect(address()).toEqual({ horseId: '2', group: 'ready' });
  });

  it('with nothing ready it opens the first group that has horses, on arrival only', async () => {
    const stable = serveStable({ 1: 'noTrainer', 2: 'ineligible' });
    open();
    expect(await groupButton(/^No trainer/)).toBeInTheDocument();
    expect(await row('Elegant Beauty')).toBeInTheDocument();
    expect(sheets()).toHaveLength(0);
    expect(address()).toEqual({ group: 'noTrainer' });
    // Asked for, Ready stays open though it is empty.
    await userEvent.click(screen.getByRole('button', { name: /^Ready/ }));
    expect(await screen.findByText('No horses in Ready.')).toBeInTheDocument();
    expect(await groupButton(/^Ready/)).toBeInTheDocument();
    expect(stable.lists.filter((group) => group === 'noTrainer')).toHaveLength(1);
  });

  it('a group in the address is left as it is, empty or not', async () => {
    serveStable({ 1: 'noTrainer', 2: 'noTrainer' });
    open('/training?group=ready');
    expect(await screen.findByText('No horses in Ready.')).toBeInTheDocument();
    expect(address()).toEqual({ group: 'ready' });
  });

  it('choosing Training again, with a horse open, arrives afresh', async () => {
    serveStable({ 1: 'ready', 2: 'trained' });
    open('/training?horseId=2');
    await sheetName('Bold Heritage');
    await waitFor(() => expect(address()).toEqual({ horseId: '2', group: 'trained' }));
    // What the menu's link does.
    await act(async () => route.go!('/training'));
    await sheetName('Elegant Beauty');
    expect(address()).toEqual({ horseId: '1', group: 'ready' });
    expect(screen.queryByText(none)).toBeNull();
  });

  it('a pick keeps the room of the last line, so the list does not move', async () => {
    serveStable();
    open();
    await userEvent.click(await trainIn('Elegant Beauty'));
    const line = await screen.findByText('Elegant Beauty · Barrel Racing · 15 → 15');
    await userEvent.click(await row('Bold Heritage'));
    expect(line).toBeEmptyDOMElement();
    // trainingGrounds.css draws it unseen, in the room it had.
    expect(line).toHaveAttribute('data-last', 'Elegant Beauty · Barrel Racing · 15 → 15');
  });

  it('that room goes with a change of group, where the whole list changes', async () => {
    serveStable();
    open();
    await userEvent.click(await trainIn('Elegant Beauty'));
    const line = await screen.findByText('Elegant Beauty · Barrel Racing · 15 → 15');
    await userEvent.click(await row('Bold Heritage'));
    await userEvent.click(await screen.findByRole('button', { name: 'Trained 1' }));
    await row('Elegant Beauty');
    expect(line).toBeEmptyDOMElement();
    expect(line).not.toHaveAttribute('data-last');
  });

  it('after a session, one step back from the name leads to the next horse', async () => {
    serveStable();
    open();
    await userEvent.click(await trainIn('Elegant Beauty'));
    await screen.findByText('Elegant Beauty · Barrel Racing · 15 → 15');
    await waitFor(() =>
      expect(
        within(screen.getByRole('list', { name: 'Horses' })).getAllByRole('button')
      ).toHaveLength(1)
    );
    expect(await sheetName('Elegant Beauty')).toHaveFocus();
    await userEvent.tab({ shift: true });
    expect(screen.getByRole('button', { name: /Back to horses/ })).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    expect(await row('Bold Heritage')).toHaveFocus();
  });

  it('the step back returns to the open horse’s own row while it is listed', async () => {
    serveStable();
    open();
    await userEvent.click(await row('Bold Heritage'));
    expect(await sheetName('Bold Heritage')).toHaveFocus();
    await userEvent.tab({ shift: true });
    await userEvent.keyboard('{Enter}');
    expect(await row('Bold Heritage')).toHaveFocus();
  });

  it('the tour’s mark is on the first Train button', async () => {
    serveStable();
    open();
    const button = await trainIn('Elegant Beauty');
    const marked = document.querySelectorAll('[data-onboarding-target="training-start-button"]');
    expect([...marked]).toEqual([button]);
  });
});

describe('on a phone, one side at a time', () => {
  it('opens on the list, with the tour’s mark on the first horse', async () => {
    onAPhone();
    serveStable();
    open();
    const first = await row('Elegant Beauty');
    expect(sheets()).toHaveLength(0);
    expect(address()).toEqual({});
    const marked = document.querySelectorAll('[data-onboarding-target="training-start-button"]');
    expect([...marked]).toEqual([first]);
  });

  it('a pick shows the horse alone, and going back or Back returns to the list', async () => {
    onAPhone();
    serveStable();
    open();
    await userEvent.click(await row('Elegant Beauty'));
    await sheetName('Elegant Beauty');
    expect(screen.queryByRole('searchbox')).toBeNull();
    // The list and its title are away: the page still says where the player is.
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Training Grounds');
    await act(async () => route.go!(-1));
    expect(sheets()).toHaveLength(0);
    expect(screen.getByRole('searchbox')).toBeInTheDocument();

    await userEvent.click(await row('Bold Heritage'));
    await userEvent.click(await screen.findByRole('button', { name: /Back to horses/ }));
    expect(sheets()).toHaveLength(0);
    expect(address()).toEqual({});
    expect(await groupButton(/^Ready/)).toHaveFocus();
  });

  it('two quick presses on Back to horses lead to the list, not off the page', async () => {
    onAPhone();
    serveStable();
    open('/elsewhere-first');
    await act(async () => route.go!('/training'));
    for (const name of ['Elegant Beauty', 'Bold Heritage']) {
      await userEvent.click(await row(name));
      const back = await screen.findByRole('button', { name: /Back to horses/ });
      await act(async () => {
        back.click();
        back.click();
      });
      expect(route.path).toBe('/training');
      expect(sheets()).toHaveLength(0);
    }
  });

  it('the second tap on a row trains nothing, when the horse was read before too', async () => {
    onAPhone();
    const stable = serveStable();
    open();
    for (const _time of ['first', 'again']) {
      await userEvent.click(await row('Elegant Beauty'));
      await waitFor(async () => expect(await trainIn('Elegant Beauty')).toBeEnabled());
      await userEvent.click(await trainIn('Elegant Beauty'));
      await act(() => delay(50));
      expect(stable.sent).toEqual([]);
      await userEvent.click(screen.getByRole('button', { name: /Back to horses/ }));
    }
  });

  it('after a session it returns to the list with the line', async () => {
    onAPhone();
    serveStable();
    open();
    await userEvent.click(await row('Elegant Beauty'));
    await userEvent.click(await trainIn('Elegant Beauty'));
    expect(await screen.findByText('Elegant Beauty · Barrel Racing · 15 → 15')).toBeInTheDocument();
    await waitFor(() => expect(sheets()).toHaveLength(0));
    expect(address()).not.toHaveProperty('horseId');
    expect(await groupButton(/^Ready/)).toHaveFocus();
  });

  it('that line is written on a list already in sight, so a screen reader hears it', async () => {
    onAPhone();
    serveStable();
    open();
    await userEvent.click(await row('Elegant Beauty'));
    const line = document.querySelector<HTMLElement>('.tg-finder__note')!;
    expect(line).toHaveAttribute('role', 'status');
    // What the line held at each change of the page made while it could be seen.
    const seen: string[] = [];
    const watch = new MutationObserver(() => {
      if (getComputedStyle(line).visibility === 'visible') seen.push(line.textContent ?? '');
    });
    watch.observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
    });
    await userEvent.click(await trainIn('Elegant Beauty'));
    await waitFor(() => expect(seen.at(-1)).toBe('Elegant Beauty · Barrel Racing · 15 → 15'));
    watch.disconnect();
    expect(seen[0]).toBe('');
    // Its room is there from the first, so no row moves when the words come.
    expect(line).toHaveAttribute('data-last', 'Elegant Beauty · Barrel Racing · 15 → 15');
  });

  it('a session that ends after another horse is opened leaves that horse open', async () => {
    onAPhone();
    const stable = serveStable();
    stable.hold();
    open();
    await userEvent.click(await row('Elegant Beauty'));
    await userEvent.click(await trainIn('Elegant Beauty'));
    await userEvent.click(screen.getByRole('button', { name: /Back to horses/ }));
    await userEvent.click(await row('Bold Heritage'));
    await sheetName('Bold Heritage');
    await stable.answer();
    // Written on the list, which is not on screen.
    expect(await screen.findByText('Elegant Beauty · Barrel Racing · 15 → 15')).toBeInTheDocument();
    expect(await sheetName('Bold Heritage')).toBeInTheDocument();
    expect(address()).toEqual({ horseId: '2', group: 'ready' });
  });

  it('a session that ends after the player has left the page sends them nowhere', async () => {
    onAPhone();
    const stable = serveStable();
    stable.hold();
    const { client } = open('/elsewhere-first');
    await act(async () => route.go!('/training'));
    await userEvent.click(await row('Elegant Beauty'));
    await userEvent.click(await trainIn('Elegant Beauty'));
    await act(async () => route.go!('/elsewhere'));
    await stable.answer();
    await waitFor(() => expect(client.isMutating()).toBe(0));
    await waitFor(() => expect(client.isFetching()).toBe(0));
    expect(route.path).toBe('/elsewhere');
  });
});

describe('the address', () => {
  it('ignores what is not a horse or a group', async () => {
    serveStable();
    open('/training?horseId=abc&group=everything');
    await sheetName('Elegant Beauty');
    expect(address()).toEqual({ horseId: '1', group: 'ready' });
    fireEvent.click(await row('Bold Heritage'));
    await sheetName('Bold Heritage');
  });
});
