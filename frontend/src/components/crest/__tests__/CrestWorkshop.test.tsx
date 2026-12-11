/**
 * The crest workshop (Equoria-e31ko.2, slice 6). Real page, hooks, API client and query
 * cache; only the network is faked with MSW, using the server's real response shapes.
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { server } from '../../../test/msw/server';
import CrestWorkshopPage from '../../../pages/CrestWorkshopPage';
import { CrestEntryLink } from '../CrestEntryLink';
import { randomCrest } from '../../../lib/utils/crestLook';
import { ownWithCrest, ownWithoutCrest, readyCatalog, storedCrest } from './crestFixture';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

let queryClient: QueryClient;

beforeEach(() => {
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } },
  });
});

function renderWith(ui: React.ReactElement) {
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>
  );
}

function serveReady(own = ownWithCrest) {
  const saved: unknown[] = [];
  server.use(
    http.get(`${base}/api/v1/crest/catalog`, () =>
      HttpResponse.json({ success: true, message: 'ok', data: readyCatalog })
    ),
    http.get(`${base}/api/v1/crest`, () =>
      HttpResponse.json({ success: true, message: 'ok', data: own })
    ),
    http.put(`${base}/api/v1/crest`, async ({ request }) => {
      const body = await request.json();
      saved.push(body);
      return HttpResponse.json({ success: true, message: 'Crest saved', data: { crest: body } });
    })
  );
  return saved;
}

const layerNames = (root: HTMLElement) =>
  Array.from(root.querySelectorAll('[data-layer]')).map((el) => el.getAttribute('data-layer'));

describe('crest workshop: closed until the catalog is ready', () => {
  it('says so plainly, offers nothing, and never asks for her own crest', async () => {
    const ownRequests: string[] = [];
    server.use(
      http.get(`${base}/api/v1/crest`, () => {
        ownRequests.push('own');
        return HttpResponse.json({ success: true, message: 'ok', data: ownWithCrest });
      })
    );
    renderWith(<CrestWorkshopPage />);
    expect(await screen.findByTestId('crest-closed')).toHaveTextContent(
      "The crest workshop isn't open yet"
    );
    await waitFor(() => expect(queryClient.isFetching()).toBe(0));
    expect(ownRequests).toEqual([]);
    expect(screen.queryByTestId('stable-banner')).not.toBeInTheDocument();
    expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /raise these colors/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  it('shows no way in: the entry link renders nothing', async () => {
    const { container } = renderWith(<CrestEntryLink />);
    await waitFor(() => expect(queryClient.isFetching()).toBe(0));
    expect(container).toBeEmptyDOMElement();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('opens the way in once the catalog is ready', async () => {
    serveReady();
    renderWith(<CrestEntryLink />);
    const link = await screen.findByRole('link', { name: 'Change your colors' });
    expect(link).toHaveAttribute('href', '/profile/crest');
  });
});

describe('crest workshop: a released catalog', () => {
  it('draws the crest layers in the design order from the server paths', async () => {
    serveReady();
    renderWith(<CrestWorkshopPage />);
    const crest = await screen.findByTestId('stable-crest');
    expect(layerNames(crest)).toEqual(['field', 'emblem', 'emblemDetail', 'border', 'shade']);
    const sources = Array.from(crest.querySelectorAll('img')).map((img) => img.getAttribute('src'));
    expect(sources).toEqual([
      '/images/crest/mid/fld001.png',
      '/images/crest/mid/emb001.png',
      '/images/crest/mid/det001.png',
      '/images/crest/mid/brd001.png',
      '/images/crest/mid/shd001.png',
    ]);
    const banner = screen.getByTestId('stable-banner').querySelector('.stable-banner__cloth');
    expect(layerNames(banner as HTMLElement)).toEqual(['hardware', 'cloth', 'trim', 'shade']);
  });

  it('puts the split mask between the field and the emblem when the crest is split', async () => {
    serveReady({ crest: { ...storedCrest, fieldPattern: 'patternQ2' } });
    renderWith(<CrestWorkshopPage />);
    const crest = await screen.findByTestId('stable-crest');
    expect(layerNames(crest)).toEqual([
      'field',
      'pattern',
      'emblem',
      'emblemDetail',
      'border',
      'shade',
    ]);
  });

  it('describes the crest in authored words, with no ids', async () => {
    serveReady();
    renderWith(<CrestWorkshopPage />);
    const crest = await screen.findByTestId('stable-crest');
    expect(crest).toHaveAttribute(
      'aria-label',
      "Your stable's crest: a Ivory Crescent moon on a Midnight Navy Classic shield with a Gold border"
    );
    expect(document.body.textContent).not.toMatch(/Q1|Q2|Q3/);
    expect(screen.getByRole('radio', { name: 'Classic shield' })).toHaveAttribute(
      'aria-checked',
      'true'
    );
  });

  it('hides a layer whose picture will not load', async () => {
    serveReady();
    renderWith(<CrestWorkshopPage />);
    const crest = await screen.findByTestId('stable-crest');
    const shade = crest.querySelector('[data-layer="shade"] img') as HTMLElement;
    fireEvent.error(shade);
    expect(layerNames(crest)).toEqual(['field', 'emblem', 'emblemDetail', 'border']);
  });

  it('shows the stable name on the banner, and no name at all when it is blank', async () => {
    serveReady();
    server.use(
      http.get(`${base}/api/v1/auth/profile`, () =>
        HttpResponse.json({
          status: 'success',
          data: { user: { id: 1, username: 'testuser', stableName: 'Moonlit Meadows' } },
        })
      )
    );
    renderWith(<CrestWorkshopPage />);
    expect(await screen.findByTestId('stable-banner-name')).toHaveTextContent('Moonlit Meadows');
  });

  it('never shows the username in place of a blank stable name', async () => {
    serveReady();
    renderWith(<CrestWorkshopPage />);
    await screen.findByTestId('stable-banner');
    await waitFor(() => expect(queryClient.isFetching()).toBe(0));
    expect(screen.queryByTestId('stable-banner-name')).not.toBeInTheDocument();
    expect(document.body.textContent).not.toContain('testuser');
  });

  it('opens on a ready-made crest when she has none, and one click saves it', async () => {
    const saved = serveReady(ownWithoutCrest);
    const user = userEvent.setup();
    renderWith(<CrestWorkshopPage />);
    await user.click(await screen.findByRole('button', { name: 'Raise these colors' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Your colors are raised.');
    const body = saved[0] as Record<string, unknown>;
    expect(Object.keys(body).sort()).toEqual(
      [
        'bannerCut',
        'borderColor',
        'crestColor',
        'emblem',
        'fieldPattern',
        'shape',
        'textColor',
        'version',
      ].sort()
    );
  });
});

describe('crest workshop: choosing and saving', () => {
  it('saves what she chose: another shape, no emblem, another border', async () => {
    const saved = serveReady();
    const user = userEvent.setup();
    renderWith(<CrestWorkshopPage />);
    await user.click(await screen.findByRole('radio', { name: 'Oval' }));
    await user.click(screen.getByRole('radio', { name: 'No emblem' }));
    await user.click(
      within(screen.getByRole('radiogroup', { name: 'Border color' })).getByRole('radio', {
        name: 'Ivory',
      })
    );
    await user.click(screen.getByRole('button', { name: 'Raise these colors' }));
    await screen.findByRole('status');
    expect(saved).toEqual([
      { ...storedCrest, shape: 'shapeQ2', emblem: null, borderColor: 'colorQ3' },
    ]);
  });

  it('holds the button back, and says why, when no text color shows on a split crest', async () => {
    const saved = serveReady();
    const user = userEvent.setup();
    renderWith(<CrestWorkshopPage />);
    // Navy field and gold border: splitting leaves no text color that shows on both.
    await user.click(await screen.findByRole('radio', { name: 'Down the middle' }));
    expect(screen.getByRole('button', { name: 'Raise these colors' })).toBeDisabled();
    expect(screen.getByText("That text color won't show up on this crest")).toBeInTheDocument();
    expect(saved).toEqual([]);
  });

  it('switches off text colors that will not show, with the reason, and moves the text color', async () => {
    serveReady();
    const user = userEvent.setup();
    renderWith(<CrestWorkshopPage />);
    const text = within(await screen.findByRole('radiogroup', { name: 'Text color' }));
    // Navy crest: only navy itself is unreadable.
    expect(text.getByRole('radio', { name: /Midnight Navy/ })).toHaveAttribute(
      'aria-disabled',
      'true'
    );
    expect(text.getByRole('radio', { name: /Midnight Navy/ })).toHaveTextContent(
      "Won't show on this crest"
    );
    // Make the crest gold: ivory text (her choice) no longer shows, so it moves to navy.
    await user.click(
      within(screen.getByRole('radiogroup', { name: 'Crest color' })).getByRole('radio', {
        name: 'Gold',
      })
    );
    expect(text.getByRole('radio', { name: /Midnight Navy/ })).toHaveAttribute(
      'aria-checked',
      'true'
    );
    expect(text.getByRole('radio', { name: /Ivory/ })).toHaveAttribute('aria-disabled', 'true');
  });

  it('works by keyboard: arrows move and choose, and skip a switched-off text color', async () => {
    const saved = serveReady({ crest: { ...storedCrest, textColor: 'colorQ2' } });
    const user = userEvent.setup();
    renderWith(<CrestWorkshopPage />);
    const shapes = within(await screen.findByRole('radiogroup', { name: 'Crest shape' }));
    shapes.getByRole('radio', { name: 'Classic shield' }).focus();
    await user.keyboard('{ArrowRight}');
    expect(shapes.getByRole('radio', { name: 'Oval' })).toHaveAttribute('aria-checked', 'true');
    expect(shapes.getByRole('radio', { name: 'Oval' })).toHaveFocus();
    await user.keyboard('{ArrowRight}');
    expect(shapes.getByRole('radio', { name: 'Classic shield' })).toHaveAttribute(
      'aria-checked',
      'true'
    );
    await user.keyboard('{End}');
    expect(shapes.getByRole('radio', { name: 'Oval' })).toHaveAttribute('aria-checked', 'true');

    // Text color on a navy crest: navy is off, so ArrowLeft from Gold lands on Ivory, and
    // ArrowRight from Ivory wraps past the switched-off navy to Gold.
    const text = within(screen.getByRole('radiogroup', { name: 'Text color' }));
    text.getByRole('radio', { name: 'Gold' }).focus();
    await user.keyboard('{ArrowLeft}');
    expect(text.getByRole('radio', { name: 'Ivory' })).toHaveAttribute('aria-checked', 'true');
    await user.keyboard('{ArrowRight}');
    expect(text.getByRole('radio', { name: 'Gold' })).toHaveAttribute('aria-checked', 'true');
    expect(saved).toEqual([]);
  });

  it('shows the server refusal exactly as sent beside the button and keeps her choices', async () => {
    serveReady();
    server.use(
      http.put(`${base}/api/v1/crest`, () =>
        HttpResponse.json(
          { success: false, message: "That crest isn't available" },
          { status: 400 }
        )
      )
    );
    const user = userEvent.setup();
    renderWith(<CrestWorkshopPage />);
    await user.click(await screen.findByRole('radio', { name: 'Oval' }));
    await user.click(screen.getByRole('button', { name: 'Raise these colors' }));
    expect(await screen.findByText("That crest isn't available")).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Oval' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('shows the closed-workshop refusal in its authored words', async () => {
    serveReady();
    server.use(
      http.put(`${base}/api/v1/crest`, () =>
        HttpResponse.json(
          { success: false, message: "The crest workshop isn't open yet" },
          { status: 409 }
        )
      )
    );
    const user = userEvent.setup();
    renderWith(<CrestWorkshopPage />);
    await user.click(await screen.findByRole('button', { name: 'Raise these colors' }));
    expect(await screen.findByText("The crest workshop isn't open yet")).toBeInTheDocument();
  });

  it('does not show an unknown server message as sent', async () => {
    serveReady();
    server.use(
      http.put(`${base}/api/v1/crest`, () =>
        HttpResponse.json({ success: false, message: 'ERR_Q9 shapeQ9 rejected' }, { status: 400 })
      )
    );
    const user = userEvent.setup();
    renderWith(<CrestWorkshopPage />);
    await user.click(await screen.findByRole('button', { name: 'Raise these colors' }));
    await waitFor(() => expect(screen.getByRole('alert')).toBeInTheDocument());
    expect(document.body.textContent).not.toMatch(/Q9/);
  });

  it('"Try another" rolls a crest that always shows its text', () => {
    for (let seed = 0; seed < 50; seed += 1) {
      let n = seed + 1;
      const random = () => {
        n = (n * 16807) % 2147483647;
        return n / 2147483647;
      };
      const rolled = randomCrest(readyCatalog, random);
      expect(rolled).not.toBeNull();
      const blocked = readyCatalog.unreadableOn[rolled!.crestColor];
      expect(blocked).not.toContain(rolled!.textColor);
    }
  });
});
