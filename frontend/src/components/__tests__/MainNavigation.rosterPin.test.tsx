/**
 * The stable's pinned barns stop at the top bar's real height (Equoria-0uou6).
 *
 * With large browser text the bar takes a second row on a phone, so the height
 * written in tokens.css is no longer enough: the bar publishes its own.
 */
import React from 'react';
import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, MockAuthProvider } from '../../test/utils';
import MainNavigation from '../layout/MainNavigation';

const pinTop = () => document.documentElement.style.getPropertyValue('--roster-pin-top');

let observed: Array<{ element: Element; notify: () => void }> = [];

class ControlledResizeObserver {
  constructor(private readonly callback: () => void) {}
  observe(element: Element) {
    observed.push({ element, notify: this.callback });
  }
  unobserve() {}
  disconnect() {
    observed = observed.filter(({ notify }) => notify !== this.callback);
  }
}

function resizeHeader(height: number) {
  const header = screen.getByTestId('main-navigation');
  vi.spyOn(header, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 320, height));
  act(() => {
    observed.filter(({ element }) => element === header).forEach(({ notify }) => notify());
  });
}

function renderHeader() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MockAuthProvider>
        <MemoryRouter>
          <MainNavigation />
        </MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
}

describe('where the stable’s barns pin (Equoria-0uou6)', () => {
  beforeEach(() => {
    observed = [];
    vi.stubGlobal('ResizeObserver', ControlledResizeObserver);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('follows the top bar’s height as it grows and shrinks', () => {
    renderHeader();
    resizeHeader(164.5);
    expect(pinTop()).toBe('164.5px');
    resizeHeader(75);
    expect(pinTop()).toBe('75px');
  });

  it('keeps the stylesheet’s value while the bar has no height', () => {
    renderHeader();
    resizeHeader(0);
    expect(pinTop()).toBe('');
  });

  it('gives the stylesheet’s value back when the bar goes away', () => {
    const { unmount } = renderHeader();
    resizeHeader(164.5);
    expect(pinTop()).toBe('164.5px');
    unmount();
    expect(pinTop()).toBe('');
    expect(observed).toEqual([]);
  });
});
