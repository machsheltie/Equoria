/**
 * The terms a press began with hold until that same press ends (Equoria-gt5pt), whatever
 * other keys, pointers or fingers do meanwhile, and a press of its own still buys.
 *
 * A real button with the real hook. Each helper sends the events in the order a browser
 * sends them. The clock the hook reads is moved by hand.
 */

import React from 'react';
import { act, createEvent, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useFreshPress } from '@/hooks/useFreshPress';

const Buy: React.FC<{ price: string; bought: string[]; restsAtFirst?: boolean }> = ({
  price,
  bought,
  restsAtFirst,
}) => {
  const press = useFreshPress(price, price, restsAtFirst);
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
  // Date is what jsdom stamps an event with: when it was made.
  vi.useFakeTimers({ toFake: ['performance', 'Date'] });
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
/** The browser makes the click as the key comes up, unless the page stops it. */
function spaceUp() {
  if (fireEvent.keyUp(button(), { key: ' ' })) fireEvent.click(button());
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
  // The mouse goes on being one pointer, so its other buttons come and go as moves.
  fireEvent.pointerMove(button(), { ...mouse, button: 2, buttons: 3 });
  fireEvent.mouseDown(button(), { button: 2 });
  fireEvent.pointerMove(button(), { ...mouse, button: 0, buttons: 2 });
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

  // Codex, round 3: the tap must not settle the mouse press that is still held. The tap is
  // made for the new price, so it buys, once.
  it('buys nothing by a held press after a tap, and another finger that came and went', () => {
    const click = () => void fireEvent.click(button(), { detail: 1 });
    mouseDown();
    newPrice();
    fingerDown(2);
    otherFingerUp(2);
    click();
    fingerDown(3);
    otherFingerUp(3);
    chordedRelease(click);
    expect(bought).toEqual(['3600']);

    fireEvent.pointerUp(button(), { ...mouse, button: 2 });
    wait();
    mouseClick();
    expect(bought).toEqual(['3600', '3600']);
  });

  it('buys nothing by a late tap when a held mouse button has clicked meanwhile', () => {
    const click = () => void fireEvent.click(button(), { detail: 1 });
    mouseDown();
    fingerDown(2);
    newPrice();
    otherFingerUp(2);
    chordedRelease(click);
    fireEvent.pointerUp(button(), { ...mouse, button: 2 });
    click();
    expect(bought).toEqual([]);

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

/** The left button pressed on Buy with the right one already down beside it: no pointerdown. */
function chordedPress() {
  fireEvent.pointerMove(button(), { ...mouse, button: 0, buttons: 3 });
  fireEvent.mouseDown(button(), { button: 0, buttons: 3 });
}
/** The left button up, the right one still down: no pointerup either. */
function chordedLift() {
  fireEvent.pointerMove(button(), { ...mouse, button: 0, buttons: 2 });
  fireEvent.mouseUp(button(), { button: 0, buttons: 2 });
  clickOf('mouse');
}

describe('a left press made while the right button is down', () => {
  it.each<[string, () => void]>([
    ['nothing before it', () => {}],
    [
      'a finger that scrolled the page from Buy',
      () => {
        fingerDown(2);
        fireEvent.pointerCancel(button(), finger(2));
      },
    ],
    [
      'a finger that slid off Buy',
      () => {
        fingerDown(2);
        otherFingerUp(2);
      },
    ],
    ['a finger still on Buy', () => fingerDown(2)],
    ['a tap on Buy at the old price', () => tap(2)],
  ])('buys nothing at a price that came while it was held: %s', (_what, before) => {
    before();
    bought.length = 0;
    chordedPress();
    newPrice();
    chordedLift();
    expect(bought).toEqual([]);

    chordedPress();
    chordedLift();
    expect(bought).toEqual(['3600']);
  });

  it('buys nothing by a left press held from before, once a finger has tapped Buy', () => {
    mouseDown();
    newPrice();
    tap(2);
    expect(bought).toEqual(['3600']);
    mouseUp();
    expect(bought).toEqual(['3600']);
  });
});

describe('a tap whose click names the mouse, as WebKit names it', () => {
  const webkitTapEnds = () => {
    fireEvent.pointerUp(button(), finger(2));
    fireEvent.mouseDown(button(), { buttons: 0 });
    clickOf('mouse');
  };

  it('buys, and not when it began at the old price', () => {
    fingerDown(2);
    newPrice();
    webkitTapEnds();
    expect(bought).toEqual([]);

    fingerDown(2);
    webkitTapEnds();
    expect(bought).toEqual(['3600']);
  });
});

describe('a page so slow that a tap is heard long after the lift', () => {
  const lateClick = () => {
    act(() => void vi.advanceTimersByTime(800));
    fireEvent.mouseDown(button());
    clickOf('touch');
  };

  it('buys at the price it was made for', () => {
    fingerDown(2);
    otherFingerUp(2);
    lateClick();
    expect(bought).toEqual(['3250']);
  });

  it('buys nothing at another', () => {
    fingerDown(2);
    otherFingerUp(2);
    drawn.rerender(<Buy price="3600" bought={bought} />);
    lateClick();
    expect(bought).toEqual([]);
  });
});

/** The page hears nothing for 800 ms. What was done meanwhile is heard after that. */
function busy(hear: () => void) {
  const before = Date.now();
  act(() => void vi.advanceTimersByTime(800));
  const after = Date.now();
  // The browser stamps an event as it is made, not as the page hears it.
  vi.setSystemTime(before + 100);
  hear();
  vi.setSystemTime(after);
}

// WebKit names the mouse for a tap, Firefox gives every tap the number 0, older ones nothing.
describe.each<[string, () => void]>([
  ['the mouse', () => void clickOf('mouse')],
  ['a finger, by no number of its own', () => void clickOf('touch')],
  ['nothing', () => void fireEvent.click(button(), { detail: 1 })],
])('a second finger down and up before the first one clicks, the clicks naming %s', (_n, click) => {
  const down = (id: number) => fireEvent.pointerDown(button(), finger(id));
  const up = (id: number) => fireEvent.pointerUp(button(), finger(id));
  const priceDrawn = () => drawn.rerender(<Buy price="3600" bought={bought} />);

  /** Two presses that nobody could tell apart: both are refused, and the next one is not. */
  function nothingBoughtThenATapBuys() {
    click();
    expect(bought).toEqual([]);
    click();
    expect(bought).toEqual([]);
    wait();
    down(9);
    up(9);
    click();
    expect(bought).toEqual(['3600']);
  }

  // A browser may number every touch anew, or give each the same number.
  it.each([3, 2])('buys nothing: the first held over the new price, the second is %i', (second) => {
    down(2);
    newPrice();
    up(2);
    down(second);
    up(second);
    nothingBoughtThenATapBuys();
  });

  it('buys nothing: the price came between the two, on a page slow to hear the clicks', () => {
    down(2);
    up(2);
    priceDrawn();
    down(3);
    up(3);
    wait();
    nothingBoughtThenATapBuys();
  });

  it('buys nothing: the second finger is heard long after it was there', () => {
    down(2);
    up(2);
    priceDrawn();
    busy(() => {
      down(3);
      up(3);
    });
    nothingBoughtThenATapBuys();
  });

  it('buys nothing: the first lift is heard so late that the second finger comes right after', () => {
    down(2);
    newPrice();
    const lifted = Date.now();
    act(() => void vi.advanceTimersByTime(800));
    const heard = Date.now();
    vi.setSystemTime(lifted);
    up(2);
    vi.setSystemTime(lifted + 600);
    down(3);
    up(3);
    vi.setSystemTime(heard);
    nothingBoughtThenATapBuys();
  });

  it('buys by both when both were pressed at the price that stands', () => {
    newPrice();
    down(2);
    up(2);
    down(3);
    up(3);
    click();
    click();
    expect(bought).toEqual(['3600', '3600']);
  });

  it('buys by assistive technology soon after two such fingers that never clicked', () => {
    down(2);
    newPrice();
    up(2);
    down(3);
    up(3);
    assistive();
    expect(bought).toEqual(['3600']);
    // One that counts its clicks looks like a finger's, so it is refused for each of them.
    click();
    click();
    click();
    expect(bought).toEqual(['3600', '3600']);
  });
});

it('buys by a click that counts as a pointer’s and comes with no pointer events', () => {
  newPrice();
  fireEvent.click(button(), { detail: 1 });
  expect(bought).toEqual(['3600']);
});

// A choice from a list in the same form: its lift has no press before it, and no device either.
it('buys by a mouse click right after a lift that says nothing of its device', () => {
  fireEvent.pointerUp(button());
  mouseClick();
  expect(bought).toEqual(['3250']);
});

it('buys by such a click after a tap at the old price', () => {
  tap(2);
  newPrice();
  fireEvent.click(button(), { detail: 1 });
  expect(bought).toEqual(['3250', '3600']);
});

it('buys by a tap right after a mouse press that ended in no click', () => {
  mouseDown();
  newPrice();
  // As in Chromium and WebKit when the right button is let go first.
  fireEvent.pointerUp(button(), mouse);
  fingerDown(2);
  otherFingerUp(2);
  clickOf('mouse');
  expect(bought).toEqual(['3600']);
});

it('buys nothing by a late tap at the old price, after the mouse has clicked meanwhile', () => {
  fingerDown(2);
  newPrice();
  otherFingerUp(2);
  mouseClick();
  mouseDown();
  // The tap's own click, named as WebKit names it.
  clickOf('mouse');
  expect(bought).toEqual([]);

  mouseUp();
  expect(bought).toEqual(['3600']);
});

it('buys nothing by a held mouse when a finger with the mouse’s own number was lifted', () => {
  mouseDown();
  newPrice();
  fingerDown(0);
  otherFingerUp(0);
  fireEvent.pointerUp(button(), mouse);
  clickOf('mouse');
  expect(bought).toEqual([]);
});

it('refuses such a click once at most after fingers that scrolled the page from Buy', () => {
  for (const id of [2, 3, 4]) {
    fingerDown(id);
    fireEvent.pointerCancel(button(), finger(id));
  }
  newPrice();
  fireEvent.click(button(), { detail: 1 });
  fireEvent.click(button(), { detail: 1 });
  expect(bought).toEqual(['3600']);
});

it('buys nothing by a finger that was down before this button was drawn', () => {
  fireEvent.pointerUp(button(), finger(2));
  clickOf('touch');
  expect(bought).toEqual([]);
  tap(3);
  expect(bought).toEqual(['3250']);
});

/**
 * Made while the page was busy with the redraw, and heard once the new price has stood for
 * long: the browser stamps it as it is made (Codex, s942n round 1).
 */
describe('a press made at the old price and heard at the new one', () => {
  const late: [string, () => Event, () => void, () => void][] = [
    ['the mouse', () => createEvent.pointerDown(button(), mouse), mouseUp, mouseClick],
    [
      'a finger',
      () => createEvent.pointerDown(button(), finger(2)),
      () => {
        otherFingerUp(2);
        clickOf('touch');
      },
      () => tap(3),
    ],
    [
      'a mousedown without a pointerdown',
      () => createEvent.mouseDown(button()),
      () => void fireEvent.click(button(), { detail: 1 }),
      mouseClick,
    ],
    ['Space', () => createEvent.keyDown(button(), { key: ' ' }), spaceUp, space],
    // Its click may be stamped as the page makes it.
    ['Enter', () => createEvent.keyDown(button(), { key: 'Enter' }), assistive, enter],
    ['a click alone', () => createEvent.click(button()), () => {}, assistive],
  ];

  it.each(late)('buys nothing by %s, and the next press buys', (_by, make, end, next) => {
    wait();
    const made = make();
    act(() => void vi.advanceTimersByTime(5));
    newPrice();
    fireEvent(button(), made);
    end();
    expect(bought).toEqual([]);

    next();
    expect(bought).toEqual(['3600']);
  });

  it.each(late)('buys nothing by %s when nobody can tell when it was made', (...row) => {
    const [, make, end, next] = row;
    newPrice();
    const made = make();
    Object.defineProperty(made, 'timeStamp', { value: 0 });
    fireEvent(button(), made);
    end();
    expect(bought).toEqual([]);

    next();
    expect(bought).toEqual(['3600']);
  });

  it('buys by a press made at the new price, however late it is heard', () => {
    newPrice();
    const made = createEvent.pointerDown(button(), mouse);
    wait();
    fireEvent(button(), made);
    mouseUp();
    expect(bought).toEqual(['3600']);
  });

  it('buys nothing by a press made before the button was there', () => {
    const made = createEvent.pointerDown(button(), mouse);
    drawn.unmount();
    wait();
    drawn = render(<Buy price="3600" bought={bought} />);
    fireEvent(button(), made);
    mouseUp();
    expect(bought).toEqual([]);

    mouseClick();
    expect(bought).toEqual(['3600']);
  });
});

/** A tap on a row can bring Buy under the finger, which then taps the same spot again. */
describe('a button that rests when it first appears', () => {
  const appear = (key: string) =>
    drawn.rerender(<Buy key={key} price="3250" bought={bought} restsAtFirst />);
  const after = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
  const tap = () => {
    fingerDown(2);
    fingerUp(2);
  };

  beforeEach(() => appear('first'));

  it.each([
    ['a tap', tap],
    ['a mouse click', mouseClick],
    ['a click with no pointer events', () => void clickOf('mouse')],
  ])('buys nothing by %s 350 ms later, and buys by the next one', (_by, press) => {
    after(350);
    press();
    expect(bought).toEqual([]);
    after(350);
    press();
    expect(bought).toEqual(['3250']);
  });

  it('buys nothing by a press begun in the rest and lifted after it', () => {
    after(350);
    fingerDown(2);
    after(300);
    fingerUp(2);
    expect(bought).toEqual([]);
  });

  it('rests again when it goes and comes back', () => {
    after(600);
    appear('again');
    after(350);
    tap();
    expect(bought).toEqual([]);
    after(350);
    tap();
    expect(bought).toEqual(['3250']);
  });

  it('buys at once by a key or a screen reader, which nothing can slide under', () => {
    after(50);
    fireEvent.click(button(), { detail: 0 });
    expect(bought).toEqual(['3250']);
  });
});

it('buys at once where no rest is asked for', () => {
  drawn.rerender(<Buy key="other" price="3250" bought={bought} />);
  act(() => void vi.advanceTimersByTime(50));
  mouseClick();
  expect(bought).toEqual(['3250']);
});
