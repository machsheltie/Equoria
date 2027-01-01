/**
 * The Parade entry flow in the Competition Arena (Equoria-6y89o).
 *
 * ParadeShowsPanel lists the open Parades with their fee; "Choose a horse"
 * opens ParadeEntryDialog, which lists every horse with the server's verdict
 * from GET /competition/show/:showId/entry-options (the entry transaction's own
 * rules), shows the chosen horse's rider and groom (Q-DESK-549, P-27c), dresses
 * it with up to four different decorations through the inventory routes
 * (Q-DESK-486: Glitter Spray takes one of the four places), and enters it with
 * one click on a button that carries the fee (owner 2026-10-26). A refusal
 * reads in words; a horse already entered cannot be entered again.
 *
 * Real components and React Query hooks; the network boundary is MSW on the
 * real route shapes.
 */

import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, within, waitFor, fireEvent } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { server } from '@/test/msw/server';
import { MockAuthProvider } from '@/test/utils';
import ParadeEntryDialog from '../ParadeEntryDialog';
import ParadeShowsPanel from '../ParadeShowsPanel';

const showId = 31;
const optionsRoute = `*/api/v1/competition/show/${showId}/entry-options`;

type Horse = Record<string, unknown>;

const parade = {
  id: showId,
  name: 'Lantern Night Parade',
  showType: 'parade',
  discipline: 'Parade',
  entryFee: 250,
  closeDate: '2026-12-27T17:00:00.000Z',
  status: 'open',
  entryOpen: true,
  heldBy: 'game',
  decorationPlaces: 4,
};

const starlight: Horse = {
  horseId: 7,
  name: 'Starlight',
  alreadyEntered: false,
  eligible: true,
  code: null,
  reason: null,
  rider: { id: 70, name: 'Mara Quill' },
  groom: { id: 71, name: 'Tobin Reed' },
  decorations: [],
  glitterSprayOnRunNight: false,
};
const comet: Horse = {
  horseId: 8,
  name: 'Comet',
  alreadyEntered: false,
  eligible: false,
  code: 'riderRequired',
  reason: 'This horse needs an assigned rider to enter.',
  rider: null,
  groom: { id: 72, name: 'Ada Fenn' },
  decorations: [],
  glitterSprayOnRunNight: false,
};
const willow: Horse = {
  horseId: 9,
  name: 'Willow',
  alreadyEntered: true,
  eligible: false,
  code: 'alreadyEntered',
  reason: 'This horse is already entered in this show.',
  rider: { id: 73, name: 'Lio Brand' },
  groom: null,
  decorations: [],
  glitterSprayOnRunNight: false,
};

function invRecord(id: string, itemId: string, name: string, equippedToHorseId: number | null) {
  return { id, itemId, category: 'decorative', name, quantity: 1, equippedToHorseId };
}

interface Calls {
  enter: unknown[];
  equip: unknown[];
  unequip: unknown[];
  spray: unknown[];
}

/** Stub the dialog's reads and writes; returns the bodies each write received. */
function stubParade({
  show = parade,
  horses = [starlight, comet, willow],
  inventory = [] as ReturnType<typeof invRecord>[],
  enterResponse = () =>
    HttpResponse.json({
      success: true,
      data: { entryId: 1, horseId: 7, showId, entryFee: 250 },
    }) as Response,
  equipResponse = () => HttpResponse.json({ success: true, data: { items: [] } }) as Response,
}: {
  show?: Record<string, unknown>;
  horses?: Horse[];
  inventory?: ReturnType<typeof invRecord>[];
  enterResponse?: () => Response | Promise<Response>;
  equipResponse?: () => Response;
} = {}): Calls {
  const calls: Calls = { enter: [], equip: [], unequip: [], spray: [] };
  server.use(
    http.get(optionsRoute, () => HttpResponse.json({ success: true, data: { show, horses } })),
    http.get('*/api/v1/inventory', () =>
      HttpResponse.json({ success: true, data: { items: inventory, total: inventory.length } })
    ),
    http.post('*/api/v1/competition/enter', async ({ request }) => {
      calls.enter.push(await request.json());
      return enterResponse();
    }),
    http.post('*/api/v1/inventory/equip', async ({ request }) => {
      calls.equip.push(await request.json());
      return equipResponse();
    }),
    http.post('*/api/v1/inventory/unequip', async ({ request }) => {
      calls.unequip.push(await request.json());
      return HttpResponse.json({ success: true, data: { items: [] } });
    }),
    http.post('*/api/v1/inventory/apply-glitter-spray', async ({ request }) => {
      calls.spray.push(await request.json());
      return HttpResponse.json({ success: true, data: {} });
    })
  );
  return calls;
}

function renderWithProviders(ui: React.ReactElement) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <MockAuthProvider>{ui}</MockAuthProvider>
    </QueryClientProvider>
  );
}

const renderDialog = () =>
  renderWithProviders(<ParadeEntryDialog showId={showId} onClose={() => {}} />);

const radioOf = (horseId: number) =>
  within(screen.getByTestId(`parade-horse-${horseId}`)).getByRole('radio');

describe('ParadeEntryDialog: which horse can go (server verdicts)', () => {
  it('lists every horse with its verdict; a horse that cannot go says why and cannot be picked', async () => {
    stubParade();
    renderDialog();

    const ready = await screen.findByTestId('parade-horse-7');
    expect(ready).toHaveTextContent('Starlight');
    expect(ready).toHaveTextContent('Ready');
    expect(radioOf(7)).toBeEnabled();
    // The first horse that can go is chosen.
    expect(radioOf(7)).toBeChecked();

    const refused = screen.getByTestId('parade-horse-8');
    expect(refused).toHaveTextContent('This horse needs an assigned rider to enter.');
    expect(radioOf(8)).toBeDisabled();

    const entered = screen.getByTestId('parade-horse-9');
    expect(entered).toHaveTextContent('Already entered');
    expect(radioOf(9)).toBeDisabled();
  });

  it("shows who holds the Parade, when entries close, and the chosen horse's rider and groom", async () => {
    stubParade();
    renderDialog();

    const turnout = await screen.findByRole('region', { name: "Starlight's turnout" });
    expect(turnout).toHaveTextContent('Ridden by Mara Quill');
    expect(turnout).toHaveTextContent('Groomed by Tobin Reed');
    expect(
      screen.getByText(/Held by the game's monthly event · Entries close/)
    ).toBeInTheDocument();
  });

  it('a club Parade says it is held by a club', async () => {
    stubParade({ show: { ...parade, heldBy: 'club' } });
    renderDialog();
    expect(await screen.findByText(/Held by a club · Entries close/)).toBeInTheDocument();
  });

  // Equoria-hmm14.4 (Q-DESK-981 A).
  it('says what the top three take home from a theme Parade', async () => {
    stubParade({
      show: { ...parade, themeMaterial: { name: 'Snowflake Lace', pieces: [3, 2, 1] } },
    });
    renderDialog();
    expect(
      await screen.findByText(
        'First place takes home three pieces of Snowflake Lace, second two, third one.'
      )
    ).toBeInTheDocument();
  });

  it('says nothing about a material for a Parade that gives none', async () => {
    stubParade({ show: { ...parade, heldBy: 'club' } });
    renderDialog();
    await screen.findByTestId('parade-horse-7');
    expect(screen.queryByText(/takes home/)).not.toBeInTheDocument();
  });

  it('with no horse that can go, the Enter button stays off', async () => {
    stubParade({ horses: [comet, willow] });
    renderDialog();
    await screen.findByTestId('parade-horse-8');
    expect(screen.queryByRole('radio', { checked: true })).not.toBeInTheDocument();
    expect(screen.getByTestId('parade-enter')).toBeDisabled();
  });

  it('once entries have closed, the Enter button stays off', async () => {
    stubParade({ show: { ...parade, entryOpen: false } });
    renderDialog();
    await screen.findByTestId('parade-horse-7');
    expect(screen.getByTestId('parade-enter')).toBeDisabled();
  });
});

describe('ParadeEntryDialog: entering (fee on the button, one entry)', () => {
  it('the Enter button carries the fee; a free Parade says so', async () => {
    stubParade();
    const { unmount } = renderDialog();
    expect(await screen.findByTestId('parade-enter')).toHaveTextContent('Enter for 250 EQ');
    unmount();

    stubParade({ show: { ...parade, entryFee: 0 } });
    renderDialog();
    expect(await screen.findByTestId('parade-enter')).toHaveTextContent('Enter for free');
  });

  it('one click posts one entry for the chosen horse and shows it entered; the button cannot fire again', async () => {
    let release: () => void = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const calls = stubParade({
      enterResponse: async () => {
        await held;
        return HttpResponse.json({
          success: true,
          data: { entryId: 1, horseId: 7, showId, entryFee: 250 },
        }) as Response;
      },
    });
    renderDialog();

    const button = await screen.findByTestId('parade-enter');
    fireEvent.click(button);
    // While the entry is in flight the button is off, so a second click sends nothing.
    await waitFor(() => expect(screen.getByTestId('parade-enter')).toBeDisabled());
    fireEvent.click(screen.getByTestId('parade-enter'));
    release();

    const entered = await screen.findByTestId('parade-entered');
    expect(entered).toHaveTextContent('Starlight is on the list for Lantern Night Parade');
    expect(calls.enter).toEqual([{ horseId: 7, showId }]);
    expect(screen.queryByTestId('parade-enter')).not.toBeInTheDocument();
    // The footer's "Not now" becomes "Close" (the dialog's own X is also named Close).
    expect(screen.queryByRole('button', { name: 'Not now' })).not.toBeInTheDocument();
    expect(
      screen.getAllByRole('button', { name: 'Close' }).some((b) => b.textContent === 'Close')
    ).toBe(true);
  });

  it('enters the horse the player picks, not the first one', async () => {
    const second = { ...starlight, horseId: 10, name: 'Moonbeam' };
    const calls = stubParade({ horses: [starlight, second] });
    renderDialog();

    await screen.findByTestId('parade-horse-10');
    fireEvent.click(radioOf(10));
    expect(await screen.findByRole('region', { name: "Moonbeam's turnout" })).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('parade-enter'));

    await screen.findByTestId('parade-entered');
    expect(calls.enter).toEqual([{ horseId: 10, showId }]);
  });

  it.each([
    [409, 'alreadyEntered', 'That horse is already on this Parade list.'],
    [402, 'insufficientFunds', "You don't have enough EQ for this entry fee."],
    [409, 'showNotOpen', 'This Parade is no longer taking entries.'],
    [400, 'riderRequired', 'A Parade horse needs its rider. Assign a rider to this horse first.'],
    [400, 'groomRequired', 'A Parade horse needs a groom who is assigned and paid.'],
  ])(
    'a %s %s refusal reads in words and leaves the horse unentered',
    async (status, code, text) => {
      stubParade({
        enterResponse: () =>
          HttpResponse.json(
            { success: false, code, message: 'refused' },
            { status: status as number }
          ) as Response,
      });
      renderDialog();

      fireEvent.click(await screen.findByTestId('parade-enter'));

      expect(await screen.findByRole('alert')).toHaveTextContent(text);
      expect(screen.queryByTestId('parade-entered')).not.toBeInTheDocument();
      expect(screen.getByTestId('parade-enter')).toBeEnabled();
    }
  );
});

describe('ParadeEntryDialog: decorations (four places, Glitter Spray takes one)', () => {
  const wearing = {
    ...starlight,
    decorations: [
      { itemId: 'show-ribbon', name: 'Show Ribbon' },
      { itemId: 'floral-browband', name: 'Floral Browband' },
    ],
  };
  const inventory = [
    invRecord('inv-ribbon', 'show-ribbon', 'Show Ribbon', 7),
    invRecord('inv-browband', 'floral-browband', 'Floral Browband', 7),
    invRecord('inv-blanket', 'parade-blanket', 'Parade Blanket', null),
    invRecord('inv-wrap', 'braided-mane-wrap', 'Braided Mane Wrap', null),
    invRecord('inv-spray', 'glitter-spray', 'Glitter Spray', null),
    // A second ribbon is not offered: the horse already wears one (all different).
    invRecord('inv-ribbon-2', 'show-ribbon', 'Show Ribbon', null),
  ];

  it('shows what the horse wears, the places used, and the owned spares to put on', async () => {
    stubParade({ horses: [wearing], inventory });
    renderDialog();

    const worn = await screen.findByTestId('parade-worn');
    expect(worn).toHaveTextContent('Show Ribbon');
    expect(worn).toHaveTextContent('Floral Browband');
    expect(worn).toHaveTextContent('No Glitter Spray on parade night');
    expect(screen.getByText('2 of 4 places')).toBeInTheDocument();

    const spares = await screen.findByRole('list', { name: 'Decorations you own' });
    expect(
      within(spares)
        .getAllByRole('listitem')
        .map((li) => li.textContent)
    ).toEqual(['Parade BlanketPut on', 'Braided Mane WrapPut on']);
  });

  it('Put on, Take off and Use Glitter Spray each call their inventory route for this horse', async () => {
    const calls = stubParade({ horses: [wearing], inventory });
    renderDialog();

    const spares = await screen.findByRole('list', { name: 'Decorations you own' });
    fireEvent.click(within(spares).getAllByRole('button', { name: 'Put on' })[0]);
    await waitFor(() =>
      expect(calls.equip).toEqual([{ inventoryItemId: 'inv-blanket', horseId: 7 }])
    );

    const worn = screen.getByTestId('parade-worn');
    await waitFor(() =>
      expect(within(worn).getAllByRole('button', { name: 'Take off' })[0]).toBeEnabled()
    );
    fireEvent.click(within(worn).getAllByRole('button', { name: 'Take off' })[0]);
    await waitFor(() => expect(calls.unequip).toEqual([{ inventoryItemId: 'inv-ribbon' }]));

    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Use Glitter Spray' })).toBeEnabled()
    );
    fireEvent.click(screen.getByRole('button', { name: 'Use Glitter Spray' }));
    await waitFor(() =>
      expect(calls.spray).toEqual([{ inventoryItemId: 'inv-spray', horseId: 7 }])
    );
  });

  it('with three decorations and a Glitter Spray week the four places are full: nothing more goes on', async () => {
    const full = {
      ...starlight,
      decorations: [
        { itemId: 'show-ribbon', name: 'Show Ribbon' },
        { itemId: 'floral-browband', name: 'Floral Browband' },
        { itemId: 'parade-blanket', name: 'Parade Blanket' },
      ],
      glitterSprayOnRunNight: true,
    };
    const calls = stubParade({
      horses: [full],
      inventory: [
        invRecord('inv-ribbon', 'show-ribbon', 'Show Ribbon', 7),
        invRecord('inv-browband', 'floral-browband', 'Floral Browband', 7),
        invRecord('inv-blanket', 'parade-blanket', 'Parade Blanket', 7),
        invRecord('inv-wrap', 'braided-mane-wrap', 'Braided Mane Wrap', null),
      ],
    });
    renderDialog();

    expect(await screen.findByText('4 of 4 places')).toBeInTheDocument();
    expect(screen.getByTestId('parade-worn')).toHaveTextContent(
      'Glitter Spray sparkles through parade night'
    );
    expect(screen.getByText('All four places are taken.')).toBeInTheDocument();
    const putOn = screen.getByRole('button', { name: 'Put on' });
    expect(putOn).toBeDisabled();
    fireEvent.click(putOn);
    expect(calls.equip).toEqual([]);
    // Taking one off is still allowed.
    expect(
      within(screen.getByTestId('parade-worn')).getAllByRole('button', { name: 'Take off' })[0]
    ).toBeEnabled();
  });

  it('a refused equip reads in words', async () => {
    stubParade({
      horses: [wearing],
      inventory,
      equipResponse: () =>
        HttpResponse.json({ success: false, message: 'conflict' }, { status: 409 }) as Response,
    });
    renderDialog();

    const spares = await screen.findByRole('list', { name: 'Decorations you own' });
    fireEvent.click(within(spares).getAllByRole('button', { name: 'Put on' })[0]);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Your stable changed while that was in flight. Reload and try again.'
    );
  });

  it('a horse with no decorations and none owned points to the Tack Shop range', async () => {
    stubParade({ horses: [starlight], inventory: [] });
    renderDialog();
    expect(
      await screen.findByText(/sold in the Tack Shop.s Decorative & Parade range/)
    ).toBeInTheDocument();
    expect(screen.getByText('0 of 4 places')).toBeInTheDocument();
  });
});

describe('ParadeEntryDialog: the decorations list is in before a paid entry', () => {
  it('while the decorations load it says so and the Enter button stays off', async () => {
    stubParade();
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.get('*/api/v1/inventory', async () => {
        await gate;
        return HttpResponse.json({ success: true, data: { items: [], total: 0 } });
      })
    );
    renderDialog();
    await screen.findByTestId('parade-horse-7');
    expect(await screen.findByTestId('parade-inventory-loading')).toBeInTheDocument();
    expect(screen.getByTestId('parade-enter')).toBeDisabled();
    expect(screen.queryByText(/sold in the Tack Shop.s Decorative & Parade range/)).toBeNull();

    release();
    await waitFor(() => expect(screen.getByTestId('parade-enter')).toBeEnabled());
    expect(screen.queryByTestId('parade-inventory-loading')).toBeNull();
  });

  it('when the decorations fail to load it says so, offers Try again and keeps Enter off until they are in', async () => {
    stubParade();
    let attempts = 0;
    server.use(
      http.get('*/api/v1/inventory', () => {
        attempts += 1;
        return attempts === 1
          ? HttpResponse.json({ success: false, message: 'down' }, { status: 500 })
          : HttpResponse.json({ success: true, data: { items: [], total: 0 } });
      })
    );
    renderDialog();
    const alert = await screen.findByTestId('parade-inventory-error');
    expect(alert).toHaveTextContent(/decorations could not be loaded/i);
    expect(screen.queryByText(/sold in the Tack Shop.s Decorative & Parade range/)).toBeNull();
    expect(screen.getByTestId('parade-enter')).toBeDisabled();

    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.getByTestId('parade-enter')).toBeEnabled());
    expect(screen.queryByTestId('parade-inventory-error')).toBeNull();
    expect(attempts).toBe(2);
  });
});

describe('ParadeShowsPanel: the Parades tab', () => {
  it('lists each open Parade with its fee and opens the entry dialog from "Choose a horse"', async () => {
    stubParade();
    server.use(
      http.get('*/api/v1/competition', () =>
        HttpResponse.json({
          success: true,
          data: [
            {
              id: showId,
              name: 'Lantern Night Parade',
              discipline: 'Parade',
              showType: 'parade',
              date: '2026-12-28T17:00:00.000Z',
              runDate: '2026-12-28T17:00:00.000Z',
              closeDate: '2026-12-27T17:00:00.000Z',
              entryFee: 250,
              prizePool: 0,
              status: 'open',
              currentEntries: 1,
            },
            {
              id: 32,
              name: 'Hollyridge Club Parade',
              discipline: 'Parade',
              showType: 'parade',
              date: '2026-12-29T17:00:00.000Z',
              entryFee: 0,
              prizePool: 0,
              status: 'open',
              currentEntries: 0,
            },
          ],
        })
      )
    );
    renderWithProviders(<ParadeShowsPanel />);

    const row = await screen.findByTestId(`parade-row-${showId}`);
    expect(row).toHaveTextContent('Lantern Night Parade');
    expect(row).toHaveTextContent('1 horse entered');
    expect(screen.getByTestId(`parade-fee-${showId}`)).toHaveTextContent(/250/);
    expect(screen.getByTestId('parade-fee-32')).toHaveTextContent(/Free/);

    fireEvent.click(screen.getByTestId(`parade-choose-${showId}`));
    expect(await screen.findByTestId('parade-entry-dialog')).toBeInTheDocument();
    expect(await screen.findByTestId('parade-enter')).toHaveTextContent('Enter for 250 EQ');
  });

  it('says so when no Parade is open', async () => {
    server.use(
      http.get('*/api/v1/competition', () => HttpResponse.json({ success: true, data: [] }))
    );
    renderWithProviders(<ParadeShowsPanel />);
    expect(await screen.findByTestId('parade-empty-state')).toBeInTheDocument();
  });
});

// Equoria-v2ims: what the window says about Glitter Spray, refusals and a finished entry.
describe('ParadeEntryDialog: Glitter Spray timing and the four places', () => {
  const spray = invRecord('inv-spray', 'glitter-spray', 'Glitter Spray', null);
  const hint = 'A spray used today wears off before parade night.';
  const three = [
    { itemId: 'show-ribbon', name: 'Show Ribbon' },
    { itemId: 'floral-browband', name: 'Floral Browband' },
    { itemId: 'parade-blanket', name: 'Parade Blanket' },
  ];

  it('says beside the button when a spray used today would wear off before parade night', async () => {
    stubParade({
      show: { ...parade, glitterSprayTodayLasts: false },
      horses: [starlight],
      inventory: [spray],
    });
    renderDialog();
    const button = await screen.findByRole('button', { name: 'Use Glitter Spray' });
    expect(button).toBeEnabled();
    expect(button).toHaveAccessibleDescription(hint);
  });

  it('gives no timing warning when a spray used today lasts until parade night', async () => {
    stubParade({
      show: { ...parade, glitterSprayTodayLasts: true },
      horses: [starlight],
      inventory: [spray],
    });
    renderDialog();
    await screen.findByRole('button', { name: 'Use Glitter Spray' });
    expect(screen.queryByText(hint)).not.toBeInTheDocument();
  });

  it("counts today's spray against Put on and another spray, and says why", async () => {
    stubParade({
      show: { ...parade, glitterSprayTodayLasts: false },
      horses: [{ ...starlight, decorations: three, glitterSprayWearsOff: true }],
      inventory: [spray, invRecord('inv-wrap', 'braided-mane-wrap', 'Braided Mane Wrap', null)],
    });
    renderDialog();

    expect(await screen.findByRole('button', { name: 'Put on' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Use Glitter Spray' })).toBeDisabled();
    expect(screen.getByText('3 of 4 places')).toBeInTheDocument();
    expect(
      screen.getByText('Its Glitter Spray wears off before parade night.')
    ).toBeInTheDocument();
    expect(
      screen.getByText('No more can go on for now: its Glitter Spray holds a place while it lasts.')
    ).toBeInTheDocument();
    expect(screen.queryByText(hint)).not.toBeInTheDocument();
  });

  it("leaves Put on open while today's spray still leaves a place free", async () => {
    stubParade({
      horses: [{ ...starlight, decorations: three.slice(0, 2), glitterSprayWearsOff: true }],
      inventory: [invRecord('inv-wrap', 'braided-mane-wrap', 'Braided Mane Wrap', null)],
    });
    renderDialog();
    expect(await screen.findByRole('button', { name: 'Put on' })).toBeEnabled();
    expect(screen.queryByText(/No more can go on/)).not.toBeInTheDocument();
  });
});

describe('ParadeEntryDialog: a refused change says which rule refused it', () => {
  const refused = (code: string) => () =>
    HttpResponse.json(
      { success: false, code, message: 'server words' },
      { status: 400 }
    ) as Response;

  it.each([
    ['paradePlacesFull', 'A horse wears at most four Parade items. Take one off first.'],
    [
      'paradePlacesFullGlitter',
      'A horse wears at most four Parade items, and its Glitter Spray holds one of the places while it lasts. Take one off first.',
    ],
    [
      'paradeDesignWorn',
      'This horse already wears that Parade item. A horse wears each design only once.',
    ],
    ['glitterSprayNotWorn', 'Glitter Spray is used on a horse, not worn.'],
  ])('Put on refused as %s', async (code, text) => {
    stubParade({
      horses: [starlight],
      inventory: [invRecord('inv-wrap', 'braided-mane-wrap', 'Braided Mane Wrap', null)],
      equipResponse: refused(code),
    });
    renderDialog();
    fireEvent.click(await screen.findByRole('button', { name: 'Put on' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(text);
  });

  it.each([
    [
      'glitterSprayStillOn',
      'This horse is still glittering. Glitter Spray can be used again when its week ends.',
    ],
    [
      'glitterSprayPlacesFull',
      'This horse already wears four Parade items. Take one off before using Glitter Spray.',
    ],
  ])('Use Glitter Spray refused as %s', async (code, text) => {
    stubParade({
      horses: [starlight],
      inventory: [invRecord('inv-spray', 'glitter-spray', 'Glitter Spray', null)],
    });
    server.use(http.post('*/api/v1/inventory/apply-glitter-spray', refused(code)));
    renderDialog();
    fireEvent.click(await screen.findByRole('button', { name: 'Use Glitter Spray' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(text);
  });
});

describe('ParadeEntryDialog: after a successful entry, a failed re-read is not an error', () => {
  it('shows no alert when the horses cannot be read again', async () => {
    stubParade();
    let reads = 0;
    server.use(
      http.get(optionsRoute, () => {
        reads += 1;
        return reads === 1
          ? HttpResponse.json({ success: true, data: { show: parade, horses: [starlight] } })
          : HttpResponse.json({ success: false, message: 'down' }, { status: 500 });
      })
    );
    renderDialog();
    fireEvent.click(await screen.findByTestId('parade-enter'));
    await screen.findByTestId('parade-entered');
    await waitFor(() => expect(reads).toBe(2));
    // Let the failed read reach the screen.
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows no alert when the profile cannot be read again', async () => {
    stubParade();
    let asked = 0;
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MockAuthProvider
          value={{
            refetchProfile: () => {
              asked += 1;
              return Promise.reject(new Error('profile down'));
            },
          }}
        >
          <ParadeEntryDialog showId={showId} onClose={() => {}} />
        </MockAuthProvider>
      </QueryClientProvider>
    );
    fireEvent.click(await screen.findByTestId('parade-enter'));
    await screen.findByTestId('parade-entered');
    await waitFor(() => expect(asked).toBe(1));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('ParadeEntryDialog: after a refusal the horses are read again', () => {
  const groomWords = 'A Parade horse needs a groom who is assigned and paid.';
  const moonbeam = { ...starlight, horseId: 10, name: 'Moonbeam' };
  const unpaid = {
    ...starlight,
    eligible: false,
    code: 'groomRequired',
    reason: 'A Parade horse needs a groom. Assign a groom to this horse before entering.',
    groom: null,
  };

  /** The first read gives `before`; each later one gives `after`, or fails without it. */
  function readsChange(before: Horse[], after?: Horse[]) {
    const reads = { count: 0 };
    server.use(
      http.get(optionsRoute, () => {
        reads.count += 1;
        const horses = reads.count === 1 ? before : after;
        return horses
          ? HttpResponse.json({ success: true, data: { show: parade, horses } })
          : HttpResponse.json({ success: false, message: 'down' }, { status: 500 });
      })
    );
    return reads;
  }

  const settle = () => new Promise((resolve) => setTimeout(resolve, 50));
  const refusal = (code: string) =>
    HttpResponse.json(
      { success: false, code, message: 'server words' },
      { status: 400 }
    ) as Response;

  it('a refused entry reads once more and stays on the chosen horse', async () => {
    stubParade({ enterResponse: () => refusal('groomRequired') });
    const reads = readsChange([starlight, moonbeam], [unpaid, moonbeam]);
    renderDialog();
    fireEvent.click(await screen.findByTestId('parade-enter'));

    await waitFor(() =>
      expect(screen.getByTestId('parade-horse-7')).not.toHaveTextContent('Ready')
    );
    await settle();
    expect(reads.count).toBe(2);
    expect(radioOf(7)).toBeChecked();
    const turnout = screen.getByRole('region', { name: "Starlight's turnout" });
    expect(turnout).toHaveTextContent('Groomed by no groom yet');
    expect(screen.getByRole('alert')).toHaveTextContent(groomWords);
    expect(screen.getByTestId('parade-enter')).toBeDisabled();
  });

  it('a refusal for an unpaid groom says in the row, the line and the box who to pay (Equoria-rot84)', async () => {
    const payWords =
      "Tobin Reed cannot work: this week's fee or an older one is owed. " +
      'They work again once every owed week is paid. Press Pay Groom on the Staff page.';
    const owed = { ...unpaid, reason: payWords, groom: { id: 71, name: 'Tobin Reed' } };
    stubParade({ enterResponse: () => refusal('groomRequired') });
    readsChange([starlight, moonbeam], [owed, moonbeam]);
    renderDialog();
    fireEvent.click(await screen.findByTestId('parade-enter'));

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(payWords));
    expect(screen.getByTestId('parade-horse-7')).toHaveTextContent(payWords);
    expect(screen.getByRole('region', { name: "Starlight's turnout" })).toHaveTextContent(
      'Groomed by Tobin Reed'
    );
    expect(screen.queryByText(groomWords)).not.toBeInTheDocument();
  });

  it.each([
    ['Put on', '*/api/v1/inventory/equip', 'paradePlacesFull', 'Take one off first.'],
    [
      'Use Glitter Spray',
      '*/api/v1/inventory/apply-glitter-spray',
      'glitterSprayPlacesFull',
      'Take one off before using Glitter Spray.',
    ],
  ])('a refused %s reads once more and shows what the horse wears now', async (...row) => {
    const [button, route, code, words] = row;
    stubParade({
      inventory: [
        invRecord('inv-wrap', 'braided-mane-wrap', 'Braided Mane Wrap', null),
        invRecord('inv-spray', 'glitter-spray', 'Glitter Spray', null),
      ],
    });
    server.use(http.post(route, () => refusal(code)));
    const wearing = { ...starlight, decorations: [{ itemId: 'show-ribbon', name: 'Show Ribbon' }] };
    const reads = readsChange([starlight], [wearing]);
    renderDialog();
    fireEvent.click(await screen.findByRole('button', { name: button }));

    expect(await screen.findByText('1 of 4 places')).toBeInTheDocument();
    await settle();
    expect(reads.count).toBe(2);
    expect(screen.getByRole('alert')).toHaveTextContent(words);
  });

  it('a failed re-read leaves the refusal sentence on screen', async () => {
    stubParade({ enterResponse: () => refusal('groomRequired') });
    const reads = readsChange([starlight]);
    renderDialog();
    fireEvent.click(await screen.findByTestId('parade-enter'));

    expect(await screen.findByText(/Couldn't read your horses/)).toBeInTheDocument();
    await settle();
    expect(reads.count).toBe(2);
    expect(screen.getByText(groomWords)).toBeInTheDocument();
    expect(radioOf(7)).toBeChecked();
  });
});
