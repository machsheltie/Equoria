/**
 * A switched-off gold button keeps readable words and looks off (Equoria-ip1jf).
 *
 * At 40% opacity its words measured about 1.3 to 1. The rules read here are the ones
 * in the document: button.css arrives only because button.tsx imports it, and the
 * horse page's sheet is put there with everything it imports. Contrast is worked out
 * from the real token values.
 */

import React from 'react';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { render, screen } from '@testing-library/react';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import horsePageCss from '@/styles/horsePage.css?inline';
import { Button, type ButtonProps } from '../button';

const tokens = readFileSync(path.resolve(__dirname, '../../../styles/tokens.css'), 'utf8').replace(
  /\/\*[\s\S]*?\*\//g,
  ''
);

/** The style rules in the document that apply to this element itself, not to a `::` part. */
const rulesFor = (element: Element) =>
  Array.from(document.styleSheets)
    .filter((sheet) => !sheet.disabled)
    .flatMap((sheet) => Array.from(sheet.cssRules))
    .filter((rule): rule is CSSStyleRule => 'selectorText' in rule)
    .filter(({ selectorText }) => !selectorText.includes('::') && element.matches(selectorText));

/** Only the shared switched-off rule names both gold buttons. */
const offRulesFor = (element: Element) =>
  rulesFor(element).filter(
    ({ selectorText }) =>
      selectorText.includes('.button-gold') && selectorText.includes('.horse-page-button--primary')
  );

/** What the shared switched-off rule declares, taken from an element it applies to. */
function offLook(element: Element) {
  const [rule] = offRulesFor(element);
  expect(rule, 'the switched-off rule is loaded and applies').toBeDefined();
  return {
    plate: rule.style.getPropertyValue('background'),
    edge: rule.style.getPropertyValue('box-shadow'),
    words: rule.style.getPropertyValue('color'),
  };
}

/** A token's own value (its first declaration), as [red, green, blue, alpha]. */
function colour(value: string): number[] {
  const name = /^var\((--[\w-]+)\)$/.exec(value)?.[1];
  if (name) {
    const declared = new RegExp(`${name}:\\s*([^;]+);`).exec(tokens);
    expect(declared, `${name} is declared in tokens.css`).not.toBeNull();
    return colour(declared![1].trim());
  }
  const hex = /^#([0-9a-f]{6})$/i.exec(value)?.[1];
  if (hex) return [0, 2, 4].map((at) => parseInt(hex.slice(at, at + 2), 16)).concat(1);
  const rgba = /^rgba\(([^)]+)\)$/.exec(value)?.[1];
  expect(rgba, `${value} is a colour this test can read`).toBeDefined();
  return rgba!.split(',').map(Number);
}

function contrast(a: number[], b: number[]) {
  const luminance = (rgb: number[]) => {
    const [r, g, bl] = rgb.slice(0, 3).map((channel) => {
      const part = channel / 255;
      return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

const button = (props: ButtonProps) => {
  render(<Button {...props}>Feed</Button>);
  return screen.getByRole('button', { name: 'Feed' });
};

const horsePageButton = (kind: string, props: React.ComponentProps<'button'>) => {
  render(
    <button type="button" className={`horse-page-button ${kind}`} {...props}>
      Confirm
    </button>
  );
  return screen.getByRole('button', { name: 'Confirm' });
};

/** Readable on every backdrop, and nothing about it says "ready". */
function expectOffAndReadable(element: Element) {
  const look = offLook(element);
  const plate = colour(look.plate);
  expect(plate[3], 'the plate is solid, so no backdrop shows through').toBe(1);
  expect(contrast(colour(look.words), plate)).toBeGreaterThanOrEqual(4.5);

  // A ready secondary button (Cancel) has a gilt edge and --text-primary words.
  expect(look.words).toBe('var(--text-muted)');
  expect(`${look.plate} ${look.edge}`).not.toMatch(/gold|gilt|brass/);

  const faded = rulesFor(element).filter(({ style }) => {
    const opacity = style.getPropertyValue('opacity');
    return opacity !== '' && opacity !== '1';
  });
  expect(faded.map(({ selectorText }) => selectorText)).toEqual([]);
}

describe('a switched-off gold button', () => {
  it('has readable words and looks off, by the sheet button.tsx imports', () => {
    const off = button({ disabled: true });
    expectOffAndReadable(off);
    expect(off.className).not.toMatch(/opacity-/);
  });

  it.each([
    ['a ready gold button', {}],
    ['a pending gold button', { pending: true }],
    ['a pending gold button that keeps the focus', { pending: true, keepFocusWhilePending: true }],
    ['a switched-off secondary button', { variant: 'secondary', disabled: true }],
  ] as [string, ButtonProps][])('leaves %s as it was', (_name, props) => {
    expect(offRulesFor(button(props))).toEqual([]);
  });
});

describe("the horse page's own gold button", () => {
  let sheet: HTMLStyleElement;
  let others: CSSStyleSheet[];

  // Only the horse page's own sheet is on, so the shared rule must come with it.
  beforeEach(() => {
    others = Array.from(document.styleSheets).filter((other) => !other.disabled);
    others.forEach((other) => (other.disabled = true));
    sheet = document.createElement('style');
    sheet.textContent = horsePageCss;
    document.head.append(sheet);
  });

  afterEach(() => {
    sheet.remove();
    others.forEach((other) => (other.disabled = false));
  });

  it.each([
    ['disabled', { disabled: true }],
    ['aria-disabled', { 'aria-disabled': true }],
  ] as [string, React.ComponentProps<'button'>][])(
    'has readable words and looks off when %s',
    (_name, props) => {
      expectOffAndReadable(horsePageButton('horse-page-button--primary', props));
    }
  );

  it.each([
    ['ready gold', 'horse-page-button--primary', {}],
    ['pending gold', 'horse-page-button--primary', { disabled: true, 'aria-busy': true }],
    ['switched-off quiet', 'horse-page-button--quiet', { disabled: true }],
  ] as [string, string, React.ComponentProps<'button'>][])(
    'leaves a %s one as it was',
    (_name, kind, props) => {
      expect(offRulesFor(horsePageButton(kind, props))).toEqual([]);
    }
  );

  it('still fades the switched-off quiet one', () => {
    const quiet = horsePageButton('horse-page-button--quiet', { disabled: true });
    const opacities = rulesFor(quiet).map(({ style }) => style.getPropertyValue('opacity'));
    expect(opacities).toContain('0.4');
  });
});

describe('a pending gold button', () => {
  it.each([
    ['', {}],
    [' that keeps the focus', { keepFocusWhilePending: true }],
  ] as [string, ButtonProps][])('%s keeps the dimmed brass', (_name, props) => {
    expect(button({ ...props, pending: true })).toHaveClass('opacity-40', 'pointer-events-none');
  });
});
