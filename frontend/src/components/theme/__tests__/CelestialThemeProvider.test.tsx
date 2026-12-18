/**
 * CelestialThemeProvider Component Tests
 *
 * Celestial Night is the one look. The provider always applies the `celestial`
 * body class; no URL param or stored preference changes it (Equoria-0rns5).
 */

import React from 'react';
import { render } from '@testing-library/react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { MemoryRouter } from '@/test/utils';
import { CelestialThemeProvider } from '../CelestialThemeProvider';

describe('CelestialThemeProvider', () => {
  beforeEach(() => {
    localStorage.clear();
    document.body.classList.remove('celestial');
    vi.clearAllMocks();
  });

  afterEach(() => {
    localStorage.clear();
    document.body.classList.remove('celestial');
    vi.restoreAllMocks();
  });

  it('adds celestial class by default when no localStorage or param', () => {
    render(
      <MemoryRouter initialEntries={['/']}>
        <CelestialThemeProvider />
      </MemoryRouter>
    );
    expect(document.body.classList.contains('celestial')).toBe(true);
  });

  // Equoria-0rns5 (owner: Celestial Night is the one binding look). The old
  // ?theme=default switch removed body.celestial; it must no longer change the look.
  it('?theme=default no longer changes the look: celestial class stays on', () => {
    render(
      <MemoryRouter initialEntries={['/?theme=default']}>
        <CelestialThemeProvider />
      </MemoryRouter>
    );
    expect(document.body.classList.contains('celestial')).toBe(true);
    expect(localStorage.getItem('equoria-theme')).toBeNull();
  });

  it('keeps celestial class when a stored "default" preference is present', () => {
    localStorage.setItem('equoria-theme', 'default');
    render(
      <MemoryRouter initialEntries={['/']}>
        <CelestialThemeProvider />
      </MemoryRouter>
    );
    expect(document.body.classList.contains('celestial')).toBe(true);
  });

  it('renders nothing (returns null)', () => {
    const { container } = render(
      <MemoryRouter initialEntries={['/']}>
        <CelestialThemeProvider />
      </MemoryRouter>
    );
    expect(container.innerHTML).toBe('');
  });

  // Old contract: a first visit with no stored theme popped a one-time "Equoria has
  // a new look" toast and recorded it under 'equoria-theme-welcome-shown'. New
  // ruling q173: no pop-ups; the new look is its own announcement.
  it('a first visit applies the new look with no announcement', () => {
    const { container } = render(
      <MemoryRouter initialEntries={['/']}>
        <CelestialThemeProvider />
      </MemoryRouter>
    );
    expect(document.body.classList.contains('celestial')).toBe(true);
    expect(container.innerHTML).toBe('');
    expect(localStorage.getItem('equoria-theme-welcome-shown')).toBeNull();
  });
});
