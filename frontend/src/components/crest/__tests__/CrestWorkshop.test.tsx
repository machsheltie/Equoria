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
import type { OwnCrest, StoredCrest } from '../../../lib/api/crest';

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

  it('keeps the way in when the catalog cannot be read, so the workshop page can say why and retry', async () => {
    server.use(
      http.get(`${base}/api/v1/crest/catalog`, () =>
        HttpResponse.json({ success: false, message: 'Something broke' }, { status: 500 })
      )
    );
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

/**
 * A saved crest that holds options the catalog has since retired (CD-11): the server sends
 * their labels, art, split masks and readability with the crest, and the workshop keeps
 * drawing, showing and saving them. Real page, hooks and client; only the network is MSW.
 */
const art = (tier: string, id: string) => `/images/crest/${tier}/${id}.png`;
const tiers = (id: string) => ({
  full: art('full', id),
  mid: art('mid', id),
  badge: art('badge', id),
});
const bannerTiers = (id: string) => ({ full: art('full', id), mid: art('mid', id) });

const retiredCrest: StoredCrest = {
  ...storedCrest,
  shape: 'shapeOld',
  fieldPattern: 'patternOld',
  emblem: 'emblemOld',
  crestColor: 'colorOld',
  borderColor: 'colorQ2',
  textColor: 'colorQ1',
  bannerCut: 'cutOld',
  retired: {
    shape: { label: 'Old oval' },
    fieldPattern: { label: 'Old split' },
    emblem: { label: 'Old star' },
    crestColor: { label: 'Old teal', swatch: '#1a7070' },
    bannerCut: { label: 'Old pennant' },
  },
  retiredRender: {
    shape: { layers: { field: tiers('ofld09'), border: tiers('obrd09'), shade: tiers('oshd09') } },
    fieldPattern: { plain: false },
    patternMasks: {
      shapeOld: { patternOld: tiers('omsk09') },
      shapeQ1: { patternOld: tiers('omsk01') },
    },
    emblem: { layers: { emblem: tiers('oemb09') } },
    bannerCut: { layers: { cloth: bannerTiers('oclo09'), trim: bannerTiers('otrm09') } },
  },
};

const tintOf = (layer: Element | null) =>
  (layer as HTMLElement | null)?.style.getPropertyValue('--identity-tint');

describe('crest workshop: a crest that holds retired options', () => {
  it('keeps drawing with the retired art and tint, and describes it in authored words', async () => {
    serveReady({ crest: retiredCrest });
    renderWith(<CrestWorkshopPage />);
    const crest = await screen.findByTestId('stable-crest');
    expect(layerNames(crest)).toEqual(['field', 'pattern', 'emblem', 'border', 'shade']);
    const sources = Array.from(crest.querySelectorAll('img')).map((img) => img.getAttribute('src'));
    expect(sources).toEqual([
      '/images/crest/mid/ofld09.png',
      '/images/crest/mid/omsk09.png',
      '/images/crest/mid/oemb09.png',
      '/images/crest/mid/obrd09.png',
      '/images/crest/mid/oshd09.png',
    ]);
    // The retired color tints the field; the offered colors tint the rest as before.
    expect(tintOf(crest.querySelector('[data-layer="field"]'))).toBe('#1a7070');
    expect(tintOf(crest.querySelector('[data-layer="pattern"]'))).toBe('#d4af37');
    expect(tintOf(crest.querySelector('[data-layer="emblem"]'))).toBe('#14213d');
    expect(crest).toHaveAttribute(
      'aria-label',
      "Your stable's crest: a Midnight Navy Old star on a Old teal Old oval with a Gold border, split old split"
    );
    const cloth = screen.getByTestId('stable-banner').querySelector('.stable-banner__cloth');
    expect(layerNames(cloth as HTMLElement)).toEqual(['cloth', 'trim']);
    expect(tintOf((cloth as HTMLElement).querySelector('[data-layer="cloth"]'))).toBe('#1a7070');
    expect(tintOf((cloth as HTMLElement).querySelector('[data-layer="trim"]'))).toBe('#d4af37');
  });

  it('shows each retired option she holds as chosen, in its own field only', async () => {
    serveReady({ crest: retiredCrest });
    renderWith(<CrestWorkshopPage />);
    const group = async (name: string) => within(await screen.findByRole('radiogroup', { name }));
    for (const [name, label] of [
      ['Crest shape', 'Old oval'],
      ['Split', 'Old split'],
      ['Emblem', 'Old star'],
      ['Crest color', 'Old teal'],
      ['Banner shape', 'Old pennant'],
    ] as const) {
      expect((await group(name)).getByRole('radio', { name: new RegExp(label) })).toHaveAttribute(
        'aria-checked',
        'true'
      );
    }
    // The retired crest color is not offered as a border or text color.
    for (const name of ['Border color', 'Text color']) {
      expect(
        (await group(name)).queryByRole('radio', { name: /Old teal/ })
      ).not.toBeInTheDocument();
    }
    expect(document.body.textContent).not.toMatch(/shapeOld|colorOld|patternOld|emblemOld|cutOld/);
  });

  it('saves her unchanged crest, sending the eight document keys and nothing else', async () => {
    const saved = serveReady({ crest: retiredCrest });
    const user = userEvent.setup();
    renderWith(<CrestWorkshopPage />);
    const button = await screen.findByRole('button', { name: 'Raise these colors' });
    expect(button).toBeEnabled();
    expect(
      screen.queryByText("That text color won't show up on this crest")
    ).not.toBeInTheDocument();
    await user.click(button);
    await screen.findByRole('status');
    expect(saved).toEqual([
      {
        version: 1,
        shape: 'shapeOld',
        fieldPattern: 'patternOld',
        emblem: 'emblemOld',
        crestColor: 'colorOld',
        borderColor: 'colorQ2',
        textColor: 'colorQ1',
        bannerCut: 'cutOld',
      },
    ]);
  });

  it('does not offer text colors that will not show on a retired crest color', async () => {
    const own: OwnCrest = {
      crest: {
        ...retiredCrest,
        fieldPattern: 'patternQ1',
        retired: { ...retiredCrest.retired, fieldPattern: undefined },
        retiredRender: { ...retiredCrest.retiredRender, unreadableOn: { colorOld: ['colorQ3'] } },
      },
    };
    serveReady(own);
    renderWith(<CrestWorkshopPage />);
    const text = within(await screen.findByRole('radiogroup', { name: 'Text color' }));
    expect(text.getByRole('radio', { name: /Ivory/ })).toHaveAttribute('aria-disabled', 'true');
    expect(text.getByRole('radio', { name: /Ivory/ })).toHaveTextContent(
      "Won't show on this crest"
    );
    expect(text.getByRole('radio', { name: /Gold/ })).not.toHaveAttribute('aria-disabled');
    expect(screen.getByRole('button', { name: 'Raise these colors' })).toBeEnabled();
  });

  it('keeps a retired text color chosen, judges it with the server data, and moves off it when it stops showing', async () => {
    const own: OwnCrest = {
      crest: {
        ...storedCrest,
        textColor: 'colorOld',
        retired: { textColor: { label: 'Old white', swatch: '#ffffff' } },
        // The server's own answer: white text does not show on gold.
        retiredRender: { unreadableOn: { colorQ2: ['colorOld'] } },
      },
    };
    const saved = serveReady(own);
    const user = userEvent.setup();
    renderWith(<CrestWorkshopPage />);
    const text = within(await screen.findByRole('radiogroup', { name: 'Text color' }));
    expect(text.getByRole('radio', { name: /Old white/ })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('button', { name: 'Raise these colors' })).toBeEnabled();
    // The retired text color is not offered as a crest or border color.
    expect(
      within(screen.getByRole('radiogroup', { name: 'Crest color' })).queryByRole('radio', {
        name: /Old white/,
      })
    ).not.toBeInTheDocument();

    await user.click(
      within(screen.getByRole('radiogroup', { name: 'Crest color' })).getByRole('radio', {
        name: 'Gold',
      })
    );
    expect(text.getByRole('radio', { name: /Old white/ })).toHaveAttribute('aria-disabled', 'true');
    expect(text.getByRole('radio', { name: /Midnight Navy/ })).toHaveAttribute(
      'aria-checked',
      'true'
    );
    await user.click(screen.getByRole('button', { name: 'Raise these colors' }));
    await screen.findByRole('status');
    expect(saved[0]).toMatchObject({ crestColor: 'colorQ2', textColor: 'colorQ1' });
  });
});

describe('crest workshop: a save under way', () => {
  it('locks the choices until the answer arrives, then says saved of the crest that was sent', async () => {
    const saved = serveReady();
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.put(`${base}/api/v1/crest`, async ({ request }) => {
        const body = await request.json();
        saved.push(body);
        await gate;
        return HttpResponse.json({ success: true, message: 'Crest saved', data: { crest: body } });
      })
    );
    const user = userEvent.setup();
    renderWith(<CrestWorkshopPage />);
    await user.click(await screen.findByRole('button', { name: 'Raise these colors' }));
    await screen.findByRole('button', { name: 'Saving...' });

    // While it is sent she cannot change what is shown, so nothing else can be called saved.
    await user.click(screen.getByRole('radio', { name: 'Oval' }));
    expect(screen.getByRole('radio', { name: 'Classic shield' })).toHaveAttribute(
      'aria-checked',
      'true'
    );
    expect(screen.getByRole('radio', { name: 'Oval' })).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByRole('button', { name: 'Try another' })).toBeDisabled();

    release();
    expect(await screen.findByRole('status')).toHaveTextContent('Your colors are raised.');
    expect(saved).toEqual([storedCrest]);
    expect(screen.getByRole('radio', { name: 'Classic shield' })).toHaveAttribute(
      'aria-checked',
      'true'
    );

    // Changing the shown crest afterwards takes the "saved" message back.
    await user.click(screen.getByRole('radio', { name: 'Oval' }));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});
