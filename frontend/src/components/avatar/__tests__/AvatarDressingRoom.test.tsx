/**
 * The dressing room (Equoria-e31ko.1, slice 6). Real page, hooks, API client and query
 * cache; only the network is faked with MSW, using the server's real response shapes.
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { server } from '../../../test/msw/server';
import AvatarPage from '../../../pages/AvatarPage';
import { AvatarEntryLink } from '../AvatarEntryLink';
import { AvatarFigure, layersFor } from '../AvatarFigure';
import { emptyOwnAvatar, readyCatalog } from './avatarFixture';
import type { AvatarAsset } from '../../../lib/api/avatar';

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

function serveReady(ownAvatar = emptyOwnAvatar) {
  const saved: unknown[] = [];
  server.use(
    http.get(`${base}/api/v1/avatar/catalog`, () =>
      HttpResponse.json({ success: true, message: 'ok', data: readyCatalog })
    ),
    http.get(`${base}/api/v1/avatar`, () =>
      HttpResponse.json({ success: true, message: 'ok', data: ownAvatar })
    ),
    http.put(`${base}/api/v1/avatar`, async ({ request }) => {
      const body = await request.json();
      saved.push(body);
      return HttpResponse.json({ success: true, message: 'Avatar saved', data: { avatar: body } });
    })
  );
  return saved;
}

describe('dressing room: closed until the catalog is ready', () => {
  it('says so plainly and offers nothing (no figure, no options, no ids)', async () => {
    // The default test handler answers { ready: false }; her own avatar is never asked for.
    renderWith(<AvatarPage />);
    expect(await screen.findByTestId('avatar-closed')).toHaveTextContent(
      "The dressing room isn't open yet"
    );
    expect(screen.queryByTestId('avatar-figure')).not.toBeInTheDocument();
    expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /wear this look/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  it('shows no way in: the entry link renders nothing', async () => {
    const { container } = renderWith(<AvatarEntryLink />);
    await waitFor(() => expect(queryClient.isFetching()).toBe(0));
    expect(container).toBeEmptyDOMElement();
  });
});

describe('dressing room: a released catalog', () => {
  it('opens dressed in the default look, with authored words and no ids', async () => {
    serveReady();
    renderWith(<AvatarPage />);
    const figure = await screen.findByTestId('avatar-figure');
    expect(figure).toHaveAttribute(
      'aria-label',
      'Your rider: shoulder-length wavy auburn hair, midnight navy work shirt, midnight navy jeans, barn red paddock boots'
    );
    expect(document.body.textContent).not.toMatch(/Q1|Q2|Q3|item[A-Z]/);
    expect(screen.getByRole('radiogroup', { name: 'Hair style' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Female' })).toHaveAttribute('aria-checked', 'true');
  });

  it('offers only free starter pieces she can wear, and leaves optional pieces out', async () => {
    serveReady();
    renderWith(<AvatarPage />);
    const jackets = within(await screen.findByRole('radiogroup', { name: 'Jacket' }));
    expect(jackets.getByRole('radio', { name: 'No jacket' })).toHaveAttribute(
      'aria-checked',
      'true'
    );
    expect(jackets.getByRole('radio', { name: 'barn jacket' })).toBeInTheDocument();
    // The show jacket is not hers: no wardrobe entry.
    expect(jackets.queryByRole('radio', { name: 'show jacket' })).not.toBeInTheDocument();
  });

  it('saves the opening look with one click', async () => {
    const saved = serveReady();
    const user = userEvent.setup();
    renderWith(<AvatarPage />);
    await user.click(await screen.findByRole('button', { name: 'Wear this look' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Your look is saved.');
    expect(saved).toEqual([readyCatalog.defaultLook]);
  });

  it('saves what she chose: a jacket, a different shirt colour', async () => {
    const saved = serveReady();
    const user = userEvent.setup();
    renderWith(<AvatarPage />);
    await user.click(await screen.findByRole('radio', { name: 'barn jacket' }));
    await user.click(screen.getByRole('radio', { name: 'Barn Red' }));
    await user.click(screen.getByRole('button', { name: 'Wear this look' }));
    await screen.findByRole('status');
    const body = saved[0] as typeof readyCatalog.defaultLook;
    expect(body.outfit.jacket).toEqual({ item: 'itemJacket', color: 'colorQ2', entry: null });
    expect(body.outfit.shirt).toEqual({ item: 'itemShirt', color: 'colorQ2', entry: null });
  });

  it('starts from the look she already saved', async () => {
    const stored = {
      ...readyCatalog.defaultLook,
      hairStyle: 'styleQ3',
    };
    serveReady({ avatar: stored, entries: [] });
    renderWith(<AvatarPage />);
    expect(await screen.findByRole('radio', { name: 'Braided' })).toHaveAttribute(
      'aria-checked',
      'true'
    );
  });
});

describe('dressing room: refusals', () => {
  it('shows the authored refusal beside the button and keeps her choices', async () => {
    serveReady();
    server.use(
      http.put(`${base}/api/v1/avatar`, () =>
        HttpResponse.json(
          { success: false, message: "You don't own that color yet" },
          { status: 400 }
        )
      )
    );
    const user = userEvent.setup();
    renderWith(<AvatarPage />);
    await user.click(await screen.findByRole('radio', { name: 'Braided' }));
    await user.click(screen.getByRole('button', { name: 'Wear this look' }));
    expect(await screen.findByRole('alert')).toHaveTextContent("You don't own that color yet");
    expect(screen.getByRole('radio', { name: 'Braided' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('button', { name: 'Wear this look' })).toBeEnabled();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('never shows a server sentence it did not author', async () => {
    serveReady();
    server.use(
      http.put(`${base}/api/v1/avatar`, () =>
        HttpResponse.json(
          { success: false, message: 'PrismaClientKnownRequestError at line 12' },
          { status: 500 }
        )
      )
    );
    const user = userEvent.setup();
    renderWith(<AvatarPage />);
    await user.click(await screen.findByRole('button', { name: 'Wear this look' }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).not.toMatch(/Prisma/);
    expect(alert.textContent?.length).toBeGreaterThan(0);
  });
});

describe('dressing room: keyboard', () => {
  it('moves through a group with the arrow keys and keeps one tab stop', async () => {
    serveReady();
    const user = userEvent.setup();
    renderWith(<AvatarPage />);
    const wavy = await screen.findByRole('radio', { name: 'Wavy' });
    expect(wavy).toHaveAttribute('tabindex', '0');
    expect(screen.getByRole('radio', { name: 'Straight' })).toHaveAttribute('tabindex', '-1');

    wavy.focus();
    await user.keyboard('{ArrowRight}');
    const straight = screen.getByRole('radio', { name: 'Straight' });
    expect(straight).toHaveFocus();
    expect(straight).toHaveAttribute('aria-checked', 'true');

    await user.keyboard('{End}');
    expect(screen.getByRole('radio', { name: 'Braided' })).toHaveFocus();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('radio', { name: 'Wavy' })).toHaveFocus();
  });

  it('reaches the save button and wears the look from the keyboard', async () => {
    const saved = serveReady();
    const user = userEvent.setup();
    renderWith(<AvatarPage />);
    const button = await screen.findByRole('button', { name: 'Wear this look' });
    button.focus();
    await user.keyboard('{Enter}');
    await screen.findByRole('status');
    expect(saved).toHaveLength(1);
  });
});

describe('the figure: layer order and conditions (A-12)', () => {
  it.each([
    ['full', 1024, 1536],
    ['mid', 512, 768],
    ['portrait', 192, 192],
  ] as const)(
    'aligns tinted and untinted picture content in the %s tier',
    (tier, width, height) => {
      const assets = readyCatalog.assets
        .filter(({ layer }) => layer.kind === 'eyes' || layer.kind === 'body')
        .map((asset) => ({
          ...asset,
          paths: { [tier]: `/images/avatar/${tier}/${asset.fileId}.png` },
        }));
      const trim = {
        full: { x: 128, y: 384, width: 512, height: 576 },
        mid: { x: 64, y: 192, width: 256, height: 288 },
      };
      const look = readyCatalog.defaultLook;
      const { container, rerender } = render(
        <AvatarFigure catalog={{ ...readyCatalog, assets }} look={look} tier={tier} />
      );

      for (const name of ['body', 'eyes']) {
        const layer = container.querySelector<HTMLElement>(`[data-layer="${name}"]`)!;
        expect(layer).not.toHaveClass('avatar-figure__layer--trimmed');
        expect(layer.style.left).toBe('');
        expect(layer.style.width).toBe('');
      }
      rerender(
        <AvatarFigure
          catalog={{ ...readyCatalog, assets: assets.map((asset) => ({ ...asset, trim })) }}
          look={look}
          tier={tier}
        />
      );

      for (const name of ['body', 'eyes']) {
        const layer = container.querySelector<HTMLElement>(`[data-layer="${name}"]`)!;
        if (tier === 'portrait') {
          expect(layer).not.toHaveClass('avatar-figure__layer--trimmed');
          expect(layer.style.left).toBe('');
          expect(layer.style.width).toBe('');
        } else {
          const box = trim[tier];
          expect(layer).toHaveClass('avatar-figure__layer--trimmed');
          expect((parseFloat(layer.style.left) * width) / 100).toBe(box.x);
          expect((parseFloat(layer.style.top) * height) / 100).toBe(box.y);
          expect((parseFloat(layer.style.width) * width) / 100).toBe(box.width);
          expect((parseFloat(layer.style.height) * height) / 100).toBe(box.height);
        }
        if (name === 'eyes') {
          expect(layer).toHaveClass('avatar-figure__layer--tinted');
          expect(layer.style.getPropertyValue('--avatar-mask')).toBe(
            `url(${JSON.stringify(layer.querySelector('img')?.getAttribute('src'))})`
          );
        } else {
          expect(layer).not.toHaveClass('avatar-figure__layer--tinted');
        }
      }
    }
  );

  const names = (look: typeof readyCatalog.defaultLook) =>
    layersFor(readyCatalog, look, 'mid').map((layer) => layer.name);

  it('draws back to front and hides the crown under headwear', () => {
    expect(names(readyCatalog.defaultLook)).toEqual([
      'hairBack',
      'body',
      'eyes',
      'shirt',
      'shirtCuff',
      'hairCrown',
    ]);
    const hatted = {
      ...readyCatalog.defaultLook,
      outfit: {
        ...readyCatalog.defaultLook.outfit,
        headwear: { item: 'itemHat', color: 'colorQ2', entry: null },
      },
    };
    expect(names(hatted)).toEqual(['hairBack', 'body', 'eyes', 'shirt', 'shirtCuff', 'headwear']);
  });

  it('hides the shirt cuff under a jacket', () => {
    const jacketed = {
      ...readyCatalog.defaultLook,
      outfit: {
        ...readyCatalog.defaultLook.outfit,
        jacket: { item: 'itemJacket', color: 'colorQ2', entry: null },
      },
    };
    expect(names(jacketed)).toEqual(['hairBack', 'body', 'eyes', 'shirt', 'jacket', 'hairCrown']);
  });

  it('leaves out a layer that does not exist in the requested tier', () => {
    expect(layersFor(readyCatalog, readyCatalog.defaultLook, 'portrait')).toEqual([]);
  });

  const serverItemAssets: AvatarAsset[] = [
    {
      fileId: 'fileShirtMain',
      layer: { kind: 'item', base: 'baseQ1', item: 'itemShirt', part: 'main' },
      paths: { mid: '/images/avatar/mid/fileShirtMain.png' },
    },
    {
      fileId: 'fileShirtDetail',
      layer: { kind: 'item', base: 'baseQ1', item: 'itemShirt', part: 'detail' },
      paths: { mid: '/images/avatar/mid/fileShirtDetail.png' },
    },
    {
      fileId: 'fileShirtCuff',
      layer: { kind: 'item', base: 'baseQ1', item: 'itemShirt', part: 'cuff' },
      paths: { mid: '/images/avatar/mid/fileShirtCuff.png' },
    },
    {
      fileId: 'fileLegwearUpper',
      layer: { kind: 'item', base: 'baseQ1', item: 'itemJeans', part: 'upper' },
      paths: { mid: '/images/avatar/mid/fileLegwearUpper.png' },
    },
    {
      fileId: 'fileLegwearDetail',
      layer: { kind: 'item', base: 'baseQ1', item: 'itemJeans', part: 'detail' },
      paths: { mid: '/images/avatar/mid/fileLegwearDetail.png' },
    },
    {
      fileId: 'fileLegwearLower',
      layer: { kind: 'item', base: 'baseQ1', item: 'itemJeans', part: 'lower' },
      paths: { mid: '/images/avatar/mid/fileLegwearLower.png' },
    },
    {
      fileId: 'fileBootsMain',
      layer: { kind: 'item', base: 'baseQ1', item: 'itemBoots', part: 'main' },
      paths: { mid: '/images/avatar/mid/fileBootsMain.png' },
    },
    {
      fileId: 'fileBootsDetail',
      layer: { kind: 'item', base: 'baseQ1', item: 'itemBoots', part: 'detail' },
      paths: { mid: '/images/avatar/mid/fileBootsDetail.png' },
    },
  ];
  const serverCatalog = {
    ...readyCatalog,
    drawOrder: [
      'hairBack',
      'body',
      'eyes',
      'brows',
      'legwearUpper',
      'legwearLowerTucked',
      'boots',
      'legwearLowerOver',
      'shirt',
      'hairShoulder',
      'jacket',
      'gloves',
      'shirtCuff',
      'jacketCuff',
      'eyewear',
      'hairFront',
      'hairCrown',
      'headwear',
    ],
    items: readyCatalog.items.map((item) => {
      if (item.id === 'itemShirt') return { ...item, parts: ['main', 'cuff', 'detail'] };
      if (item.id === 'itemJeans') {
        return { ...item, parts: ['upper', 'lower', 'detail'], overBoots: true };
      }
      if (item.id === 'itemBoots') return { ...item, parts: ['main', 'detail'] };
      return item;
    }),
    assets: [
      ...readyCatalog.assets.filter((asset) => asset.layer.kind !== 'item'),
      ...serverItemAssets,
    ],
  };

  it('draws the server manifest garment parts, with untinted details and over-boot legwear', () => {
    expect(
      layersFor(serverCatalog, serverCatalog.defaultLook, 'mid').map(({ name, tint }) => ({
        name,
        tint,
      }))
    ).toEqual([
      { name: 'hairBack', tint: '#8b3a1e' },
      { name: 'body', tint: undefined },
      { name: 'eyes', tint: '#8a6b3a' },
      { name: 'legwearUpper', tint: '#1b2a4a' },
      { name: 'legwearDetail', tint: undefined },
      { name: 'boots', tint: '#8c2a2a' },
      { name: 'bootsDetail', tint: undefined },
      { name: 'legwearLowerOver', tint: '#1b2a4a' },
      { name: 'shirt', tint: '#1b2a4a' },
      { name: 'shirtDetail', tint: undefined },
      { name: 'shirtCuff', tint: '#1b2a4a' },
      { name: 'hairCrown', tint: '#8b3a1e' },
    ]);
  });

  it('draws lower legwear under boots when the server marks the piece as tucked', () => {
    const tuckedCatalog = {
      ...serverCatalog,
      items: serverCatalog.items.map((item) =>
        item.id === 'itemJeans' ? { ...item, overBoots: false } : item
      ),
    };
    expect(
      layersFor(tuckedCatalog, tuckedCatalog.defaultLook, 'mid').map((layer) => layer.name)
    ).toEqual([
      'hairBack',
      'body',
      'eyes',
      'legwearUpper',
      'legwearDetail',
      'legwearLowerTucked',
      'boots',
      'bootsDetail',
      'shirt',
      'shirtDetail',
      'shirtCuff',
      'hairCrown',
    ]);
  });
});
