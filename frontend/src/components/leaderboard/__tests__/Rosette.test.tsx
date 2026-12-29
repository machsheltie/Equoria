import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import Rosette from '../Rosette';

describe('Rosette', () => {
  it('gives every rosette its own gradients, and paints with those only', () => {
    const { container } = render(
      <>
        <Rosette metal="gold" text="1st" />
        <Rosette metal="navy" star />
      </>
    );
    const ids = [...container.querySelectorAll('[id]')].map((el) => el.id);
    expect(ids.length).toBeGreaterThan(0);
    expect(new Set(ids).size).toBe(ids.length);
    for (const svg of container.querySelectorAll('svg')) {
      const own = [...svg.querySelectorAll('[id]')].map((el) => el.id);
      // Read by hand: jsdom's selectors cannot match a value with a "(" in it.
      const used = [...svg.querySelectorAll('[fill]')]
        .map((el) => el.getAttribute('fill') ?? '')
        .filter((fill) => fill.startsWith('url('))
        .map((fill) => fill.replace(/^url\(#(.*)\)$/, '$1'));
      expect(new Set(used)).toEqual(new Set(own));
    }
  });

  it('is ornament: the words beside it say the same', () => {
    const { container } = render(<Rosette metal="silver" text="2nd" />);
    expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    expect(container.querySelector('text')).toHaveTextContent('2nd');
  });
});
