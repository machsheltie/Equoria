/**
 * The terms a press began with hold until that same press ends (Equoria-gt5pt), whatever
 * other keys, pointers or fingers do meanwhile, and a press of its own still buys.
 *
 * A real button with the real hook. Each helper sends the events in the order a browser
 * sends them. The clock the hook reads is moved by hand.
 */

import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useFreshPress } from '@/hooks/useFreshPress';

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
const wait = () => act(() => void vi.advanceTimersByTime(600));

/** Another price comes in, and stands long enough to be read. */
function newPrice() {
  drawn.rerender(<Buy price="3600" bought={bought} />);
  wait();
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['performance'] });
  bought = [];
  drawn = render(<Buy price="3250" bought={bought} />);
});

afterEach(() => {
  vi.useRealTimers();
});

const mouse = { pointerId: 1, pointerType: 'mouse' };
const finger = (pointerId: number) => ({ pointerId, pointerType: 'touch' });
/** The click of a pointer's press, which in a browser names its pointer. */
const clickOf = (pointerType: string, detail = 1) =>
  fireEvent(
    button(),
    new PointerEvent('click', { bubbles: true, cancelable: true, detail, pointerType })
  );

function mouseDown() {
  fireEvent.pointerDown(button(), mouse);
  fireEvent.mouseDown(button());
}
function mouseUp() {
  fireEvent.pointerUp(button(), mouse);
  fireEvent.mouseUp(button());
  clickOf('mouse');
}
function mouseClick() {
  mouseDown();
  mouseUp();
}
const fingerDown = (id: number) => fireEvent.pointerDown(button(), finger(id));
/** Only the first finger on the glass gets the mouse events and the click. */
function fingerUp(id: number) {
  fireEvent.pointerUp(button(), finger(id));
  fireEvent.mouseDown(button());
  fireEvent.mouseUp(button());
  clickOf('touch');
}
const otherFingerUp = (id: number) => fireEvent.pointerUp(button(), finger(id));
function tap(id: number) {
  fingerDown(id);
  fingerUp(id);
}
function enterDown(repeat = false) {
  if (fireEvent.keyDown(button(), { key: 'Enter', repeat })) fireEvent.click(button());
}
function enter() {
  enterDown();
  fireEvent.keyUp(button(), { key: 'Enter' });
}
const spaceDown = () => fireEvent.keyDown(button(), { key: ' ' });
function spaceUp() {
  fireEvent.keyUp(button(), { key: ' ' });
  fireEvent.click(button());
}
function space() {
  spaceDown();
  spaceUp();
}
/** A screen reader's or voice control's: a click with no press before it. */
const assistive = () => fireEvent.click(button());
function shift() {
  fireEvent.keyDown(button(), { key: 'Shift' });
  fireEvent.keyUp(button(), { key: 'Shift' });
}

describe('a press begun at the old price', () => {
  it.each<[string, () => void, () => void, () => void]>([
    ['a mouse press, Shift pressed while it is held', mouseDown, shift, mouseUp],
    [
      'a mouse press, Tab and an arrow while it is held',
      mouseDown,
      () => {
        fireEvent.keyDown(button(), { key: 'Tab' });
        fireEvent.keyDown(button(), { key: 'ArrowDown' });
      },
      mouseUp,
    ],
    ['a finger, Shift pressed while it is down', () => fingerDown(2), shift, () => fingerUp(2)],
    ['a held Space, Shift pressed during it', spaceDown, shift, spaceUp],
    [
      'a mouse press, the right button pressed during it',
      mouseDown,
      () => fireEvent.mouseDown(button(), { button: 2 }),
      mouseUp,
    ],
    [
      'a finger, the mouse right-clicked while it is down',
      () => fingerDown(2),
      () => {
        fireEvent.pointerDown(button(), { ...mouse, button: 2 });
        fireEvent.mouseDown(button(), { button: 2 });
        fireEvent.pointerUp(button(), { ...mouse, button: 2 });
      },
      () => fingerUp(2),
    ],
    [
      'a finger, a second finger put down and taken up',
      () => fingerDown(2),
      () => {
        fingerDown(3);
        otherFingerUp(3);
      },
      () => fingerUp(2),
    ],
    [
      'a finger, a second finger that scrolls instead',
      () => fingerDown(2),
      () => {
        fingerDown(3);
        fireEvent.pointerCancel(button(), finger(3));
      },
      () => fingerUp(2),
    ],
    [
      'a mouse press, the window left and returned to before the release',
      mouseDown,
      () => {
        fireEvent.blur(window);
        fireEvent.focus(window);
      },
      mouseUp,
    ],
    [
      'a mouse press whose click counts no clicks',
      mouseDown,
      () => {},
      () => {
        fireEvent.pointerUp(button(), mouse);
        clickOf('mouse', 0);
      },
    ],
  ])('buys nothing when it ends: %s', (_what, begin, meanwhile, end) => {
    begin();
    newPrice();
    meanwhile();
    end();
    expect(bought).toEqual([]);
  });

  // The press made in between was made for the new price, so it buys, once.
  it.each<[string, () => void, () => void, () => void]>([
    ['a mouse press, Enter pressed during it', mouseDown, enter, mouseUp],
    ['a mouse press, Space pressed during it', mouseDown, space, mouseUp],
    ['a mouse press, a screen reader presses during it', mouseDown, assistive, mouseUp],
    ['a held Space, a mouse click during it', spaceDown, mouseClick, spaceUp],
    ['a held Space, a finger tap during it', spaceDown, () => tap(2), spaceUp],
    ['a finger, Enter pressed while it is down', () => fingerDown(2), enter, () => fingerUp(2)],
    ['a held Enter, a mouse click during it', enterDown, mouseClick, () => enterDown(true)],
  ])('lets only the other press buy: %s', (what, begin, between, end) => {
    begin();
    // The held Enter has bought at the old price as it went down.
    const before = what.startsWith('a held Enter') ? ['3250'] : [];
    newPrice();
    between();
    end();
    expect(bought).toEqual([...before, '3600']);
  });
});

describe('a press of its own, after one that never ended in a click', () => {
  const leftBehind: [string, () => void][] = [
    ['a mouse press released off the button', mouseDown],
    [
      'a finger that slid off before it was lifted',
      () => {
        fingerDown(2);
        otherFingerUp(2);
      },
    ],
    [
      'a cancelled pointer',
      () => {
        fingerDown(2);
        fireEvent.pointerCancel(button(), finger(2));
      },
    ],
    [
      'a mouse press cut off by the window losing focus',
      () => {
        mouseDown();
        fireEvent.blur(window);
      },
    ],
    [
      'a Space press cut off by the window losing focus',
      () => {
        spaceDown();
        fireEvent.blur(window);
      },
    ],
  ];
  const real: [string, () => void][] = [
    ['the mouse', mouseClick],
    ['a finger', () => tap(5)],
    ['Enter', enter],
    ['Space', space],
    ['assistive technology', assistive],
  ];

  it.each(
    leftBehind.flatMap(([left, leave]) =>
      real.map(([by, make]): [string, string, () => void, () => void] => [by, left, leave, make])
    )
  )('buys, by %s after %s', (_by, _left, leave, make) => {
    leave();
    newPrice();
    make();
    expect(bought).toEqual(['3600']);
  });

  // Safari on a Mac can leave the pointerdown out after a list was used.
  it('buys, by a mousedown without a pointerdown after a release off the button', () => {
    mouseDown();
    newPrice();
    fireEvent.mouseDown(button());
    mouseUp();
    expect(bought).toEqual(['3600']);
  });

  it('buys, by assistive technology after a Space release that no click followed', async () => {
    spaceDown();
    fireEvent.keyUp(button(), { key: ' ' });
    await act(() => new Promise<void>((done) => setTimeout(done)));
    newPrice();
    assistive();
    expect(bought).toEqual(['3600']);
  });
});

/** The left button let go while another is held: a click, and no pointerup with it. */
function chordedRelease(click: () => void = () => void clickOf('mouse')) {
  fireEvent.mouseDown(button(), { button: 2 });
  fireEvent.mouseUp(button());
  click();
}
const penDown = () => fireEvent.pointerDown(button(), { pointerId: 9, pointerType: 'pen' });
const penUp = () => fireEvent.pointerUp(button(), { pointerId: 9, pointerType: 'pen' });

describe('a click that could end more than one press', () => {
  it.each<[string, () => void, () => void]>([
    [
      'a finger lifted with no click of its own',
      () => {
        fingerDown(2);
        otherFingerUp(2);
      },
      () => chordedRelease(),
    ],
    [
      'a pen lifted with no click of its own',
      () => {
        penDown();
        penUp();
      },
      () => chordedRelease(),
    ],
    [
      'a finger lifted, and a click that names no pointer',
      () => {
        fingerDown(2);
        otherFingerUp(2);
      },
      () => chordedRelease(() => void fireEvent.click(button(), { detail: 1 })),
    ],
  ])('buys nothing while one of them began at the old price: %s', (_what, meanwhile, end) => {
    mouseDown();
    newPrice();
    meanwhile();
    end();
    expect(bought).toEqual([]);

    // The doubt cost that press only.
    mouseClick();
    expect(bought).toEqual(['3600']);
  });

  it('buys nothing by a Space that was already down when it reached the button', () => {
    newPrice();
    fireEvent.keyDown(button(), { key: ' ', repeat: true });
    spaceUp();
    expect(bought).toEqual([]);

    space();
    expect(bought).toEqual(['3600']);
  });

  it('buys by a new first finger after one whose lift was never heard', () => {
    const first = (id: number) => ({ ...finger(id), isPrimary: true });
    fireEvent.pointerDown(button(), first(2));
    newPrice();
    fireEvent.pointerDown(button(), first(3));
    fingerUp(3);
    expect(bought).toEqual(['3600']);
  });
});

/**
 * Every order, five steps long, of what a mouse, a first finger and the space bar can do
 * while the price changes. Whatever presses are left over, a click buys only when the press
 * it ends began at the price shown, and a mouse press made afterwards still buys.
 */
type Held = 'mouse' | 'finger' | 'space';
type Step = { name: string; needs?: Held; frees?: Held; takes?: Held; clicks?: boolean };

const steps: (Step & { run: (click: (from: string) => void) => void })[] = [
  { name: 'mouse down', takes: 'mouse', run: () => mouseDown() },
  {
    name: 'mouse up',
    needs: 'mouse',
    frees: 'mouse',
    clicks: true,
    run: (click) => {
      fireEvent.pointerUp(button(), mouse);
      fireEvent.mouseUp(button());
      click('mouse');
    },
  },
  {
    name: 'mouse up with another button held',
    needs: 'mouse',
    frees: 'mouse',
    clicks: true,
    run: (click) => chordedRelease(() => click('mouse')),
  },
  { name: 'mouse let go off the button', needs: 'mouse', frees: 'mouse', run: () => {} },
  {
    name: 'finger down',
    takes: 'finger',
    run: () => void fireEvent.pointerDown(button(), { ...finger(2), isPrimary: true }),
  },
  {
    name: 'finger up',
    needs: 'finger',
    frees: 'finger',
    clicks: true,
    run: (click) => {
      otherFingerUp(2);
      fireEvent.mouseDown(button());
      fireEvent.mouseUp(button());
      click('touch');
    },
  },
  { name: 'finger slid off', needs: 'finger', frees: 'finger', run: () => otherFingerUp(2) },
  { name: 'space down', takes: 'space', run: () => void spaceDown() },
  { name: 'space up', needs: 'space', frees: 'space', clicks: true, run: () => spaceUp() },
  { name: 'new price', run: () => {} },
];

function ordersOf(length: number): (typeof steps)[] {
  const orders: (typeof steps)[] = [];
  const grow = (order: typeof steps, held: Set<Held>) => {
    if (order.length === length) {
      const changed = order.findIndex(({ name }) => name === 'new price');
      // Only an order with a click after a new price can tell anything.
      if (changed >= 0 && order.slice(changed).some(({ clicks }) => clicks)) orders.push(order);
      return;
    }
    for (const step of steps) {
      if (step.needs && !held.has(step.needs)) continue;
      if (step.takes && held.has(step.takes)) continue;
      const after = new Set(held);
      if (step.takes) after.add(step.takes);
      if (step.frees) after.delete(step.frees);
      grow([...order, step], after);
    }
  };
  grow([], new Set());
  return orders;
}

describe('every order of presses and a price change', () => {
  it.each([
    ['names its pointer', true],
    ['names no pointer', false],
  ])(
    'when a click %s',
    (_how, isNamed) => {
      const orders = ordersOf(5);
      const wrong: string[] = [];
      const dead: string[] = [];
      for (const order of orders) {
        drawn.unmount();
        bought = [];
        drawn = render(<Buy price="1000" bought={bought} />);
        let price = 1000;
        const began: Partial<Record<Held, number>> = {};
        for (const [at, step] of order.entries()) {
          if (step.name === 'new price') {
            drawn.rerender(<Buy price={String(++price)} bought={bought} />);
            wait();
            continue;
          }
          if (step.takes) began[step.takes] = price;
          const before = bought.length;
          step.run((from) => {
            if (isNamed) clickOf(from);
            else fireEvent.click(button(), { detail: 1 });
          });
          if (bought.length > before && began[step.needs as Held] !== price) {
            wrong.push(
              order
                .slice(0, at + 1)
                .map(({ name }) => name)
                .join(' > ')
            );
          }
        }
        wait();
        const before = bought.length;
        const again = () => {
          fireEvent.pointerDown(button(), { ...mouse, isPrimary: true });
          fireEvent.mouseDown(button());
          fireEvent.pointerUp(button(), mouse);
          fireEvent.mouseUp(button());
          if (isNamed) clickOf('mouse');
          else fireEvent.click(button(), { detail: 1 });
        };
        again();
        // A click that names no pointer may have to answer for another pointer's press, once.
        if (!isNamed && bought.length === before) again();
        if (bought.length === before) dead.push(order.map(({ name }) => name).join(' > '));
      }
      expect(orders.length).toBeGreaterThan(1000);
      expect(wrong.slice(0, 5)).toEqual([]);
      expect(dead.slice(0, 5)).toEqual([]);
    },
    60_000
  );
});
