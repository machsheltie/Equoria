/**
 * Equoria-2ioxx (owner ruling 2026-12-08, Q-DESK-531): the Show Lead Rope is
 * worn in its own lead rope place beside the halter, so the horse page's Tack
 * tab lists it; without the row a worn lead rope would be invisible.
 */
import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import TackTab from '../TackTab';
import type { Horse } from '../HorseDetailPageTypes';

describe('TackTab lead rope row', () => {
  it('shows a worn lead rope beside the halter', () => {
    const horse = {
      tack: { halter: 'show-halter', leadRope: 'show-lead-rope' },
    } as unknown as Horse;
    render(
      <MemoryRouter>
        <TackTab horse={horse} />
      </MemoryRouter>
    );
    expect(
      within(screen.getByTestId('tack-equipped-halter')).getByText('Halter')
    ).toBeInTheDocument();
    expect(
      within(screen.getByTestId('tack-equipped-leadRope')).getByText('Lead Rope')
    ).toBeInTheDocument();
  });
});
