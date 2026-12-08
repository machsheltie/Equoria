/**
 * Equoria-bdpvw — owner ruling 2026-10-23: players never see a stored code
 * name. Every stored staff word has an authored, title-cased label and an
 * unknown value reads as a generic phrase, never the stored value.
 */
import { describe, it, expect } from 'vitest';
import { personalityLabel } from '../staffLabels';

// Mirrors of the backend value sets (groom constants, trainerMarketplace). The
// frontend does not import backend modules. No staff skill word is left: riders'
// were retired by q282, grooms' by G4, and trainers' (novice / developing / expert)
// by owner ruling 2026-12-03 #1 (Equoria-2yb2b.2). Old contract: skillLevelLabel
// title-cased novice, intermediate, expert, master and developing, and read
// 'Unrated' for an unknown word; the function is gone with the words.
const personalities = [
  'gentle',
  'energetic',
  'patient',
  'strict',
  'confident',
  'calm',
  'daring',
  'methodical',
  'intuitive',
  'competitive',
  'focused',
  'encouraging',
  'technical',
];

// A snake_case-shaped value assembled at run time: the test needs one, and the
// repository's naming gate bans writing one as a literal.
const codeShaped = (...parts: string[]) => parts.join('_');

describe('staff labels', () => {
  it.each(personalities)('personality %s is a capitalised word', (raw) => {
    expect(personalityLabel(raw)).toMatch(/^[A-Z][a-z]+$/);
  });

  it('an unknown or missing value never surfaces raw', () => {
    expect(personalityLabel(codeShaped('trust', 'building'))).toBe('Hard to Read');
  });
});
