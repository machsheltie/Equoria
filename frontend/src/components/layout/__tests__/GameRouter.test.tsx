/**
 * A pressed link whose page hangs (Equoria-sne4j). The real router, React transition and
 * lazy pages; only the moment a page's code arrives is given. The same in a browser:
 * tests/e2e/page-never-blank.spec.ts.
 */
import { lazy, useEffect } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { Link, Navigate, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GamePages, GameRouter } from '../GameRouter';

beforeEach(() => {
  window.history.replaceState(null, '', '/');
  vi.useFakeTimers();
});
afterEach(() => void vi.useRealTimers());

const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const isSlow = () => screen.queryByText('This page is taking too long') !== null;
const press = (name: string) => act(async () => void fireEvent.click(screen.getByText(name)));
const goBack = () =>
  act(async () => {
    window.history.back();
    await vi.advanceTimersByTimeAsync(1); // jsdom goes back on a timer
  });

/** A page whose code is out until `arrive`. */
function slowPage(words: string) {
  let arrive = () => {};
  const code = new Promise<{ default: () => React.JSX.Element }>((resolve) => {
    arrive = () => resolve({ default: () => <p>{words}</p> });
  });
  return { Page: lazy(() => code), arrive: () => act(async () => arrive()) };
}

/** The game with two slow pages and one that is there, and how often Home was opened. */
function openGame() {
  const first = slowPage('First page');
  const second = slowPage('Second page');
  const opened = { home: 0 };
  const Home = () => {
    useEffect(() => void (opened.home += 1), []);
    return (
      <>
        <p>Home page</p>
        <Link to="/first">First</Link>
        <Link to="/second">Second</Link>
        <Link to="/ready">Ready</Link>
        <Link to="/old">Old address</Link>
      </>
    );
  };
  render(
    <GameRouter>
      <GamePages>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/first" element={<first.Page />} />
          <Route path="/second" element={<second.Page />} />
          <Route path="/ready" element={<Link to="/">Ready page</Link>} />
          <Route path="/old" element={<Navigate to="/first" replace />} />
        </Routes>
      </GamePages>
    </GameRouter>
  );
  return { first, second, opened };
}

describe('a link pressed in the game', () => {
  it('keeps the old page for 15 seconds, then puts the card in its place', async () => {
    const { opened } = openGame();
    await press('First');
    expect(window.location.pathname).toBe('/first');
    await pass(14_999);
    expect(screen.getByText('Home page')).toBeVisible();
    expect(isSlow()).toBe(false);
    await pass(1);
    expect(isSlow()).toBe(true);
    expect(screen.queryByText('Home page')).toBeNull();
    expect(opened.home).toBe(1);
    await pass(60_000);
    expect(isSlow()).toBe(true);
  });

  it('shows the page when it comes after all, and then the old one on Back', async () => {
    const { first } = openGame();
    await press('First');
    await pass(20_000);
    await first.arrive();
    expect(screen.getByText('First page')).toBeVisible();
    expect(isSlow()).toBe(false);
    await goBack();
    expect(screen.getByText('Home page')).toBeVisible();
    // Its code is here now.
    await press('First');
    expect(screen.getByText('First page')).toBeVisible();
  });

  it('Back from the card opens the old page', async () => {
    openGame();
    await press('First');
    await pass(20_000);
    expect(isSlow()).toBe(true);
    await goBack();
    expect(screen.getByText('Home page')).toBeVisible();
    expect(isSlow()).toBe(false);
  });

  it('after a card and Back, the next slow link has its own 15 seconds', async () => {
    openGame();
    await press('First');
    await pass(20_000);
    expect(isSlow()).toBe(true);
    await goBack();
    await press('Second');
    expect(isSlow()).toBe(false);
    await pass(14_999);
    expect(isSlow()).toBe(false);
    expect(screen.getByText('Home page')).toBeVisible();
    await pass(1);
    expect(isSlow()).toBe(true);
  });

  it('counts each link from its own press', async () => {
    openGame();
    await press('First');
    await pass(10_000);
    await press('Second');
    await pass(14_999);
    expect(isSlow()).toBe(false);
    await pass(1);
    expect(isSlow()).toBe(true);
  });

  it('does not count anew when the same link is pressed again', async () => {
    openGame();
    await press('First');
    await pass(10_000);
    await press('First');
    await pass(5_000);
    expect(isSlow()).toBe(true);
  });

  it('another link that works ends the wait', async () => {
    openGame();
    await press('First');
    await pass(10_000);
    await press('Ready');
    expect(screen.getByText('Ready page')).toBeVisible();
    await pass(30_000);
    expect(isSlow()).toBe(false);
  });

  it('Back ends the wait and leaves the page as it was; pressed again it counts anew', async () => {
    const { opened } = openGame();
    await press('First');
    await pass(10_000);
    await goBack();
    await pass(30_000);
    expect(isSlow()).toBe(false);
    expect(opened.home).toBe(1);
    await press('First');
    await pass(14_999);
    expect(isSlow()).toBe(false);
    await pass(1);
    expect(isSlow()).toBe(true);
  });

  it('tells of a slow page behind an old address too', async () => {
    openGame();
    await press('Old address');
    expect(window.location.pathname).toBe('/first');
    await pass(15_000);
    expect(isSlow()).toBe(true);
  });
});
