/**
 * A menu link pressed with a search just typed, on the real router: the next
 * page is not drawn until its code has arrived (Equoria-2pedz).
 */
import React from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Route, Routes, useNavigate, type NavigateFunction } from 'react-router';
import { server } from '@/test/msw/server';
import { useRosterView } from '../useRosterView';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
/** Longer than the pause after the last letter. */
const pastThePause = () => new Promise((done) => setTimeout(done, 500));

const react = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
let isActing: boolean | undefined;
let root: Root;
let host: HTMLDivElement;
let view: ReturnType<typeof useRosterView>;
let menuLink: NavigateFunction;

function Stable() {
  const shown = useRosterView([]);
  const navigate = useNavigate();
  React.useLayoutEffect(() => {
    view = shown;
    menuLink = navigate;
  });
  return null;
}

/** A page whose code never arrives, and one already here. */
const Waiting = React.lazy(() => new Promise<never>(() => {}));
const Drawn = () => <p>bank</p>;

const address = () => window.location.pathname + window.location.search;

beforeEach(async () => {
  isActing = react.IS_REACT_ACT_ENVIRONMENT;
  react.IS_REACT_ACT_ENVIRONMENT = false;
  localStorage.clear();
  sessionStorage.clear();
  server.use(
    http.get(`${base}/api/v1/custom-barns`, () =>
      HttpResponse.json({ success: true, data: { slots: 0, horses: [], barns: [] } })
    ),
    http.get(`${base}/api/v1/riders/assignments`, () => HttpResponse.json([]))
  );
  window.history.replaceState(null, '', '/stable');
  const client = new QueryClient();
  client.setQueryData(['profile'], { user: { id: '7' } });
  host = document.createElement('div');
  root = createRoot(host);
  root.render(
    <QueryClientProvider client={client}>
      <BrowserRouter>
        <React.Suspense fallback={null}>
          <Routes>
            <Route path="/stable" element={<Stable />} />
            <Route path="/bank" element={<Waiting />} />
            <Route path="/drawn" element={<Drawn />} />
          </Routes>
        </React.Suspense>
      </BrowserRouter>
    </QueryClientProvider>
  );
  await waitFor(() => expect(window.history.state?.usr?.rosterEntry).toBeDefined());
});

afterEach(async () => {
  vi.restoreAllMocks();
  root.unmount();
  await new Promise((done) => setTimeout(done, 0));
  window.history.replaceState(null, '', '/');
  react.IS_REACT_ACT_ENVIRONMENT = isActing;
});

describe('a typed search and a menu link (Equoria-2pedz)', () => {
  it('is in the address after Back beats the drawing of the next page', async () => {
    view.setSearch('moon');
    void menuLink('/bank');
    await pastThePause();
    // Nothing of the roster goes into the page asked for.
    expect(address()).toBe('/bank');

    window.history.back();
    await waitFor(() => expect(address()).toBe('/stable?search=moon'));
    expect(view.search).toBe('moon');
  });

  it('is not written into the page the player leaves for', async () => {
    view.setSearch('moon');
    void menuLink('/drawn');
    await waitFor(() => expect(host.textContent).toBe('bank'));
    await pastThePause();
    expect(address()).toBe('/drawn');
  });

  it('is written once, after the pause that follows the last letter', async () => {
    const written = vi.spyOn(window.history, 'replaceState');
    for (const letters of ['m', 'mo', 'moo', 'moon']) {
      view.setSearch(letters);
      await new Promise((done) => setTimeout(done, 50));
    }
    expect(written).not.toHaveBeenCalled();

    await pastThePause();
    expect(written).toHaveBeenCalledTimes(1);
    expect(address()).toBe('/stable?search=moon');
  });
});
