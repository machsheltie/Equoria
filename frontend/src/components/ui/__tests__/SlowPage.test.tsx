/**
 * Waits that follow straight on each other are one wait to the player (Equoria-f0wo0):
 * the start of the game, the sign-in check and the page's code share its 15 seconds.
 */
import { act, render, screen } from '@testing-library/react';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { goOnWaitingFromPageOpening, SlowPage, useIsSlow } from '../SlowPage';

function Wait({ name }: { name: string }) {
  return useIsSlow() ? <SlowPage /> : <p>{name}</p>;
}
const pass = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const isSlow = () => screen.queryByText('This page is taking too long') !== null;

// One clock for all the tests, as a page has.
beforeAll(() => void vi.useFakeTimers());
afterAll(() => void vi.useRealTimers());
beforeEach(() => pass(60_000)); // well after the wait of the test before

describe('useIsSlow', () => {
  it('counts one 15 seconds over two waits that follow on each other', () => {
    const { rerender } = render(<Wait key="1" name="sign-in" />);
    pass(9_000);
    rerender(<Wait key="2" name="code" />);
    pass(5_999);
    expect(isSlow()).toBe(false);
    pass(1);
    expect(isSlow()).toBe(true);
  });

  it('keeps the card up when the next wait takes over', () => {
    const { rerender } = render(<Wait key="1" name="sign-in" />);
    pass(15_000);
    rerender(<Wait key="2" name="code" />);
    expect(isSlow()).toBe(true);
    expect(screen.queryByText('code')).toBeNull();
  });

  it('counts anew once a page has been shown in between', () => {
    const { rerender } = render(<Wait key="1" name="first" />);
    pass(14_000);
    rerender(<p>A page</p>);
    pass(2_000);
    rerender(<Wait key="2" name="second" />);
    pass(14_999);
    expect(isSlow()).toBe(false);
    pass(1);
    expect(isSlow()).toBe(true);
  });

  it('counts anew after a page that was shown only for a moment', () => {
    const { rerender } = render(<Wait key="1" name="first" />);
    pass(10_000);
    rerender(<p>A page</p>);
    pass(300);
    rerender(<Wait key="2" name="second" />);
    pass(14_999);
    expect(isSlow()).toBe(false);
    pass(1);
    expect(isSlow()).toBe(true);
  });

  it('counts the time the game took to start', () => {
    // The page was opened ten seconds ago.
    const clock = performance.now.bind(performance);
    const opened = clock() - 10_000;
    vi.spyOn(performance, 'now').mockImplementation(() => clock() - opened);
    goOnWaitingFromPageOpening();
    render(<Wait name="sign-in" />);
    pass(4_999);
    expect(isSlow()).toBe(false);
    pass(1);
    expect(isSlow()).toBe(true);
  });
});
