/**
 * Story 7-2: Groom Personality Display
 * Acceptance Criteria Tests
 *
 * FR-G2: Players understand their groom's personality and its effects
 * so they can tell their grooms apart.
 *
 * AC1: Personality type and trait influences visible
 * AC2: Personality affects specific horse traits
 * AC3: No horse or temperament fit shown (Q-DESK-546 A, Q-DESK-559 A, 2026-12-09,
 *      Equoria-ppll8). Old contract: AC3 'Compatibility with horse personalities
 *      shown' (a compatibility-ratings list per personality, and descriptions such as
 *      'Excels with sensitive or nervous horses'). New ruling: a groom's fit shows only
 *      once the groom's stars reveal it, so the personality panel and tooltip say
 *      nothing about which horses or temperaments a personality suits.
 * AC4: Effectiveness ratings displayed
 * AC5: Personality develops over career
 */

import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import GroomPersonalityBadge from '../groom/GroomPersonalityBadge';
import GroomPersonalityDisplay from '../groom/GroomPersonalityDisplay';
import {
  getPersonalityInfo,
  magnitudeColorClass,
  personalityData,
} from '../../types/groomPersonality';

// ──────────────────────────────────────────────────────────────────────────────
// Helper function tests (inline — must test now per testing strategy)
// ──────────────────────────────────────────────────────────────────────────────

describe('groomPersonality helpers', () => {
  describe('getPersonalityInfo', () => {
    it('returns gentle personality info', () => {
      const info = getPersonalityInfo('gentle');
      expect(info.label).toBe('Gentle');
      expect(info.icon).toBe('🌿');
      expect(info.traitInfluences.length).toBeGreaterThan(0);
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

  describe('magnitudeColorClass', () => {
    it('returns green bold for high magnitude', () => {
      const cls = magnitudeColorClass('high');
      expect(cls).toContain('green');
      expect(cls).toContain('bold');
    });

    it('returns amber for medium magnitude', () => {
      expect(magnitudeColorClass('medium')).toContain('amber');
    });

    it('returns slate for low magnitude', () => {
      expect(magnitudeColorClass('low')).toContain('slate');
    });
  });

  describe('personalityData completeness', () => {
    it('all four personalities have traitInfluences', () => {
      for (const personality of Object.keys(personalityData)) {
        const info = personalityData[personality as keyof typeof personalityData];
        expect(info.traitInfluences.length).toBeGreaterThan(0);
      }
    });

    it('no personality carries a horse-fit field (Q-DESK-559 A)', () => {
      for (const personality of Object.keys(personalityData)) {
        const info = personalityData[personality as keyof typeof personalityData];
        expect(info).not.toHaveProperty('compatibilityRatings');
      }
    });

    it('all personalities have a development note', () => {
      for (const personality of Object.keys(personalityData)) {
        const info = personalityData[personality as keyof typeof personalityData];
        expect(info.developmentNote.length).toBeGreaterThan(10);
      }
    });
  });
});

// ──────────────────────────────────────────────────────────────────────────────
// AC1: Personality type and trait influences visible
// ──────────────────────────────────────────────────────────────────────────────

describe('AC1: Personality type and trait influences visible', () => {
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

  it('GroomPersonalityDisplay shows trait influences section', () => {
    render(<GroomPersonalityDisplay personality="gentle" />);
    expect(screen.getByTestId('trait-influences')).toBeInTheDocument();
  });

  it('displays multiple trait influences for gentle personality', () => {
    render(<GroomPersonalityDisplay personality="gentle" />);
    // Gentle has: Bonding, Obedience
    expect(screen.getByText('Bonding')).toBeInTheDocument();
    expect(screen.getByText('Obedience')).toBeInTheDocument();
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
// AC2: Personality affects specific horse traits
// ──────────────────────────────────────────────────────────────────────────────

describe('AC2: Personality affects specific horse traits', () => {
  it('energetic personality boosts Agility (high)', () => {
    render(<GroomPersonalityDisplay personality="energetic" />);
    const agilityCell = screen.getByTestId('trait-agility');
    expect(agilityCell.textContent).toMatch(/high/i);
  });

  it('patient personality boosts Intelligence (high)', () => {
    render(<GroomPersonalityDisplay personality="patient" />);
    const intelligenceCell = screen.getByTestId('trait-intelligence');
    expect(intelligenceCell.textContent).toMatch(/high/i);
  });

  it('strict personality boosts Discipline (high)', () => {
    render(<GroomPersonalityDisplay personality="strict" />);
    const disciplineCell = screen.getByTestId('trait-discipline');
    expect(disciplineCell.textContent).toMatch(/high/i);
  });

  it('gentle personality boosts Bonding (high)', () => {
    render(<GroomPersonalityDisplay personality="gentle" />);
    const bondingCell = screen.getByTestId('trait-bonding');
    expect(bondingCell.textContent).toMatch(/high/i);
  });

  it('different personalities show different trait sets', () => {
    const { unmount } = render(<GroomPersonalityDisplay personality="gentle" />);
    expect(screen.queryByText('Agility')).not.toBeInTheDocument();
    unmount();

    render(<GroomPersonalityDisplay personality="energetic" />);
    expect(screen.getByText('Agility')).toBeInTheDocument();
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
// AC4: Effectiveness ratings displayed
// ──────────────────────────────────────────────────────────────────────────────

describe('AC4: Effectiveness ratings displayed', () => {
  it('shows effectiveness rating badge', () => {
    render(<GroomPersonalityDisplay personality="gentle" />);
    expect(screen.getByTestId('effectiveness-rating')).toBeInTheDocument();
  });

  it('gentle personality shows high effectiveness', () => {
    render(<GroomPersonalityDisplay personality="gentle" />);
    expect(screen.getByTestId('effectiveness-rating').textContent).toMatch(/high/i);
  });

  it('energetic personality shows high effectiveness', () => {
    render(<GroomPersonalityDisplay personality="energetic" />);
    expect(screen.getByTestId('effectiveness-rating').textContent).toMatch(/high/i);
  });

  it('patient personality shows high effectiveness', () => {
    render(<GroomPersonalityDisplay personality="patient" />);
    expect(screen.getByTestId('effectiveness-rating').textContent).toMatch(/high/i);
  });

  it('strict personality shows high effectiveness', () => {
    render(<GroomPersonalityDisplay personality="strict" />);
    expect(screen.getByTestId('effectiveness-rating').textContent).toMatch(/high/i);
  });
});

// ──────────────────────────────────────────────────────────────────────────────
// AC5: Personality develops over career
// ──────────────────────────────────────────────────────────────────────────────

describe('AC5: Personality develops over career', () => {
  it('shows career development note section', () => {
    render(<GroomPersonalityDisplay personality="gentle" />);
    expect(screen.getByTestId('development-note')).toBeInTheDocument();
  });

  it('development note contains career-relevant text', () => {
    render(<GroomPersonalityDisplay personality="gentle" />);
    const note = screen.getByTestId('development-note');
    expect(note.textContent).toMatch(/career|over|time|years/i);
  });

  it('shows experience level label for experienced groom', () => {
    render(<GroomPersonalityDisplay personality="energetic" experience={7} />);
    const note = screen.getByTestId('development-note');
    expect(note.textContent).toMatch(/experienced|7/i);
  });

  it('shows Veteran label for 10+ years experience', () => {
    render(<GroomPersonalityDisplay personality="strict" experience={12} />);
    const note = screen.getByTestId('development-note');
    expect(note.textContent).toMatch(/veteran|12/i);
  });

  it('shows Early Career for 0 or 1 year experience', () => {
    render(<GroomPersonalityDisplay personality="patient" experience={1} />);
    const note = screen.getByTestId('development-note');
    expect(note.textContent).toMatch(/early career|1/i);
  });

  it('development note is personality-specific', () => {
    const { unmount } = render(<GroomPersonalityDisplay personality="gentle" />);
    const gentleNote = screen.getByTestId('development-note').textContent;
    unmount();

    render(<GroomPersonalityDisplay personality="strict" />);
    const strictNote = screen.getByTestId('development-note').textContent;

    expect(gentleNote).not.toBe(strictNote);
  });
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
