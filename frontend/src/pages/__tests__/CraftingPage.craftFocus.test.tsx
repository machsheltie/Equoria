/**
 * CraftingPage — a keyboard craft does not lose the player's place (Equoria-it983).
 *
 * Boundary-level: the real hooks and page run; only the network is stubbed (MSW). A browser
 * drops focus from a button that is disabled while its craft runs; jsdom does not, so the
 * tests blur the button where a browser would.
 */

import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import CraftingPage from '../CraftingPage';
import { craftItemRefused } from '@/lib/http/actionMessage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

const recipe = (id: string, name: string, affordable: boolean) => ({
  id,
  name,
  description: `${name} description`,
  tier: 0,
  cost: 10,
  materials: { leather: 1, cloth: 0, dye: 0, metal: 0, thread: 0 },
  result: id,
  resultName: name,
  resultCategory: 'tack',
  bonus: '+1',
  isCosmetic: false,
  locked: false,
  affordable,
});

/** A workshop holding `leather` pieces, whose craft is answered only once released. */
function workshop(leather: number, refusedLeaving?: number) {
  let left = leather;
  let release: () => void = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const materials = () => ({ leather: left, cloth: 0, dye: 0, metal: 0, thread: 0 });
  server.use(
    http.get(`${base}/api/v1/crafting/materials`, () =>
      HttpResponse.json({ success: true, data: { workshopTier: 0, materials: materials() } })
    ),
    http.get(`${base}/api/v1/crafting/recipes`, () =>
      HttpResponse.json({
        success: true,
        data: {
          workshopTier: 0,
          recipes: [recipe('halter', 'Halter', left > 0), recipe('saddle', 'Saddle', left > 0)],
        },
      })
    ),
    http.post(`${base}/api/v1/crafting/craft`, async () => {
      await held;
      // Refused: nothing was made, though the shelf may have changed meanwhile.
      if (refusedLeaving !== undefined) {
        left = refusedLeaving;
        return HttpResponse.json({ success: false, message: 'refused' }, { status: 400 });
      }
      left -= 1;
      return HttpResponse.json({
        success: true,
        data: { item: { name: 'Halter' }, remainingMaterials: materials(), newBalance: 90 },
      });
    })
  );
  return () => release();
}

async function pressHalterByKeyboard() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <CraftingPage />
      </MemoryRouter>
    </QueryClientProvider>
  );
  const user = userEvent.setup();
  const [halter] = await screen.findAllByRole('button', { name: /^Craft/ });
  halter.focus();
  await user.keyboard('{Enter}');
  await waitFor(() => expect(halter).toBeDisabled());
  // What a browser does to a focused button that becomes disabled.
  // jsdom ignores blur() on a disabled button, so the lock is lifted for that one call.
  act(() => {
    halter.removeAttribute('disabled');
    halter.blur();
    halter.setAttribute('disabled', '');
  });
  expect(document.body).toHaveFocus();
  return halter;
}

describe('CraftingPage — focus after a keyboard craft (Equoria-it983)', () => {
  it('goes back to the Craft button while the recipe can still be made', async () => {
    const release = workshop(2);
    const halter = await pressHalterByKeyboard();
    release();
    await waitFor(() => expect(halter).toHaveFocus());
    expect(halter).toBeEnabled();
  });

  it('goes to the item name when the last materials were used', async () => {
    const release = workshop(1);
    await pressHalterByKeyboard();
    release();
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Halter' })).toHaveFocus());
  });

  it('stays wherever the player moved it while the craft ran', async () => {
    const release = workshop(2);
    const halter = await pressHalterByKeyboard();
    const elsewhere = screen.getAllByRole('button', { name: /^Craft/ })[1];
    act(() => elsewhere.focus());
    release();
    await waitFor(() => expect(halter).toBeEnabled());
    expect(elsewhere).toHaveFocus();
  });

  it('gives the button its place back after a refused craft', async () => {
    const release = workshop(2, 2);
    const halter = await pressHalterByKeyboard();
    release();
    expect(await screen.findByRole('alert')).toHaveTextContent(craftItemRefused[400]!);
    await waitFor(() => expect(halter).toHaveFocus());
    expect(halter).toBeEnabled();
  });

  it('goes to the item name when a refusal leaves no materials', async () => {
    const release = workshop(1, 0);
    await pressHalterByKeyboard();
    release();
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Halter' })).toHaveFocus());
    expect(screen.getByRole('alert')).toHaveTextContent(craftItemRefused[400]!);
  });

  it('gives the place back without scrolling the page', async () => {
    const release = workshop(2);
    const halter = await pressHalterByKeyboard();
    const focus = vi.spyOn(halter, 'focus');
    release();
    await waitFor(() => expect(halter).toHaveFocus());
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
  });
});
