/** G4: the groom roster filters by the five canonical star levels. */
import type { ReactNode } from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, test, expect } from 'vitest';
import { BrowserRouter } from '../../test/utils';
import MyGroomsDashboard from '../groom/MyGroomsDashboard';

const Wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <BrowserRouter>{children}</BrowserRouter>
  </QueryClientProvider>
);

const levels = ['rookie', 'novice', 'intermediate', 'advanced', 'expert'];

const groomFor = (starLevel: string, index: number) => ({
  id: index + 1,
  name: `Groom${index} Fixture`,
  starLevel,
  personality: 'gentle',
  experience: 5,
  ageYears: 30,
  sessionRate: 100,
  bio: 'Fixture groom',
  isActive: true,
  availableSlots: 1,
  currentAssignments: 0,
  maxAssignments: 4,
  userId: 1,
});

const grooms = levels.map(groomFor);
const salary = {
  totalWeeklyCost: 0,
  groomCount: grooms.length,
  maxHorsesPerGroom: 10,
  breakdown: [],
};

const renderDashboard = () =>
  render(
    <MyGroomsDashboard
      userId={1}
      groomsData={grooms as never}
      assignmentsData={[]}
      salaryCostsData={salary as never}
    />,
    { wrapper: Wrapper }
  );

describe('MyGroomsDashboard star filter', () => {
  test('offers exactly the five star levels', () => {
    renderDashboard();
    const select = screen.getByLabelText(/filter by level/i) as HTMLSelectElement;
    const offered = [...select.options].map((o) => o.value).filter((v) => v !== 'all');
    expect(offered).toEqual(levels);
    expect(screen.queryByLabelText(/specialty/i)).not.toBeInTheDocument();
  });

  test.each(levels.map((s, i) => [s, i] as const))(
    'choosing %s shows only that level',
    (starLevel, index) => {
      renderDashboard();
      fireEvent.change(screen.getByLabelText(/filter by level/i), {
        target: { value: starLevel },
      });
      expect(screen.getByText(`Groom${index} Fixture`)).toBeInTheDocument();
      expect(screen.getAllByText(/Groom\d+ Fixture/)).toHaveLength(1);
    }
  );
});
