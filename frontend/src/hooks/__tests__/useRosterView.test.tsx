/**
 * The Ledger's order and Portrait's order never touch each other, and changes
 * made in one handler all reach the page link (Equoria-1sx3d.5).
 */
import React from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  BrowserRouter,
  MemoryRouter,
  useLocation,
  useNavigate,
  type NavigateFunction,
} from 'react-router';
import { claimRosterPlace } from '@/lib/rosterPlace';
import { server } from '@/test/msw/server';
import { useRosterView } from '../useRosterView';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

function open(link: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  // The player is known, so no test leaves the profile request behind: its late answer
  // would name another player in the middle of a later test (Equoria-he6m1).
  client.setQueryData(['profile'], { user: { id: '1' } });
  return renderHook(() => ({ view: useRosterView([]), link: useLocation().search }), {
    wrapper: ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={[link]}>{children}</MemoryRouter>
      </QueryClientProvider>
    ),
  }).result;
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  server.use(
    http.get(`${base}/api/v1/custom-barns`, () =>
      HttpResponse.json({ success: true, data: { slots: 0, horses: [], barns: [] } })
    ),
    http.get(`${base}/api/v1/riders/assignments`, () => HttpResponse.json([]))
  );
});

describe('useRosterView (Equoria-1sx3d.5)', () => {
  it('Ledger order leaves Portrait order alone, and the other way round', () => {
    const page = open('/stable?order=oldest');
    act(() => page.current.view.setLedgerOrder({ column: 'speed', direction: 'ascending' }));
    expect(page.current.view.portraitOrder).toBe('oldest');
    expect(page.current.link).toBe('?order=oldest&column=speed&direction=ascending');

    act(() => page.current.view.setPortraitOrder('youngest'));
    expect(page.current.view.ledgerOrder).toEqual({ column: 'speed', direction: 'ascending' });

    act(() => page.current.view.setLedgerOrder({ column: 'horse', direction: 'ascending' }));
    act(() => page.current.view.setPortraitOrder('roster'));
    expect(page.current.link).toBe('');
  });

  it('keeps every change made in one handler', () => {
    const page = open('/stable');
    act(() => {
      page.current.view.setBarn('mares');
      page.current.view.setPortraitOrder('oldest');
      page.current.view.setMode('ledger');
    });
    expect(page.current.link).toBe('?barn=mares&order=oldest&mode=ledger');
  });

  it('keeps a very long search on the page but out of the link', () => {
    const page = open('/stable?barn=mares');
    act(() => page.current.view.setSearch('x'.repeat(5000)));
    act(() => page.current.view.setPortraitOrder('oldest'));
    expect(page.current.view.search).toHaveLength(5000);
    expect(page.current.link).toBe('?barn=mares&order=oldest');
  });
});

/**
 * The router draws a press a moment after it reaches the address, and another
 * drawing can come in between. These tests force that order.
 */
describe('a press the router has not drawn yet (Equoria-8qmc0)', () => {
  const react = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
  const isActing = react.IS_REACT_ACT_ENVIRONMENT;
  let root: Root;
  let view: ReturnType<typeof useRosterView>;
  /** What a link inside the game, such as a horse's, does. */
  let goTo: NavigateFunction;
  let drawAgain: () => void;
  /** Runs after each drawing, before the page has marked its history entry. */
  let onDrawn: () => void;

  function Page() {
    const [, setDrawn] = React.useState(0);
    const shown = useRosterView([]);
    const navigate = useNavigate();
    React.useLayoutEffect(() => {
      view = shown;
      goTo = navigate;
      drawAgain = () => flushSync(() => setDrawn((count) => count + 1));
      onDrawn();
    });
    return null;
  }

  const address = () => window.location.pathname + window.location.search;
  const mark = () => window.history.state?.usr;

  beforeEach(async () => {
    react.IS_REACT_ACT_ENVIRONMENT = false;
    window.history.replaceState(null, '', '/stable');
    onDrawn = () => {};
    const client = new QueryClient();
    // Only the tests say who is playing, and when.
    client.setQueryData(['profile'], { user: { id: '7' } });
    root = createRoot(document.createElement('div'));
    root.render(
      <QueryClientProvider client={client}>
        <BrowserRouter>
          <Page />
        </BrowserRouter>
      </QueryClientProvider>
    );
    await waitFor(() => expect(mark()?.rosterEntry).toBeDefined());
  });
  afterEach(async () => {
    root.unmount();
    await new Promise((done) => setTimeout(done, 0));
    window.history.replaceState(null, '', '/');
    react.IS_REACT_ACT_ENVIRONMENT = isActing;
  });

  it('stays when the server says who is playing in between', async () => {
    view.setRefineOpen(true);
    claimRosterPlace('7');
    drawAgain();
    expect(address()).toBe('/stable?refine=open');

    await waitFor(() => expect(view.refineOpen).toBe(true));
    await waitFor(() => expect(mark().rosterOwner).toBe('7'));
    expect(address()).toBe('/stable?refine=open');
  });

  it('is built upon by the next press', async () => {
    view.setRefineOpen(true);
    claimRosterPlace('7');
    drawAgain();
    view.setBarn('mares');

    await waitFor(() => expect(view.barn).toBe('mares'));
    expect(view.refineOpen).toBe(true);
    expect(address()).toBe('/stable?refine=open&barn=mares');
  });

  it('opens the horse pressed as Back closes Refine', async () => {
    view.setRefineOpen(true);
    await waitFor(() => expect(view.refineOpen).toBe(true));
    view.setBarn('mares');
    await waitFor(() => expect(view.barn).toBe('mares'));

    let isPressed = false;
    onDrawn = () => {
      if (isPressed || view.refineOpen) return;
      isPressed = true;
      void goTo('/horses/1');
    };
    window.history.back();
    await waitFor(() => expect(isPressed).toBe(true));
    await new Promise((done) => setTimeout(done, 100));
    expect(address()).toBe('/horses/1');
  });

  it('writes no typed letters over a page just asked for (Equoria-nm1ro)', async () => {
    view.setSearch('moon');
    // What a menu link does before its page is drawn.
    window.history.pushState({ key: 'x', idx: 1 }, '', '/bank');
    // Past the pause after the last letter.
    await new Promise((done) => setTimeout(done, 500));

    expect(address()).toBe('/bank');
    expect(sessionStorage.getItem('equoria:rosterPlace')).toContain('"typed":"moon"');
  });

  it('opens Refine again after Back beat its drawing (Equoria-nm1ro)', async () => {
    const before = window.history.state;
    view.setRefineOpen(true);
    // Back before the router has drawn the press. A real Back arrives later than
    // the drawing, so its two steps are made by hand.
    window.history.replaceState(before, '', '/stable');
    window.dispatchEvent(new PopStateEvent('popstate', { state: before }));
    await new Promise((done) => setTimeout(done, 100));
    expect(view.refineOpen).toBe(false);

    view.setRefineOpen(true);
    await waitFor(() => expect(view.refineOpen).toBe(true));
    expect(address()).toBe('/stable?refine=open');
  });

  it('opens and closes Refine in the press itself (Equoria-ky6lx)', async () => {
    view.setRefineOpen(true);
    drawAgain();
    expect(view.refineOpen).toBe(true);
    // Closed as soon: the address has yet to be drawn, and Back to come.
    view.setRefineOpen(false);
    drawAgain();
    expect(view.refineOpen).toBe(false);

    await waitFor(() => expect(address()).toBe('/stable'));
    await new Promise((done) => setTimeout(done, 100));
    expect(view.refineOpen).toBe(false);
  });

  it('keeps Refine open in every drawing until Back closes it (Equoria-ky6lx)', async () => {
    const drawings: boolean[] = [];
    onDrawn = () => drawings.push(view.refineOpen);
    view.setRefineOpen(true);
    drawAgain();
    await waitFor(() => expect(mark()?.openedFrom).toBeDefined());
    await new Promise((done) => setTimeout(done, 100));
    expect(drawings.length).toBeGreaterThan(1);
    expect(drawings).not.toContain(false);

    window.history.back();
    await waitFor(() => expect(view.refineOpen).toBe(false));
  });

  it('writes nothing over the entry the game was opened on (Equoria-nm1ro)', async () => {
    // Back to it, not yet drawn: the router gives such an entry no key.
    window.history.replaceState({ idx: 0 }, '', '/bank');
    claimRosterPlace('7');
    drawAgain();
    await new Promise((done) => setTimeout(done, 100));

    expect(address()).toBe('/bank');
    expect(mark()).toBeUndefined();
  });
});
