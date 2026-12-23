/**
 * Story 7-2: Groom Personality Display
 * Acceptance Criteria Tests
 *
 * AC1: Personality name and its one-line description shown
 * AC2: Nothing else is claimed (owner ruling Q-DESK-1101 A, 2026-12-23,
 *      Equoria-rffq9). Old contract: the panel also listed trait influences
 *      (Speed, Agility, Performance and others), an 'Overall Effectiveness' rating
 *      and a 'Career Development' note. Nothing in the game applies any of them.
 * AC3: No horse or temperament fit shown (Q-DESK-546 A, Q-DESK-559 A, 2026-12-09,
 *      Equoria-ppll8). Old contract: AC3 'Compatibility with horse personalities
 *      shown' (a compatibility-ratings list per personality, and descriptions such as
 *      'Excels with sensitive or nervous horses'). New ruling: a groom's fit shows only
 *      once the groom's stars reveal it, so the personality panel and tooltip say
 *      nothing about which horses or temperaments a personality suits.
 */

import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import GroomPersonalityBadge from '../groom/GroomPersonalityBadge';
import GroomPersonalityDisplay from '../groom/GroomPersonalityDisplay';
import { getPersonalityInfo, personalityData } from '../../types/groomPersonality';

// ──────────────────────────────────────────────────────────────────────────────
// Helper function tests (inline — must test now per testing strategy)
// ──────────────────────────────────────────────────────────────────────────────

describe('groomPersonality helpers', () => {
  describe('getPersonalityInfo', () => {
    it('returns gentle personality info', () => {
      const info = getPersonalityInfo('gentle');
      expect(info.label).toBe('Gentle');
      expect(info.icon).toBe('🌿');
    });

    it('returns energetic personality info', () => {
      const info = getPersonalityInfo('energetic');
      expect(info.label).toBe('Energetic');
      expect(info.icon).toBe('⚡');
    });

    it('returns patient personality info', () => {
      const info = getPersonalityInfo('patient');
      expect(info.label).toBe('Patient');
    });

    it('returns strict personality info', () => {
      const info = getPersonalityInfo('strict');
      expect(info.label).toBe('Strict');
    });

    it('falls back to patient for unknown personality', () => {
      const info = getPersonalityInfo('unknownPersonality');
      expect(info.label).toBe('Patient');
    });

    it('handles case-insensitive lookup', () => {
      expect(getPersonalityInfo('GENTLE').label).toBe('Gentle');
      expect(getPersonalityInfo('Energetic').label).toBe('Energetic');
    });
  });

  describe('personalityData completeness', () => {
    it('holds only what the game shows or styles (Q-DESK-1101 A)', () => {
      for (const info of Object.values(personalityData)) {
        expect(Object.keys(info).sort()).toEqual([
          'badgeClass',
          'colorClass',
          'description',
          'icon',
          'label',
        ]);
      }
    });

    it('no personality carries a horse-fit field (Q-DESK-559 A)', () => {
      for (const personality of Object.keys(personalityData)) {
        const info = personalityData[personality as keyof typeof personalityData];
        expect(info).not.toHaveProperty('compatibilityRatings');
      }
    });
  });
});

// ──────────────────────────────────────────────────────────────────────────────
// AC1: Personality name and description visible
// ──────────────────────────────────────────────────────────────────────────────

describe('AC1: Personality name and description visible', () => {
  it('GroomPersonalityBadge shows personality label', () => {
    render(<GroomPersonalityBadge personality="gentle" />);
    expect(screen.getByText('Gentle')).toBeInTheDocument();
  });

  it('GroomPersonalityBadge shows personality icon', () => {
    render(<GroomPersonalityBadge personality="gentle" />);
    expect(screen.getByRole('img', { hidden: true })).toBeInTheDocument();
  });

  it('GroomPersonalityBadge has accessible aria-label', () => {
    render(<GroomPersonalityBadge personality="energetic" />);
    expect(screen.getByLabelText('Personality: Energetic')).toBeInTheDocument();
  });

  it('GroomPersonalityDisplay shows personality label heading', () => {
    render(<GroomPersonalityDisplay personality="patient" />);
    expect(screen.getByTestId('personality-label')).toHaveTextContent('Patient Personality');
  });

  it('GroomPersonalityDisplay shows personality description', () => {
    render(<GroomPersonalityDisplay personality="gentle" />);
    const desc = screen.getByTestId('personality-description');
    expect(desc.textContent).toMatch(/calm|trust/i);
  });

  it('all four personality badges render without error', () => {
    const personalities = ['gentle', 'energetic', 'patient', 'strict'];
    personalities.forEach((p) => {
      const { unmount } = render(<GroomPersonalityBadge personality={p} />);
      expect(
        screen.getByLabelText(`Personality: ${getPersonalityInfo(p).label}`)
      ).toBeInTheDocument();
      unmount();
    });
  });
});

// ──────────────────────────────────────────────────────────────────────────────
// AC2: Nothing else is claimed (Q-DESK-1101 A)
// ──────────────────────────────────────────────────────────────────────────────

describe('AC2: the panel shows only the name and the description', () => {
  it.each(['gentle', 'energetic', 'patient', 'strict'])('%s panel', (personality) => {
    render(<GroomPersonalityDisplay personality={personality} />);
    const { label, icon, description } = getPersonalityInfo(personality);
    expect(screen.getByTestId('personality-display').textContent).toBe(
      `${icon}${label} Personality${description}`
    );
  });
});

// ──────────────────────────────────────────────────────────────────────────────
// AC3: No horse or temperament fit shown (Q-DESK-546 A, Q-DESK-559 A)
// ──────────────────────────────────────────────────────────────────────────────

const fitWording =
  /compatib|suits?\b|suited|excels with|works well with|best for|best with|maximizes performance for|nervous|sensitive|shy|foals?\b|competition horses|any horse|any temperament|athletic|universal/i;

describe('AC3: No horse or temperament fit shown', () => {
  const personalities = ['gentle', 'energetic', 'patient', 'strict'] as const;

  it.each(personalities)('%s panel has no compatibility section', (personality) => {
    render(<GroomPersonalityDisplay personality={personality} />);
    expect(screen.queryByTestId('compatibility-ratings')).not.toBeInTheDocument();
    expect(screen.queryByText(/horse compatibility/i)).not.toBeInTheDocument();
  });

  it.each(personalities)('%s panel text names no horse type or temperament fit', (personality) => {
    render(<GroomPersonalityDisplay personality={personality} />);
    const panel = screen.getByTestId('personality-display');
    expect(panel.textContent).not.toMatch(fitWording);
  });

  it.each(personalities)(
    '%s badge tooltip names no horse type or temperament fit',
    (personality) => {
      render(<GroomPersonalityBadge personality={personality} showTooltip />);
      const title = screen.getByTestId('personality-badge').getAttribute('title') ?? '';
      expect(title).not.toMatch(fitWording);
    }
  );

  it.each(personalities)(
    '%s description is kept as a neutral description of the groom',
    (personality) => {
      expect(personalityData[personality].description.length).toBeGreaterThan(10);
      expect(personalityData[personality].description).not.toMatch(fitWording);
    }
  );
});

// ──────────────────────────────────────────────────────────────────────────────
// Integration: Badge rendering in list context
// ──────────────────────────────────────────────────────────────────────────────

describe('Integration: Personality badge in groom list', () => {
  it('renders badge for all personality types without throwing', () => {
    const { container } = render(
      <div>
        <GroomPersonalityBadge personality="gentle" />
        <GroomPersonalityBadge personality="energetic" />
        <GroomPersonalityBadge personality="patient" />
        <GroomPersonalityBadge personality="strict" />
      </div>
    );
    expect(container.querySelectorAll('[data-testid="personality-badge"]')).toHaveLength(4);
  });

  it('badge tooltip shows description', () => {
    render(<GroomPersonalityBadge personality="energetic" showTooltip />);
    const badge = screen.getByTestId('personality-badge');
    expect(badge.getAttribute('title')).toMatch(/active|engaged|athletic|training/i);
  });

  it('medium size badge renders correctly', () => {
    render(<GroomPersonalityBadge personality="patient" size="md" />);
    expect(screen.getByText('Patient')).toBeInTheDocument();
  });
});
