/**
 * The stable name on the banner (Equoria-e31ko.11; design draft CU-06): a name that does
 * not fit the name band moves to a caption under the banner, never cut. The test page has
 * no layout, so only the browser's measurements (heights, widths, resize notices) are
 * stood in for here; the fit itself was checked in real Chromium.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { StableBanner } from '../StableBanner';
import { readyCatalog, storedCrest } from './crestFixture';

const BAND = { height: 46, width: 183 };
let text = { height: 14, width: 100 };
let resized: Array<() => void> = [];
const realResizeObserver = window.ResizeObserver;

beforeEach(() => {
  text = { height: 14, width: 100 };
  resized = [];
  window.ResizeObserver = class {
    constructor(callback: ResizeObserverCallback) {
      resized.push(() => callback([], this as unknown as ResizeObserver));
    }
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(BAND.height);
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(BAND.width);
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(() => text.height);
  vi.spyOn(Element.prototype, 'scrollWidth', 'get').mockImplementation(() => text.width);
});

afterEach(() => {
  window.ResizeObserver = realResizeObserver;
  vi.restoreAllMocks();
});

const banner = (stableName: string) => (
  <StableBanner catalog={readyCatalog} document={storedCrest} stableName={stableName} />
);

describe('stable banner name', () => {
  it('stays in the name band when it fits', () => {
    render(banner('Moonlit Meadows'));
    expect(screen.getByTestId('stable-banner-name')).not.toHaveAttribute('data-spills');
    expect(screen.queryByTestId('stable-banner-caption')).not.toBeInTheDocument();
  });

  it('moves whole to a caption under the banner when it is taller than the band', () => {
    const name = 'W'.repeat(40);
    text = { height: 55, width: 183 };
    render(banner(name));
    const caption = screen.getByTestId('stable-banner-caption');
    expect(caption.textContent).toBe(name);
    expect(screen.getByTestId('stable-banner')).not.toContainElement(caption);
    expect(screen.getByTestId('stable-banner-name')).toHaveAttribute('data-spills');
  });

  it('moves to the caption when it is wider than the band', () => {
    text = { height: 14, width: 200 };
    render(banner('Wide'));
    expect(screen.getByTestId('stable-banner-caption')).toHaveTextContent('Wide');
  });

  it('follows a later change of size, both ways', () => {
    render(banner('Moonlit Meadows'));
    text = { height: 55, width: 183 };
    act(() => resized.forEach((notice) => notice()));
    expect(screen.getByTestId('stable-banner-caption')).toHaveTextContent('Moonlit Meadows');
    text = { height: 14, width: 100 };
    act(() => resized.forEach((notice) => notice()));
    expect(screen.queryByTestId('stable-banner-caption')).not.toBeInTheDocument();
  });
});
