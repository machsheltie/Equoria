/**
 * The switch for pages that run from edge to edge (Equoria-7ho8q.6.4). The stable
 * page has it on (Equoria-7ho8q.6.9); the horse page (Equoria-mz0at.5) will.
 *
 * Sample ground, changed by Equoria-7ho8q.6.15. Old: var(--stable-night). New:
 * var(--bg-midnight), because the plain night is gone (Q-DESK-1217 A).
 */
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Route, Routes } from 'react-router';
import { MemoryRouter, MockAuthProvider } from '@/test/utils';
import DashboardLayout, { type DashboardLayoutProps } from '../DashboardLayout';

function renderAt(path: string, props: DashboardLayoutProps = {}) {
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MockAuthProvider>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route element={<DashboardLayout {...props} />}>
              <Route path="*" element={<p>Page</p>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
  const space = screen.getByRole('main').parentElement as HTMLElement;
  return { space, shell: space.closest('.app-shell') as HTMLElement };
}

const nightOnBank = (pathname: string) => (pathname === '/bank' ? 'var(--bg-midnight)' : null);

describe('DashboardLayout page width', () => {
  it('gives a full-width page the whole width on its own ground, with no picture behind it', () => {
    const { space, shell } = renderAt('/bank', { fullWidthGround: nightOnBank });
    expect(space).toHaveClass('full-width-page', { exact: true });
    expect(shell).toHaveClass('full-width-shell');
    expect(shell.style.getPropertyValue('--page-ground')).toBe('var(--bg-midnight)');
    expect(shell.getAttribute('style')).not.toMatch(/url\(/);
  });

  it('keeps the top bar, the bottom menu and the footer on a full-width page', () => {
    renderAt('/bank', { fullWidthGround: nightOnBank });
    expect(screen.getByTestId('user-avatar')).toBeInTheDocument();
    expect(screen.getByTestId('bottom-nav')).toBeInTheDocument();
    expect(screen.getByRole('contentinfo', { name: 'Game footer' })).toBeInTheDocument();
  });

  it('puts no summary side panel beside a full-width page', () => {
    const { space } = renderAt('/', { fullWidthGround: () => 'var(--bg-midnight)' });
    expect(space.children).toHaveLength(1);
  });

  it('leaves the other pages alone', () => {
    const { space, shell } = renderAt('/vet', { fullWidthGround: nightOnBank });
    expect(space).not.toHaveClass('full-width-page');
    expect(shell).not.toHaveClass('full-width-shell');
  });

  // Old contract: the plain night, with no picture (Q-DESK-1108 A). Stacey, 2026-12-28
  // (Equoria-7ho8q.6.14): "i want my old stable artwork back as the background on the
  // page". /stable only passes on to the page, on the same ground.
  it.each(['/', '/stable', '/stable/'])(
    "%s runs from edge to edge over Stacey's stable painting",
    (path) => {
      const { space, shell } = renderAt(path);
      expect(space).toHaveClass('full-width-page', { exact: true });
      expect(space.children).toHaveLength(1);
      expect(shell).toHaveClass('full-width-shell');
      const painting = screen.getByTestId('page-background');
      expect(shell).toContainElement(painting);
      expect(painting).toHaveAttribute('data-bg', '/images/bg-stable.webp');
      // It stays put while a long page goes by, on phones too.
      expect(painting).toHaveStyle({ position: 'fixed' });
      // A ground of the shell's own would cover it.
      expect(shell.style.getPropertyValue('--page-ground')).toBe('');
    }
  );

  // One dark slate wall, not a panel on a picture (Equoria-r7nhc.5; Q-DESK-1035 A).
  it.each(['/hall-of-fame', '/hall-of-fame/'])('%s runs from edge to edge on slate', (path) => {
    const { space, shell } = renderAt(path);
    expect(space).toHaveClass('full-width-page', { exact: true });
    expect(shell).toHaveClass('full-width-shell');
    expect(shell.style.getPropertyValue('--page-ground')).toBe('var(--horse-page-ground)');
    expect(screen.queryByTestId('page-background')).not.toBeInTheDocument();
  });

  it.each([
    ['/bank', '/images/bg-'],
    ['/horses/7', '/images/bg-horse-detail.webp'],
    ['/vet', '/images/equinehospital.webp'],
    ['/farrier', '/assets/art/farrier.webp'],
  ])('%s keeps the picture it had', (path, picture) => {
    const { shell } = renderAt(path);
    expect(shell.style.backgroundImage).toContain(picture);
    expect(shell.style.backgroundImage).not.toContain('bg-stable');
    expect(screen.queryByTestId('page-background')).not.toBeInTheDocument();
  });

  it.each(['/horses/7', '/horses/7/equip', '/bank'])(
    '%s keeps its gutters and painted background today',
    (path) => {
      const { space, shell } = renderAt(path);
      expect(space).not.toHaveClass('full-width-page');
      expect(space).toHaveClass('px-4');
      expect(shell).not.toHaveClass('full-width-shell');
      expect(shell.style.getPropertyValue('--page-ground')).toBe('');
    }
  );
});
