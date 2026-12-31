/**
 * New terms count for a press only once they are painted (Equoria-s942n, Equoria-gt5pt). In a
 * browser the page can hold a new price for a frame while the screen still shows the old one.
 *
 * The real hook on a real button. The clock and the frames are moved by hand.
 */

import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useFreshPress } from '@/hooks/useFreshPress';
import { drawFrames, holdFrames } from '@/test/paint';

const Buy: React.FC<{ price: string; bought: string[] }> = ({ price, bought }) => {
  const press = useFreshPress(price);
  return (
    <button
      type="button"
      {...press.watch}
      onClick={(event) => {
        if (press.isFresh(event)) bought.push(price);
      }}
    >
      Buy
    </button>
  );
};

let bought: string[];
let drawn: ReturnType<typeof render>;
const button = () => screen.getByRole('button', { name: 'Buy' });

/** Another price comes in, and is on the page for longer than the pause. */
function newPrice() {
  drawn.rerender(<Buy price="3600" bought={bought} />);
  act(() => void vi.advanceTimersByTime(600));
}

const mouse = { pointerId: 1, pointerType: 'mouse' };
const finger = (pointerId: number) => ({ pointerId, pointerType: 'touch' });
const mouseDown = () => fireEvent.pointerDown(button(), mouse);
function mouseUp() {
  fireEvent.pointerUp(button(), mouse);
  fireEvent.click(button(), { detail: 1 });
}
function mouseClick() {
  mouseDown();
  mouseUp();
}
const fingerDown = (id: number) => fireEvent.pointerDown(button(), finger(id));
function fingerUp(id: number) {
  fireEvent.pointerUp(button(), finger(id));
  fireEvent.click(button(), { detail: 1 });
}
function tap(id: number) {
  fingerDown(id);
  fingerUp(id);
}
const spaceDown = () => fireEvent.keyDown(button(), { key: ' ' });
/** The browser makes the click as the key comes up, unless the page stops it. */
function spaceUp() {
  if (fireEvent.keyUp(button(), { key: ' ' })) fireEvent.click(button());
}
function space() {
  spaceDown();
  spaceUp();
}
function enter() {
  if (fireEvent.keyDown(button(), { key: 'Enter' })) fireEvent.click(button());
}
/** A screen reader's or a script's: a click with no press before it. */
const assistive = () => fireEvent.click(button());

describe('a new price that is on the page and not yet on the screen', () => {
  let frames: ReturnType<typeof holdFrames>;
  let stopFrames: () => void;
  const pass = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
  const paint = () => {
    frames.draw();
    frames.draw();
  };

  beforeEach(() => {
    // Date is what jsdom stamps an event with: when it was made.
    vi.useFakeTimers({ toFake: ['performance', 'Date'] });
    bought = [];
    stopFrames = drawFrames();
    frames = holdFrames();
    drawn = render(<Buy price="3250" bought={bought} />);
    paint();
    pass(20);
  });
  afterEach(() => {
    drawn.unmount();
    frames.letGo();
    stopFrames();
    vi.useRealTimers();
  });

  const presses: [string, () => void, () => void][] = [
    ['the mouse', mouseDown, mouseUp],
    ['a finger', () => fingerDown(2), () => fingerUp(2)],
    ['Space', spaceDown, spaceUp],
  ];
  const whole: [string, () => void][] = [
    ['the mouse', mouseClick],
    ['a finger', () => tap(4)],
    ['Space', space],
    ['Enter', enter],
    ['assistive technology', assistive],
  ];

  it.each(presses)('sells nothing to %s, pressed before the paint', (_by, begin, end) => {
    newPrice();
    begin();
    paint();
    pass(600);
    end();
    expect(bought).toEqual([]);

    begin();
    end();
    expect(bought).toEqual(['3600']);
  });

  it.each(whole)('sells nothing to %s, pressed and let go before it', (_by, make) => {
    newPrice();
    make();
    // A frame callback runs before that frame is painted.
    frames.draw();
    pass(5);
    make();
    expect(bought).toEqual([]);

    frames.draw();
    pass(1);
    make();
    expect(bought).toEqual(['3600']);
  });

  it.each(presses)('sells nothing to %s with the very stamp of the paint', (_by, begin, end) => {
    newPrice();
    paint();
    begin();
    pass(5);
    end();
    expect(bought).toEqual([]);

    begin();
    end();
    expect(bought).toEqual(['3600']);
  });

  it('sells again in a tab that was hidden, and drew nothing, for an hour', () => {
    newPrice();
    pass(3_600_000);
    mouseClick();
    expect(bought).toEqual([]);

    paint();
    pass(1);
    mouseClick();
    expect(bought).toEqual(['3600']);
  });

  it('counts from the paint of the last price when another comes before the first is seen', () => {
    drawn.rerender(<Buy price="3600" bought={bought} />);
    frames.draw();
    drawn.rerender(<Buy price="9000" bought={bought} />);
    expect(frames.waiting()).toBe(1);
    frames.draw();
    pass(600);
    mouseClick();
    expect(bought).toEqual([]);

    frames.draw();
    pass(1);
    mouseClick();
    expect(bought).toEqual(['9000']);
  });

  it('leaves no frame waiting when the button goes', () => {
    drawn.rerender(<Buy price="3600" bought={bought} />);
    expect(frames.waiting()).toBe(1);
    drawn.unmount();
    expect(frames.waiting()).toBe(0);
  });
});
