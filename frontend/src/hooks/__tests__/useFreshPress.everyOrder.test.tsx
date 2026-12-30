/**
 * Every short order, and many long ones, of what a mouse, two fingers, a pen, the space bar
 * and a screen reader can do on a Buy button while its price changes (Equoria-gt5pt).
 *
 * The model below knows what no page can: which press each click really ends. It says
 * nothing of how the hook decides. A click must not buy when its press began at another price
 * or when nobody could have read the new one yet. Any other must buy. What a click says of its
 * pointer is as Chromium, WebKit and older browsers say it (seen in GitHub run 52857629292).
 */
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useFreshPress } from '@/hooks/useFreshPress';

const Buy: React.FC<{ price: number; bought: number[] }> = ({ price, bought }) => {
  const press = useFreshPress(String(price));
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

type Pointer = 'mouse' | 'finger' | 'other finger' | 'pen';
const kinds = { mouse: 'mouse', finger: 'touch', 'other finger': 'touch', pen: 'pen' };
/** A press as it really is. `liftedAt` is Infinity when the page was never told of the lift. */
type Press = {
  by: Pointer | 'key';
  price: number;
  id?: number;
  liftedAt?: number;
  hasClicked?: boolean;
  /** Nothing tells its click from that of another press lifted at about the same time. */
  isInDoubt?: boolean;
};
/** What a click names: its own pointer, the mouse also for a tap, or nothing. */
type Names = 'its pointer' | 'the mouse' | 'nothing';

/** One button and all that is done to it. */
class Play {
  price = 1000;
  changedAt = -Infinity;
  bought: number[] = [];
  presses: Press[] = [];
  /** Lifted, with the click still to come, as the page is slow. */
  late: Press | undefined;
  hasRightButtonToo = false;
  /** The mouse is 1. Each touch of a finger or a pen has a number of its own. */
  lastId = 1;
  said: string[] = [];
  wrong: string | undefined;
  mustBuy = 0;
  mustNot = 0;
  page = render(<Buy price={1000} bought={this.bought} />);
  button = screen.getByRole('button', { name: 'Buy' });

  constructor(readonly names: Names) {
    // What jsdom stamps an event with. A browser puts a tap's click in line within a third of a
    // second, so what is heard before a late one was done by then, however late it is heard.
    vi.spyOn(Date, 'now').mockImplementation(() => {
      const now = performance.now();
      return this.late ? Math.min(now, this.late.liftedAt! + 300) : now;
    });
  }

  held(by: Press['by']) {
    return this.presses.find((press) => press.by === by && press.liftedAt === undefined);
  }
  down(by: Pointer, button = 0) {
    // What the page was not told of ends with the next press of the same pointer.
    this.presses = this.presses.filter((press) => press.by !== by || press.liftedAt !== Infinity);
    const isFinger = kinds[by] === 'touch';
    const isPrimary = !isFinger || !(this.held('finger') || this.held('other finger'));
    const id = by === 'mouse' ? 1 : (this.lastId += 1);
    this.presses.push({ by, price: this.price, id });
    const pointer = { pointerId: id, pointerType: kinds[by], isPrimary, button };
    // With the right button down already, the left one comes as a move.
    const isSecond = by === 'mouse' && button === 0 && this.hasRightButtonToo;
    if (isSecond) fireEvent.pointerMove(this.button, { ...pointer, buttons: 3 });
    else fireEvent.pointerDown(this.button, { ...pointer, buttons: button === 2 ? 2 : 1 });
    if (by === 'mouse') fireEvent.mouseDown(this.button, { button });
  }
  lift(by: Pointer, at: Element = this.button, button = 0) {
    const press = this.held(by)!;
    this.noteLift(press);
    fireEvent.pointerUp(at, { pointerId: press.id, pointerType: kinds[by], button });
    return press;
  }
  noteLift(press: Press) {
    press.liftedAt = performance.now();
    if (this.names === 'its pointer' && kinds[press.by as Pointer] === 'touch') return;
    for (const other of this.presses) {
      if (other === press || other.by === 'key' || other.liftedAt === undefined) continue;
      const isNear = this.late === other || press.liftedAt - other.liftedAt < 500;
      if (!isNear || (other.hasClicked && !other.isInDoubt)) continue;
      press.isInDoubt = true;
      if (!other.hasClicked) other.isInDoubt = true;
    }
  }
  /** The click that ends a pointer's `press`. */
  click(press: Press) {
    const kind = kinds[press.by as Pointer];
    if (kind !== 'mouse') fireEvent.mouseDown(this.button);
    fireEvent.mouseUp(this.button);
    const more = { bubbles: true, cancelable: true, detail: 1 };
    const named =
      this.names === 'the mouse'
        ? { pointerId: 1, pointerType: 'mouse' }
        : { pointerId: press.id, pointerType: kind };
    const click =
      this.names === 'nothing'
        ? new MouseEvent('click', more)
        : new PointerEvent('click', { ...more, ...named });
    this.judge(press, () => fireEvent(this.button, click));
  }
  /** The click of a key, or of a screen reader. */
  keyClick(press: Press = { by: 'key', price: this.price }) {
    this.judge(press, () => fireEvent.click(this.button));
  }
  judge(press: Press, click: () => void) {
    const now = performance.now();
    const isGood = press.price === this.price && now - this.changedAt >= 500;
    // Its click came so late that another press was lifted, or clicked, in between.
    const isOvertaken =
      press.liftedAt !== undefined &&
      this.presses.some(({ by, liftedAt }) => by !== 'key' && liftedAt! > press.liftedAt!);
    press.hasClicked = true;
    const before = this.bought.length;
    click();
    const hasBought = this.bought.length > before;
    const must = isGood && !press.isInDoubt && !isOvertaken;
    if (must) this.mustBuy += 1;
    if (!isGood) this.mustNot += 1;
    if (hasBought ? !isGood : must) {
      this.wrong ??= `${this.said.join(' > ')}: ${hasBought ? 'bought' : 'did not buy'}`;
    }
  }
  take({ name, run }: Step) {
    this.said.push(name);
    // Two things are never quite at once.
    vi.advanceTimersByTime(1);
    run(this);
  }
  /** Whatever is held is let go, and then each press of its own buys. */
  end() {
    this.said.push('all let go, a while, a mouse click');
    this.late = undefined;
    if (this.hasRightButtonToo) rightUp.run(this);
    for (const by of Object.keys(kinds) as Pointer[]) if (this.held(by)) this.lift(by);
    vi.advanceTimersByTime(600);
    this.down('mouse');
    this.click(this.lift('mouse'));
    this.said.push('a tap');
    this.down('finger');
    this.click(this.lift('finger'));
    this.page.unmount();
  }
}

interface Step {
  name: string;
  can: (_play: Play) => boolean;
  run: (_play: Play) => void;
}
const step = (name: string, run: Step['run'], can: Step['can'] = () => true): Step => ({
  name,
  can,
  run,
});

function stepsOf(by: Pointer) {
  const isHeld = (play: Play) => !!play.held(by) && !(by === 'mouse' && play.hasRightButtonToo);
  return {
    down: step(
      `${by} down`,
      (play) => play.down(by),
      (play) => !play.held(by)
    ),
    up: step(`${by} up`, (play) => play.click(play.lift(by)), isHeld),
    // The glass goes on telling the button of its finger; the mouse tells what is under it.
    off: step(
      `${by} let go elsewhere`,
      (play) => void play.lift(by, by === 'mouse' ? document.body : play.button),
      isHeld
    ),
    later: step(
      `${by} up, its click late`,
      (play) => {
        play.late = play.lift(by);
      },
      (play) => isHeld(play) && !play.late
    ),
    cancel: step(
      `${by} cancelled`,
      (play) => {
        const press = play.held(by);
        play.presses = play.presses.filter((each) => each !== press);
        fireEvent.pointerCancel(play.button, { pointerId: press!.id, pointerType: kinds[by] });
      },
      isHeld
    ),
  };
}
const mouse = stepsOf('mouse');
const finger = stepsOf('finger');

// The mouse goes on being one pointer, so its other buttons come and go as moves.
const aMove = { pointerId: 1, pointerType: 'mouse' };
const rightToo = step(
  'right button down too',
  (play) => {
    play.hasRightButtonToo = true;
    fireEvent.pointerMove(play.button, { ...aMove, button: 2, buttons: 3 });
    fireEvent.mouseDown(play.button, { button: 2 });
  },
  (play) => !!play.held('mouse') && !play.hasRightButtonToo
);
const rightFirst = step(
  'right button down, on Buy',
  (play) => {
    play.hasRightButtonToo = true;
    fireEvent.pointerDown(play.button, { ...aMove, button: 2, buttons: 2 });
    fireEvent.mouseDown(play.button, { button: 2 });
  },
  (play) => !play.held('mouse') && !play.hasRightButtonToo
);
const rightBeside = step(
  'right button down, beside Buy',
  (play) => {
    play.hasRightButtonToo = true;
  },
  (play) => !play.held('mouse') && !play.hasRightButtonToo
);
const leftUp = step(
  'left button up, the right still down',
  (play) => {
    const press = play.held('mouse')!;
    play.noteLift(press);
    fireEvent.pointerMove(play.button, { ...aMove, button: 0, buttons: 2 });
    play.click(press);
  },
  (play) => !!play.held('mouse') && play.hasRightButtonToo
);
const leftUpFirst = step(
  'left button up while the right is held',
  (play) => {
    rightToo.run(play);
    leftUp.run(play);
  },
  rightToo.can
);
const rightUp = step(
  'right button up',
  (play) => {
    play.hasRightButtonToo = false;
    if (play.held('mouse')) {
      fireEvent.pointerMove(play.button, { ...aMove, button: 2, buttons: 1 });
    } else {
      fireEvent.pointerUp(play.button, { ...aMove, button: 2, buttons: 0 });
    }
  },
  (play) => play.hasRightButtonToo
);
const spaceDown = step(
  'space down',
  (play) => {
    play.presses.push({ by: 'key', price: play.price });
    fireEvent.keyDown(play.button, { key: ' ' });
  },
  (play) => !play.held('key')
);
const spaceUp = step(
  'space up',
  (play) => {
    const press = play.held('key')!;
    press.liftedAt = performance.now();
    if (fireEvent.keyUp(play.button, { key: ' ' })) play.keyClick(press);
  },
  (play) => !!play.held('key')
);
const newPrice = step('new price', (play) => {
  play.price += 1;
  play.changedAt = performance.now();
  play.page.rerender(<Buy price={play.price} bought={play.bought} />);
});
const newPriceRead = step('new price, read', (play) => {
  newPrice.run(play);
  vi.advanceTimersByTime(600);
});
const priceBefore = step('the price before, read', (play) => {
  play.price -= 2;
  newPriceRead.run(play);
});

const allSteps = [
  ...[mouse.down, mouse.up, mouse.off, mouse.cancel, leftUpFirst, rightUp, spaceDown, spaceUp],
  ...[rightToo, rightFirst, rightBeside, leftUp, priceBefore],
  ...[finger, stepsOf('other finger'), stepsOf('pen')].flatMap((each) => Object.values(each)),
  newPrice,
  newPriceRead,
  step('a moment', () => vi.advanceTimersByTime(120)),
  step('a while', () => vi.advanceTimersByTime(600)),
  step(
    'the late click',
    (play) => {
      // A slow page can hear it at any time.
      const press = play.late!;
      play.late = undefined;
      play.click(press);
    },
    (play) => !!play.late
  ),
  step(
    'mouse let go where the page cannot hear it',
    (play) => {
      play.held('mouse')!.liftedAt = Infinity;
      fireEvent.blur(window);
    },
    (play) => !!play.held('mouse') && !play.hasRightButtonToo
  ),
  step('the mouse moves', (play) => {
    const left = play.hasRightButtonToo ? 2 : 1;
    const buttons = play.held('mouse') ? left : 0;
    const move = { pointerId: 1, pointerType: 'mouse', button: -1, buttons };
    fireEvent.pointerMove(document.body, move);
    for (const press of play.presses) {
      if (press.liftedAt === Infinity) press.liftedAt = performance.now();
    }
  }),
  step(
    'right click',
    (play) => {
      play.down('mouse', 2);
      play.lift('mouse', play.button, 2);
      play.presses.pop();
    },
    (play) => !play.held('mouse') && !play.hasRightButtonToo
  ),
  step('Enter', (play) => {
    if (fireEvent.keyDown(play.button, { key: 'Enter' })) play.keyClick();
  }),
  step('Enter still held', (play) => {
    // Its click would be meant for the price it went down at, or for nothing.
    if (fireEvent.keyDown(play.button, { key: 'Enter', repeat: true })) {
      play.keyClick({ by: 'key', price: 0 });
    }
  }),
  step('a screen reader presses', (play) => play.keyClick()),
  step('Shift', (play) => void fireEvent.keyDown(play.button, { key: 'Shift' })),
];

/** The orders of `length` steps that have a click after a new price. */
function everyOrder(length: number): Step[][] {
  const presses = [
    { down: mouse.down, ends: [mouse.up, leftUpFirst, mouse.off] },
    { down: finger.down, ends: [finger.up, finger.off] },
    { down: spaceDown, ends: [spaceUp] },
  ];
  const clicks = [mouse.up, leftUpFirst, finger.up, spaceUp];
  const orders: Step[][] = [];
  const go = (order: Step[], held: Step[]) => {
    if (order.length === length) {
      const changed = order.indexOf(newPriceRead);
      if (changed >= 0 && order.slice(changed).some((each) => clicks.includes(each))) {
        orders.push(order);
      }
      return;
    }
    go([...order, newPriceRead], held);
    for (const { down, ends } of presses) {
      if (!held.includes(down)) go([...order, down], [...held, down]);
      else {
        const others = held.filter((each) => each !== down);
        ends.forEach((end) => go([...order, end], others));
      }
    }
  };
  go([], []);
  return orders;
}

/** The same numbers every time (mulberry32). */
function dice(seed: number) {
  let state = seed;
  return (sides: number) => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) % sides;
  };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout'] });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

/** The shortest wrong ones first. */
function wrongOf(plays: Play[]) {
  const wrong = plays.flatMap((play) => play.wrong ?? []);
  return { wrong: wrong.length, first: wrong.sort((a, b) => a.length - b.length).slice(0, 5) };
}
const total = (plays: Play[], of: 'mustBuy' | 'mustNot') =>
  plays.reduce((sum, play) => sum + play[of], 0);

describe.each<[Names]>([['its pointer'], ['the mouse'], ['nothing']])(
  'a click names %s',
  (names) => {
    it('every order of five steps', () => {
      const plays = everyOrder(5).map((order) => {
        const play = new Play(names);
        for (const next of order) {
          if (play.hasRightButtonToo && next === mouse.down) play.take(rightUp);
          play.take(next);
        }
        play.end();
        return play;
      });
      expect(wrongOf(plays)).toEqual({ wrong: 0, first: [] });
      expect(plays).toHaveLength(766);
    }, 60_000);

    it('long orders of everything', () => {
      const plays = Array.from({ length: 1000 }, (_play, seed) => {
        const roll = dice(seed + 1);
        // Half of what there is, another half each time: so rare things meet more often.
        const some = allSteps.filter(() => roll(2) === 0);
        const play = new Play(names);
        for (let turn = 0; turn < 24; turn += 1) {
          const open = some.filter(({ can }) => can(play));
          if (open.length > 0) play.take(open[roll(open.length)]);
        }
        play.end();
        return play;
      });
      expect(wrongOf(plays)).toEqual({ wrong: 0, first: [] });
      // Both halves of the rule were put to the test, many times over.
      expect(total(plays, 'mustBuy')).toBeGreaterThan(1500);
      expect(total(plays, 'mustNot')).toBeGreaterThan(500);
    }, 60_000);
  }
);
