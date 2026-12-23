/**
 * The horse page's Disciplines section (Equoria-mz0at.7; Q-DESK-922): each
 * trained discipline is a ledger row with its authored name and its score as a
 * plain number. Discipline scores have no cap, so there is no bar and no
 * "out of 100".
 */

import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import DisciplinesTab from '../DisciplinesTab';
import type { Horse } from '../HorseDetailPageTypes';

const horseWith = (disciplineScores: Record<string, number>) =>
  ({ disciplineScores }) as unknown as Horse;

describe('Disciplines section ledger (Equoria-mz0at.7)', () => {
  it('lists each trained discipline with its score as a plain number', () => {
    render(<DisciplinesTab horse={horseWith({ Dressage: 135, 'Show Jumping': 40 })} />);

    // Equoria-wco76: these are training scores. Old contract: "Discipline Scores",
    // the title Progression gives the full score.
    expect(screen.getByRole('heading', { name: 'Training Scores' })).toBeInTheDocument();
    const terms = screen.getAllByRole('term').map((term) => term.textContent);
    expect(terms).toEqual(['Dressage', 'Show Jumping']);
    const values = screen.getAllByRole('definition').map((value) => value.textContent);
    expect(values).toEqual(['135', '40']);
  });

  it('draws no bar and no maximum, however high the score', () => {
    const { container } = render(<DisciplinesTab horse={horseWith({ Dressage: 135 })} />);

    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    expect(container.querySelector('[style]')).toBeNull();
    expect(container).not.toHaveTextContent('100');
  });

  it('reads a stored code name as the discipline the player knows', () => {
    render(<DisciplinesTab horse={horseWith({ westernPleasure: 12 })} />);

    const term = screen.getByRole('term');
    expect(term).toHaveTextContent('Western Pleasure');
    expect(within(term).queryByText('westernPleasure')).not.toBeInTheDocument();
  });

  it('says so when the horse has not trained', () => {
    render(<DisciplinesTab horse={horseWith({})} />);

    expect(
      screen.getByText('This horse has not trained in any disciplines yet.')
    ).toBeInTheDocument();
    expect(screen.queryByRole('term')).not.toBeInTheDocument();
  });
});
