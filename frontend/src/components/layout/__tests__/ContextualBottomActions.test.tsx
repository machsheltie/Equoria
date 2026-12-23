/**
 * ContextualBottomActions — DashboardLayout contextual bottom-action slot
 * (Equoria-o5hub.5, handoff §6.9 / D-24).
 *
 * Contract under test:
 *  1. A page registering actions via <ContextualBottomActions> gets them
 *     rendered inside the layout's fixed slot (NOT in the page flow).
 *  2. The slot stacks ABOVE BottomNav on all viewports (bottom offset = nav
 *     height + safe area), at the --z-nav tier — never --z-modal (dialogs must
 *     layer above).
 *  3. The content wrapper switches to the combined nav+actions reservation
 *     while actions are registered and reverts when they unregister.
 *  4. Sentinel-negative: with no registration, no slot exists and the
 *     default padding applies.
 *  5. FALLBACK: without a provider (direct page renders in vitest), the
 *     children render in place so action-bar testids never disappear.
 */

import React, { useState } from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, within, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Routes, Route } from 'react-router';
import { MemoryRouter, MockAuthProvider } from '../../../test/utils';
import DashboardLayout from '../DashboardLayout';
import { ContextualBottomActions } from '../ContextualBottomActions';

/** Page that can mount/unmount its contextual actions on demand. */
function TogglePage({ initiallyRegistered = true }: { initiallyRegistered?: boolean }) {
  const [registered, setRegistered] = useState(initiallyRegistered);
  return (
    <div>
      <p>page body content</p>
      <button type="button" data-testid="toggle-actions" onClick={() => setRegistered((r) => !r)}>
        toggle
      </button>
      {registered && (
        <ContextualBottomActions>
          <button type="button" data-testid="ctx-action-primary">
            Primary action
          </button>
        </ContextualBottomActions>
      )}
    </div>
  );
}

function renderLayout(initiallyRegistered: boolean) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MockAuthProvider>
        <MemoryRouter initialEntries={['/test-page']}>
          <Routes>
            <Route element={<DashboardLayout />}>
              <Route
                path="/test-page"
                element={<TogglePage initiallyRegistered={initiallyRegistered} />}
              />
            </Route>
          </Routes>
        </MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
}

/** The content wrapper is the direct parent of <main id="main-content">. */
function getContentWrapper(): HTMLElement {
  const main = document.getElementById('main-content');
  expect(main).not.toBeNull();
  return main!.parentElement as HTMLElement;
}

const defaultPadding = 'pb-[calc(var(--bottom-nav-height)+var(--safe-area-bottom)+1rem)]';
const reservedPadding = 'pb-[var(--content-bottom-reserve)]';
const reservedPaddingDesktop = 'md:pb-[var(--content-bottom-reserve-desktop)]';

describe('DashboardLayout contextual bottom-action slot (Equoria-o5hub.5)', () => {
  it('renders registered actions inside the layout slot, not in the page flow', () => {
    renderLayout(true);

    const slot = screen.getByTestId('contextual-bottom-actions');
    expect(within(slot).getByTestId('ctx-action-primary')).toBeInTheDocument();

    // The action is portaled OUT of the page body — its DOM ancestor chain
    // must not include the main content element.
    const action = screen.getByTestId('ctx-action-primary');
    expect(document.getElementById('main-content')!.contains(action)).toBe(false);
  });

  it('slot stacks above the persistent BottomNav on all viewports at the nav z-tier', () => {
    renderLayout(true);

    const slot = screen.getByTestId('contextual-bottom-actions');
    expect(slot.className).toContain('fixed');
    // Persistent 5-realm bottom ribbon (Equoria-rouwz): bottom offset clears the
    // bottom nav + iOS safe area on both mobile and desktop.
    expect(slot.className).toContain(
      'bottom-[calc(var(--bottom-nav-height)+var(--safe-area-bottom))]'
    );
    // z tier: nav, NEVER modal — dialogs must layer above the action bar.
    expect(slot.className).toContain('z-[var(--z-nav)]');
    expect(slot.className).not.toContain('z-[var(--z-modal)]');
  });

  it('content wrapper reserves nav+actions space while registered', () => {
    renderLayout(true);

    const wrapper = getContentWrapper();
    expect(wrapper.className).toContain(reservedPadding);
    expect(wrapper.className).toContain(reservedPaddingDesktop);
    expect(wrapper.className).not.toContain(defaultPadding);
  });

  it('unregistering removes the slot and reverts the content padding', () => {
    renderLayout(true);

    // Sanity: registered state first (sentinel-positive baseline).
    expect(screen.getByTestId('contextual-bottom-actions')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('toggle-actions'));

    expect(screen.queryByTestId('contextual-bottom-actions')).not.toBeInTheDocument();
    expect(screen.queryByTestId('ctx-action-primary')).not.toBeInTheDocument();

    const wrapper = getContentWrapper();
    expect(wrapper.className).toContain(defaultPadding);
    expect(wrapper.className).not.toContain(reservedPadding);
  });

  it('re-registering after unregistering brings the slot back (round trip)', () => {
    renderLayout(false);

    expect(screen.queryByTestId('contextual-bottom-actions')).not.toBeInTheDocument();
    expect(getContentWrapper().className).toContain(defaultPadding);

    fireEvent.click(screen.getByTestId('toggle-actions'));

    const slot = screen.getByTestId('contextual-bottom-actions');
    expect(within(slot).getByTestId('ctx-action-primary')).toBeInTheDocument();
    expect(getContentWrapper().className).toContain(reservedPadding);
  });

  it('sentinel-negative: with nothing registered there is no slot and the default padding applies', () => {
    renderLayout(false);

    expect(screen.queryByTestId('contextual-bottom-actions')).not.toBeInTheDocument();
    const wrapper = getContentWrapper();
    expect(wrapper.className).toContain(defaultPadding);
  });

  it('BottomNav respects the iOS safe-area inset (height grows, inset consumed as padding)', () => {
    renderLayout(false);

    const nav = screen.getByTestId('bottom-nav');
    expect(nav.className).toContain('h-[calc(var(--bottom-nav-height)+var(--safe-area-bottom))]');
    expect(nav.className).toContain('pb-[var(--safe-area-bottom)]');
  });
});

/**
 * The page keeps the bars' room when it scrolls a control into view
 * (Equoria-15h6t). navigation.css does that from these two; the browser proof is
 * tests/e2e/focus-clear-of-bars.spec.ts.
 */
describe('DashboardLayout tells the page about its bars', () => {
  const published = () => document.documentElement.style.getPropertyValue('--shell-actions-height');

  it('marks itself as the shell with the bars', () => {
    renderLayout(false);

    expect(document.getElementById('main-content')!.closest('.app-shell')).not.toBeNull();
  });

  it("publishes the action bar's height while it is up, and takes it back", () => {
    renderLayout(false);
    expect(published()).toBe('');

    fireEvent.click(screen.getByTestId('toggle-actions'));
    expect(published()).toMatch(/^\d+(\.\d+)?px$/);

    fireEvent.click(screen.getByTestId('toggle-actions'));
    expect(published()).toBe('');
  });
});

describe('ContextualBottomActions fallback without a provider', () => {
  it('renders children in place so direct page renders keep their action bars', () => {
    render(
      <ContextualBottomActions>
        <button type="button" data-testid="ctx-action-fallback">
          Fallback action
        </button>
      </ContextualBottomActions>
    );

    expect(screen.getByTestId('ctx-action-fallback')).toBeInTheDocument();
    // No layout slot exists in this mode.
    expect(screen.queryByTestId('contextual-bottom-actions')).not.toBeInTheDocument();
  });
});
