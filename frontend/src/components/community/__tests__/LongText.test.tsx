/**
 * "See more" on a long post or message (Equoria-55eo6, Q-DESK-1274): a short text shows whole with
 * no button; a long one shows its start, and the button opens the whole of it in place, by mouse or
 * keyboard, with the keyboard's place on the first new words.
 */

import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { LongText } from '../LongText';

const words = (length: number) => 'The grey mare trots home. '.repeat(3000).slice(0, length);
const renderText = (text: string) => render(<LongText text={text} what="post" />);
const shown = () => document.querySelector('p')?.textContent ?? '';
const moreButton = () => screen.getByRole('button', { name: 'See more of this post' });

describe('LongText', () => {
  it('shows a text of 1,000 characters or 15 lines whole, with no button', () => {
    for (const text of ['🐎'.repeat(1000), Array(15).fill('Oats').join('\n')]) {
      const { unmount } = renderText(text);
      expect(shown()).toBe(text);
      expect(screen.queryByRole('button')).toBeNull();
      unmount();
    }
  });

  it('shows the start of a longer one, ending between two words', () => {
    const text = words(63_206);
    renderText(text);
    expect(shown().length).toBeLessThanOrEqual(701);
    expect(shown().length).toBeGreaterThan(600);
    expect(shown().endsWith('…')).toBe(true);
    const start = shown().slice(0, -1);
    expect(text.startsWith(start)).toBe(true);
    expect(text[start.length]).toBe(' ');
  });

  it('shows the first 10 lines of a text of many short lines', () => {
    const stalls = (count: number) =>
      Array.from({ length: count }, (_, i) => `Stall ${i + 1}`).join('\n');
    renderText(stalls(40));
    expect(shown()).toBe(`${stalls(10)}…`);
  });

  it.each([
    ['a horse', '🐎'],
    ['a family', '👨‍👩‍👧‍👦'],
    ['a flag', '🇮🇸'],
    ['an emoji with its style mark', '🏷️'],
    ['an accented letter', 'e\u0301'],
  ])('never cuts %s', (_what, character) => {
    renderText(character.repeat(1001));
    expect(shown()).toBe(`${character.repeat(700)}…`);
  });

  it('opens and closes by keyboard, whole to the last character', async () => {
    const text = words(63_206);
    const user = userEvent.setup();
    renderText(text);
    const closed = shown();

    await user.tab();
    expect(moreButton()).toHaveFocus();
    expect(moreButton()).toHaveAttribute('aria-expanded', 'false');
    expect(moreButton()).toHaveAttribute('aria-controls', document.querySelector('p')?.id);
    await user.keyboard('{Enter}');

    expect(shown() === text).toBe(true);
    // A screen reader goes on from the first word that was not there before.
    const place = document.activeElement?.textContent ?? '';
    expect(place.length).toBeGreaterThan(0);
    expect(`${closed.slice(0, -1)}${place}` === text).toBe(true);

    await user.tab();
    const less = screen.getByRole('button', { name: 'See less of this post' });
    expect(less).toHaveFocus();
    expect(less).toHaveAttribute('aria-expanded', 'true');
    await user.keyboard(' ');
    expect(shown()).toBe(closed);
    expect(moreButton()).toHaveFocus();
  });
});
