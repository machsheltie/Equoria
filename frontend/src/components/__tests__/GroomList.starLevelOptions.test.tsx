/** G4: the groom marketplace filters by the five canonical star levels. */
import type { ReactNode } from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, test, expect } from 'vitest';
import { BrowserRouter } from '../../test/utils';
import { AuthProvider } from '../../contexts/AuthContext';
import GroomList from '../GroomList';

const TestWrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <AuthProvider>
      <BrowserRouter>{children}</BrowserRouter>
    </AuthProvider>
  </QueryClientProvider>
);

const levels = ['rookie', 'novice', 'intermediate', 'advanced', 'expert'];

const groomFor = (starLevel: string, index: number) => ({
  marketplaceId: `groom-${index}`,
  firstName: `Groom${index}`,
  lastName: 'Fixture',
  starLevel,
  personality: 'gentle',
  experience: 5,
  sessionRate: 100,
  bio: 'Fixture groom',
  availability: true,
});

const marketplaceData = {
  grooms: levels.map(groomFor),
  lastRefresh: new Date().toISOString(),
  nextFreeRefresh: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
};

describe('GroomList star filter', () => {
  test('offers exactly the five star levels', () => {
    render(
      <TestWrapper>
        <GroomList userId={1} marketplaceData={marketplaceData as never} />
      </TestWrapper>
    );
    const select = screen.getByTestId('star-level-filter') as HTMLSelectElement;
    const offered = [...select.options].map((o) => o.value).filter((v) => v !== 'all');
    expect(offered).toEqual(levels);
    expect(screen.queryByLabelText(/specialty/i)).not.toBeInTheDocument();
  });

  test.each(levels.map((s, i) => [s, i] as const))(
    'choosing %s shows only that level',
    async (starLevel, index) => {
      render(
        <TestWrapper>
          <GroomList userId={1} marketplaceData={marketplaceData as never} />
        </TestWrapper>
      );
      fireEvent.change(screen.getByTestId('star-level-filter'), { target: { value: starLevel } });
      await waitFor(() => {
        expect(screen.getByText(`Groom${index} Fixture`)).toBeInTheDocument();
        expect(screen.getAllByText(/Groom\d+ Fixture/)).toHaveLength(1);
      });
    }
  );
});
