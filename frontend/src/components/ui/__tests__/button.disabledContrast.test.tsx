/**
 * A switched-off gold button keeps readable words (Equoria-ip1jf).
 *
 * At 40% opacity its words measured about 1.3 to 1. jsdom loads no stylesheet, so
 * this asks the real button whether the real rule in button.css applies to it,
 * and works out the contrast from the real token values.
 */

import React from 'react';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { Button, type ButtonProps } from '../button';

const read = (file: string) =>
  readFileSync(path.resolve(__dirname, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/** The first rule of button.css: its selector and what it declares. */
function offRule() {
  const [, selector, body] = /([^{}]+)\{([^{}]*)\}/.exec(read('../button.css'))!;
  const declarations = Object.fromEntries(
    body
      .split(';')
      .map((line) => line.split(/:(.*)/s).map((part) => part.trim()))
      .filter(([property]) => property)
  ) as Record<string, string>;
  return { selector: selector.trim(), declarations };
}

/** A token's own value (its first declaration), as [red, green, blue, alpha]. */
function colour(value: string): number[] {
  const tokens = read('../../../styles/tokens.css');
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

const over = (top: number[], under: number[]) =>
  [0, 1, 2].map((i) => top[i] * top[3] + under[i] * (1 - top[3])).concat(1);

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

describe('a switched-off gold button', () => {
  it('is not faded: nothing on it lowers its opacity', () => {
    expect(button({ disabled: true }).className).not.toMatch(/opacity-/);
    expect(offRule().declarations).not.toHaveProperty('opacity');
  });

  it('takes the switched-off rule', () => {
    expect(button({ disabled: true }).matches(offRule().selector)).toBe(true);
  });

  it.each([
    ['a ready gold button', {}],
    ['a pending gold button', { pending: true }],
    ['a pending gold button that keeps the focus', { pending: true, keepFocusWhilePending: true }],
    ['a switched-off secondary button', { variant: 'secondary', disabled: true }],
  ] as [string, ButtonProps][])('leaves %s as it was', (_name, props) => {
    expect(button(props).matches(offRule().selector)).toBe(false);
  });

  // The plate is see-through, so the words are measured on it over each page surface.
  it.each(['--bg-deep-space', '--bg-night-sky', '--bg-twilight'])(
    'has words at 4.5 to 1 or better on %s',
    (surface) => {
      const { declarations } = offRule();
      const plate = over(colour(declarations.background), colour(`var(${surface})`));
      expect(contrast(colour(declarations.color), plate)).toBeGreaterThanOrEqual(4.5);
    }
  );

  it('looks switched off: a faint plate and a gilt edge, no brass and no glow', () => {
    expect(offRule().declarations).toMatchObject({
      background: 'var(--btn-gold-bg)',
      'box-shadow': 'inset 0 0 0 1px var(--btn-gold-border)',
    });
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
