/**
 * The Assign Groom window with grooms as GET /api/v1/grooms/user/:userId sends them
 * (Equoria-oiwo1): a groom with no place left cannot be chosen, and a groom whose places are
 * not known is not shown as free.
 */

import React from 'react';
import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter } from '../../test/utils';
import type { Groom } from '@/lib/api-client';
import AssignGroomModal from '../groom/AssignGroomModal';

/** One row of the route's `grooms`, field for field. */
const sentGroom = (id: number, name: string, currentAssignments: number) => ({
  id,
  name,
  experience: 5,
  starLevel: 'rookie',
  personality: 'gentle',
  sessionRate: 100,
  isActive: true,
  imageUrl: null,
  userId: 'player-1',
  ageYears: 24,
  groomAssignments: Array.from({ length: currentAssignments }, (_, i) => ({
    id: id * 100 + i,
    foal: { id: i + 1, name: `Horse ${i + 1}` },
  })),
  _count: { groomAssignments: currentAssignments + 1, groomInteractions: 0 },
  currentAssignments,
  maxAssignments: 20,
  availableSlots: 20 - currentAssignments,
});

const open = (grooms: unknown[]) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  render(
    <QueryClientProvider client={client}>
      <BrowserRouter>
        <AssignGroomModal
          isOpen
          onClose={() => {}}
          horseId={1}
          horseName="Thunder"
          availableGrooms={grooms as Groom[]}
        />
      </BrowserRouter>
    </QueryClientProvider>
  );
};

describe('AssignGroomModal places', () => {
  it('shows each groom’s numbers and shuts the full groom', () => {
    open([sentGroom(1, 'Full Fran', 20), sentGroom(2, 'Roomy Ray', 1)]);

    const full = screen.getByRole('radio', { name: /Full Fran/ });
    expect(full).toBeDisabled();
    expect(full).toHaveAccessibleName(/\b0 slots available/);
    expect(screen.getByText('(20/20 assigned)')).toBeInTheDocument();

    const roomy = screen.getByRole('radio', { name: /Roomy Ray/ });
    expect(roomy).toBeEnabled();
    expect(roomy).toHaveAccessibleName(/19 slots available/);
    expect(screen.getByText('(1/20 assigned)')).toBeInTheDocument();
  });

  it('shuts a groom with fewer than no places', () => {
    open([{ ...sentGroom(1, 'Over Olive', 20), availableSlots: -1 }]);

    expect(screen.getByRole('radio', { name: /Over Olive/ })).toBeDisabled();
  });

  it('shuts a groom whose places were not sent', () => {
    const { availableSlots: _gone, ...unknown } = sentGroom(2, 'Unknown Una', 1);
    open([unknown]);

    expect(screen.getByRole('radio', { name: /Unknown Una/ })).toBeDisabled();
  });

  it('says Unknown, with no count, when no number was sent', () => {
    const {
      availableSlots: _free,
      currentAssignments: _held,
      maxAssignments: _most,
      ...unknown
    } = sentGroom(2, 'Unknown Una', 1);
    open([unknown]);

    expect(screen.getByRole('radio', { name: /Unknown Una/ })).toHaveAccessibleName(
      /slots unknown$/
    );
    expect(screen.getByText('Unknown')).toBeInTheDocument();
    expect(screen.queryByText(/assigned\)/)).not.toBeInTheDocument();
  });
});
