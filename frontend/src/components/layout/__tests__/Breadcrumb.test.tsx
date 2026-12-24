/**
 * Breadcrumb — a route's crumb is its name, never its raw path segment.
 * The Steward's Office showed "steward" until it had a label (Equoria-puj1e.1). A horse page's crumb
 * was the horse's number, and a phone showed two ways back (Equoria-ooh8s).
 *
 * The horse reads are answered by MSW at the HTTP boundary.
 */

import { describe, it, expect } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { delay, http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import { MemoryRouter } from '@/test/utils';
import { Breadcrumb } from '../Breadcrumb';

describe('Breadcrumb', () => {
  it("names the Steward's Office instead of showing the raw segment", () => {
    render(
      <MemoryRouter initialEntries={['/steward']}>
        <Breadcrumb />
      </MemoryRouter>
    );
    const trail = screen.getByRole('navigation', { name: 'Breadcrumb' });
    expect(within(trail).getByText("The Steward's Office")).toBeInTheDocument();
    expect(within(trail).queryByText('steward')).not.toBeInTheDocument();
  });
});

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const ownHorse = `${base}/api/v1/horses/7`;
const anyVisit = `${base}/api/v1/horses/7/visit`;

const answer = (data: object) => () => HttpResponse.json({ success: true, data });
const refuse = (status: number) => () =>
  HttpResponse.json({ success: false, message: 'No' }, { status });

function renderAt(address: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[address]}>
        <Breadcrumb />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

/** The path as it reads, "Home › Stable › Thunder". */
const path = () =>
  within(screen.getByRole('navigation', { name: 'Breadcrumb' }))
    .getAllByRole('listitem')
    .map((item) => item.textContent)
    .join(' ');

describe('Breadcrumb on the horse pages (Equoria-ooh8s)', () => {
  it("ends in the horse's name, never its number", async () => {
    server.use(http.get(ownHorse, answer({ id: 7, name: 'Thunder' })));
    renderAt('/horses/7');
    await waitFor(() => expect(path()).toBe('Home ›Stable ›Thunder'));
  });

  it("names another player's horse", async () => {
    server.use(
      http.get(ownHorse, refuse(404)),
      http.get(anyVisit, answer({ id: 7, name: 'Moonrise Sonata', isOwn: false }))
    );
    renderAt('/horses/7');
    await waitFor(() => expect(path()).toBe('Home ›Stable ›Moonrise Sonata'));
  });

  it('says "Horse" while the name is on its way', async () => {
    server.use(
      http.get(ownHorse, async () => {
        await delay(50);
        return HttpResponse.json({ success: true, data: { id: 7, name: 'Thunder' } });
      })
    );
    renderAt('/horses/7');
    expect(path()).toBe('Home ›Stable ›Horse');
    await waitFor(() => expect(path()).toBe('Home ›Stable ›Thunder'));
  });

  it('says "Horse" for a foal without a name', async () => {
    let answered = false;
    server.use(
      http.get(ownHorse, () => {
        answered = true;
        return HttpResponse.json({ success: true, data: { id: 7, name: 'unnamed' } });
      })
    );
    renderAt('/horses/7');
    await waitFor(() => expect(answered).toBe(true));
    await delay(50);
    expect(path()).toBe('Home ›Stable ›Horse');
  });

  it('says "Horse" when no name can be read', async () => {
    let answered = false;
    server.use(
      http.get(ownHorse, refuse(404)),
      http.get(anyVisit, () => {
        answered = true;
        return HttpResponse.json({ success: false, message: 'No' }, { status: 404 });
      })
    );
    renderAt('/horses/7');
    await waitFor(() => expect(answered).toBe(true));
    await delay(50);
    expect(path()).toBe('Home ›Stable ›Horse');
  });

  it.each([
    ['/horses/7/equip', 'Equip'],
    ['/horses/7/allocate-stats', 'Allocate Stats'],
  ])('%s leads back to the horse by name, on a computer and on a phone', async (address, page) => {
    server.use(http.get(ownHorse, answer({ id: 7, name: 'Thunder' })));
    renderAt(address);
    await waitFor(() => expect(path()).toBe(`Home ›Stable ›Thunder ›${page}`));
    const back = within(screen.getByRole('navigation', { name: 'Back navigation' }));
    expect(back.getByRole('link', { name: /Thunder/ })).toHaveAttribute('href', '/horses/7');
  });

  it('leaves the way back on a phone to the horse page itself, and nowhere else', () => {
    server.use(http.get(ownHorse, answer({ id: 7, name: 'Thunder' })));
    renderAt('/horses/7');
    expect(screen.queryByRole('navigation', { name: 'Back navigation' })).not.toBeInTheDocument();
  });

  it('keeps the way back on a phone on every other page', () => {
    renderAt('/settings');
    expect(
      within(screen.getByRole('navigation', { name: 'Back navigation' })).getByRole('link', {
        name: /Home/,
      })
    ).toHaveAttribute('href', '/');
  });
});
