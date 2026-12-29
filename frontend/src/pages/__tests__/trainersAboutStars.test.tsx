/**
 * "About Trainers" says in words what a trainer's stars add (Equoria-p5mcw.3,
 * owner ruling Q-DESK-974 A). No odds, counts or talk of luck.
 */

import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import TrainersPage from '../TrainersPage';
import { MockAuthProvider } from '@/test/utils';

const gainLine =
  'Every session adds at least +5. Now and then, a trainer with two or more stars draws out one point more';
const needLine = 'A horse needs an assigned trainer before it can train';

function aboutLines(): string[] {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={qc}>
      <MockAuthProvider>
        <MemoryRouter>
          <TrainersPage />
        </MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
  const panel = screen.getByRole('heading', { name: 'About Trainers' }).closest('aside');
  return Array.from(panel?.querySelectorAll('li') ?? [], (li) => li.textContent ?? '');
}

describe("About Trainers: what a trainer's stars add", () => {
  it('shows the gain line once, right after the line that a trainer is needed', () => {
    const lines = aboutLines();

    expect(lines.filter((line) => line === needLine)).toHaveLength(1);
    expect(lines.filter((line) => line === gainLine)).toHaveLength(1);
    expect(lines[lines.indexOf(needLine) + 1]).toBe(gainLine);
  });
});
