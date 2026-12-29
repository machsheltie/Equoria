/**
 * A hidden page no longer hears the keyboard (Equoria-f0wo0): its menus and dialogs
 * would hold Tab, and Try Again would be out of reach. That the browser then takes
 * Tab to the button is tests/e2e/page-never-blank.spec.ts. Nor does it hear a press,
 * which would close a dialog left open on it.
 */
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { fireEvent } from '@testing-library/react';
import { hidePage, showPageAgain } from '@/lib/keptPage';

const keyEvents = ['keydown', 'keypress', 'keyup'] as const;
const pressEvents = ['pointerdown', 'mousedown'] as const;
const undo: (() => void)[] = [];
afterEach(() => undo.splice(0).forEach((each) => each()));

/** Somebody on the page who cancels every key, or every press. */
function keyHolder(target: EventTarget, capture: boolean, types: readonly string[] = keyEvents) {
  const hold = vi.fn((event: Event) => event.preventDefault());
  for (const type of types) {
    target.addEventListener(type, hold, capture);
    undo.push(() => target.removeEventListener(type, hold, capture));
  }
  return hold;
}

const keyHolders = (types?: readonly string[]) =>
  [window, document, document.body].flatMap((target) => [
    keyHolder(target, true, types),
    keyHolder(target, false, types),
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

  it('are back once the page is shown again', () => {
    const holders = keyHolders();
    hidePage(() => {});
    showPageAgain();
    expect(press(document.body, 'Tab')).toEqual([false, false, false]);
    for (const holder of holders) expect(holder).toHaveBeenCalledTimes(keyEvents.length);
  });
});

describe('the card of a hidden page', () => {
  it('says how to go on, and is gone before the next test', () => {
    hidePage(() => {});
    expect(card()).toHaveTextContent('Try again to go on.');
    // After the clean-up that follows every test (test/setup.ts).
    onTestFinished(() => {
      expect(card()).toBeNull();
      expect(document.documentElement).not.toHaveAttribute('data-hide-page');
    });
  });

  const pressOn = (target: Element) =>
    pressEvents.map((type) =>
      fireEvent(target, new MouseEvent(type, { bubbles: true, cancelable: true }))
    );

  it('keeps a press from the page, and Try Again still works', () => {
    const holders = keyHolders(pressEvents);
    const loadAgain = vi.fn();
    hidePage(loadAgain);
    const retry = card()!.querySelector('button')!;
    expect(pressOn(retry)).toEqual([true, true]);
    for (const holder of holders) expect(holder).not.toHaveBeenCalled();
    fireEvent.click(retry);
    expect(loadAgain).toHaveBeenCalledTimes(1);

    showPageAgain();
    expect(pressOn(document.body)).toEqual([false, false]);
  });
});
