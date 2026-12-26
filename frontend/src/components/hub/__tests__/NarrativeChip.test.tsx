/**
 * deriveHorseChip
 *
 * The words that tell what a horse needs or has done lately.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { deriveHorseChip } from '../NarrativeChip';

describe('deriveHorseChip', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-03-10T12:00:00Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  // Equoria-2uqdg: health reads the owner's five health words (ruling 2026-10-23,
  // Equoria-u0jop). Old contract: healthStatus 'healthy' | 'injured' | 'recovering'
  // and the copy 'Injured — needs vet'; those words are not stored or sent.
  // Owner ruling 2026-10-23 (decisions q28). Old contract: the fixed string
  // 'In Bad health — needs feeding and the vet', an agent's wording, not a ruling.
  it("returns warning chip for a horse in Bad health, in the owner's words", () => {
    const result = deriveHorseChip({ health: 'Bad', name: 'Blaze', feedHealth: 'Good' });
    expect(result).toEqual({
      text: 'Blaze is in bad health and needs to be vetted.',
      variant: 'warning',
    });
  });

  it('adds "and fed" to the Bad health chip when hunger is Fair or Bad', () => {
    for (const hunger of ['Fair', 'Bad']) {
      const result = deriveHorseChip({ health: 'Bad', name: 'Blaze', feedHealth: hunger });
      expect(result!.text).toBe('Blaze is in bad health and needs to be vetted and fed.');
    }
  });

  it('returns cooldown chip when training cooldown is active', () => {
    const result = deriveHorseChip({
      trainingCooldownEndsAt: '2026-03-13T12:00:00Z', // 3 days away
    });
    expect(result).not.toBeNull();
    expect(result!.variant).toBe('cooldown');
    expect(result!.text).toContain('Training:');
    expect(result!.text).toContain('3d');
  });

  it('returns ready chip when eligible for competition', () => {
    const result = deriveHorseChip({ isEligibleForCompetition: true });
    expect(result).toEqual({ text: 'Ready to compete!', variant: 'ready' });
  });

  it('returns active chip for foals in development', () => {
    const result = deriveHorseChip({ hasFoalsInDevelopment: 2 });
    expect(result).toEqual({ text: '2 foals developing', variant: 'active' });
  });

  it('returns singular foal text for 1 foal', () => {
    const result = deriveHorseChip({ hasFoalsInDevelopment: 1 });
    expect(result!.text).toBe('1 foal developing');
  });

  it('returns null when no action state matches', () => {
    const result = deriveHorseChip({});
    expect(result).toBeNull();
  });

  it('returns null when horse is in Excellent health with no cooldowns', () => {
    const result = deriveHorseChip({ health: 'Excellent' });
    expect(result).toBeNull();
  });

  it('prioritizes Bad health over other states', () => {
    const result = deriveHorseChip({
      health: 'Bad',
      name: 'Blaze',
      isEligibleForCompetition: true,
      hasFoalsInDevelopment: 3,
    });
    expect(result!.variant).toBe('warning');
    expect(result!.text).toContain('is in bad health');
  });
});
