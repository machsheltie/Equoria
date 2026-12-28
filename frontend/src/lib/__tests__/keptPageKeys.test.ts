/**
 * A hidden page no longer hears the keyboard (Equoria-f0wo0): its menus and dialogs
 * would hold Tab, and Try Again would be out of reach. That the browser then takes
 * Tab to the button is tests/e2e/page-never-blank.spec.ts.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent } from '@testing-library/react';
import { hidePage, showPageAgain } from '@/lib/keptPage';

const keyEvents = ['keydown', 'keypress', 'keyup'] as const;
const undo: (() => void)[] = [];
afterEach(() => undo.splice(0).forEach((each) => each()));

/** Somebody on the page who cancels every key. */
function keyHolder(target: EventTarget, capture: boolean) {
  const hold = vi.fn((event: Event) => event.preventDefault());
  for (const type of keyEvents) {
    target.addEventListener(type, hold, capture);
    undo.push(() => target.removeEventListener(type, hold, capture));
  }
  return hold;
}

const keyHolders = () =>
  [window, document, document.body].flatMap((target) => [
    keyHolder(target, true),
    keyHolder(target, false),
  ]);

/** For each event of a key pressed: true when nobody cancelled it. */
const press = (target: Element, key: string) =>
  keyEvents.map((type) =>
    fireEvent(target, new KeyboardEvent(type, { key, bubbles: true, cancelable: true }))
  );

const card = () => document.querySelector('html > .wait-screen');

describe('the keys of a hidden page', () => {
  it('reach nobody on it, whether they listened before the hiding or after', () => {
    const before = keyHolders();
    hidePage(() => {});
    const after = keyHolders();
    for (const target of [document.body, card()!.querySelector('button')!]) {
      for (const key of ['Tab', 'Enter', ' ', 'Escape']) {
        expect(press(target, key)).toEqual([true, true, true]);
      }
    }
    for (const holder of [...before, ...after]) expect(holder).not.toHaveBeenCalled();
  });

  it('start anew in the next test, which finds no card; the card says how to go on', () => {
    // The test before this one hid the page and did not show it again.
    expect(card()).toBeNull();
    hidePage(() => {});
    expect(card()).toHaveTextContent('Try again to go on.');
  });

  it('are back once the page is shown again', () => {
    const holders = keyHolders();
    hidePage(() => {});
    showPageAgain();
    expect(press(document.body, 'Tab')).toEqual([false, false, false]);
    for (const holder of holders) expect(holder).toHaveBeenCalledTimes(keyEvents.length);
  });
});
