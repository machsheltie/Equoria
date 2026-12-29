/**
 * The player guide says in words what a trainer's stars do (Equoria-p5mcw.3).
 *
 * Owner ruling Q-DESK-974 A: every session gives +5; a trainer with two or more stars
 * now and then draws out one point more, more stars more often; a Rookie never does.
 * Players are told no odds, counts or talk of luck.
 */

import { describe, it, expect } from 'vitest';
import { newPlayerGuide, type GuideBlock } from '../newPlayerGuide';

const stars =
  '**Stars tell, slowly.** Now and then, a trainer with two or more stars draws one extra point out of a session, and it goes to the discipline your horse trained that day. The more stars, the more often it comes. A Rookie draws out no extra points.';
const carried =
  '**The work stays with the horse.** If a new trainer takes over, they pick up where the last one left off.';
const showStep =
  '**Training:** +5 for every week the horse has trained in that discipline, and any extra points it earned in training along the way.';

function listItems(sectionId: string): string[] {
  const section = newPlayerGuide.find((s) => s.id === sectionId);
  return (section?.blocks ?? [])
    .filter((b): b is Extract<GuideBlock, { kind: 'list' }> => b.kind === 'list')
    .flatMap((b) => [...b.items]);
}

describe("guide: what a trainer's stars do", () => {
  it('lists the two new lines in Training, right after the session fee', () => {
    const items = listItems('training');
    const fee = items.findIndex((item) => item.includes('**session fee**'));
    expect(fee).toBeGreaterThanOrEqual(0);
    expect(items.slice(fee + 1, fee + 3)).toEqual([stars, carried]);
  });

  it('says in Staff levels that trainer stars do more than set the session fee', () => {
    const section = newPlayerGuide.find((s) => s.id === 'staff-levels');
    expect(JSON.stringify(section)).toContain(
      "A trainer's stars set the session fee. A trainer with two or more stars also draws out an extra point now and then, more often with more stars."
    );
  });

  it('says five weeks of training adds at least +25', () => {
    const text = JSON.stringify(newPlayerGuide);
    expect(text).toContain(
      'Five weeks of Hunter training adds at least +25 to its Hunter training score.'
    );
    expect(text).not.toContain('adds +25 to its Hunter');
  });

  it('counts the extra points in the show training step', () => {
    expect(JSON.stringify(newPlayerGuide)).toContain(showStep);
  });

  it('gives no odds, counts or talk of luck in the new lines', () => {
    const shows = newPlayerGuide
      .flatMap((section) => section.blocks)
      .flatMap((b) => (b.kind === 'list' ? [...b.items] : []));
    const lines = [
      ...listItems('training').filter((item) => /stars draws|new trainer/.test(item)),
      ...shows.filter((item) => item.includes('it earned in training')),
    ];
    expect(lines).toHaveLength(3);
    for (const line of lines) {
      expect(line.replace('+5 for every week', '')).not.toMatch(
        /chance|luck|random|percent|%|every \d/i
      );
    }
  });
});
