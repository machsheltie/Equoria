/**
 * Many barns on a phone (Equoria-7ho8q.6.12): only the first stands in the row, with
 * the open one and the Active one, so that the first horses stay in sight. What each
 * button does is in StableBarns.test.tsx.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { HorseListItemDto } from '@/lib/api-client';
import type { CustomBarnRoster } from '@/lib/api/customBarns';
import { ToolsPage } from './stableToolsHarness';

const horses = [
  { id: 1, name: 'Storm Runner', sex: 'Mare', ageYears: 6, displayedHealth: 'Good' },
] as unknown as HorseListItemDto[];

function show(count: number, link = '') {
  window.history.replaceState(null, '', `/stable${link}`);
  const barns = Array.from({ length: count }, (_, index) => ({
    id: 100 + index,
    name: `Barn ${index + 1}`,
    isActive: index === 12,
    horses: [],
  }));
  const roster = { slots: count, horses: [], barns } as unknown as CustomBarnRoster;
  render(<ToolsPage horses={horses} assignments={[]} barns={roster} />);
}
const shownBarns = () =>
  screen.getAllByRole('button', { name: /^Barn \d+, / }).map((each) => each.dataset.barn);

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (query: string) =>
      ({
        matches: query.includes('max-width'),
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
      }) as unknown as MediaQueryList
  );
});
afterEach(() => {
  vi.restoreAllMocks();
  window.history.replaceState(null, '', '/');
});

describe('many barns on a phone', () => {
  it('shows the first, the open one and the Active one, and all when asked', async () => {
    const user = userEvent.setup();
    show(14, '?barn=111');
    expect(shownBarns()).toEqual(['100', '111', '112']);
    await user.click(screen.getByRole('button', { name: 'All 14 Barns' }));
    expect(shownBarns()).toHaveLength(14);
    await user.click(screen.getByRole('button', { name: 'Fewer Barns' }));
    expect(shownBarns()).toEqual(['100', '111', '112']);
  });

  it('hides none of two', () => {
    show(2);
    expect(shownBarns()).toEqual(['100', '101']);
    expect(screen.queryByRole('button', { name: /^All / })).not.toBeInTheDocument();
  });
});
