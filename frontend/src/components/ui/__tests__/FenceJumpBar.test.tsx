/**
 * Horse Points bar: the jumping horse stays, the fence-jump motion is retired.
 *
 * MOTION.md rule 6 retires fence-jump bounce treatments (owner ruling). The
 * bar keeps its track, fence markers, horse picture and figures; crossing a
 * threshold must not start any jump animation on the horse.
 *
 * Real component, no mocks.
 */

import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import FenceJumpBar from '@/components/ui/FenceJumpBar';

describe('FenceJumpBar without jump motion', () => {
  it('keeps the progress figures and horse picture when a fence is crossed', () => {
    const { rerender, container } = render(<FenceJumpBar value={20} showValue />);
    rerender(<FenceJumpBar value={30} showValue />);

    const bar = screen.getByRole('progressbar');
    expect(bar.getAttribute('aria-valuenow')).toBe('30');
    expect(screen.getByText('30%')).toBeTruthy();
    expect(container.textContent).toContain('🐎');
  });

  it('does not apply a jump animation to the horse after crossing a threshold', () => {
    const { rerender, container } = render(<FenceJumpBar value={20} />);
    rerender(<FenceJumpBar value={30} />);

    const horse = container.querySelector('span.absolute');
    expect(horse).not.toBeNull();
    expect((horse as HTMLElement).style.animation).toBe('');
    expect(container.innerHTML).not.toContain('fence-jump');
  });
});
