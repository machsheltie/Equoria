/**
 * The program of Qualifiers and Championships in the Arena (Equoria-3siaj.6): what a player reads
 * in each of its states. Real component and hook; only the network is stubbed.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, delay, http } from 'msw';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

import { MockAuthProvider } from '@/test/utils';
import { server } from '@/test/msw/server';
import type { MajorEvent, MajorEventWeek, MajorEvents } from '@/lib/api/majorEvents';
import { useSetActiveCustomBarn } from '@/hooks/api/useCustomBarns';
import MajorEventsPanel from '../MajorEventsPanel';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const url = `${base}/api/v1/competition/major-events`;
const horses = [
  { id: 1, name: 'Moonflower' },
  { id: 2, name: 'Juniper' },
];

const riddenPrize = 'All the entry fees go to the placed horses, shared 50, 30 and 20.';
const event = (showId: number, data: Partial<MajorEvent> = {}): MajorEvent => ({
  showId,
  name: 'Dressage Championship, week of February 1, 2027',
  kind: 'Championship',
  rank: 'Accomplished',
  requirement: 'For horses with the Prestige rank Accomplished in Dressage.',
  entryFee: 250,
  prizeNote: riddenPrize,
  levelMin: 1,
  levelMax: 999,
  entries: 12,
  enteredHorses: [],
  horsesWithRank: 0,
  rankedHorseIds: [],
  rankedElsewhere: 0,
  ...data,
});
const qualifier = (showId: number, data: Partial<MajorEvent> = {}) =>
  event(showId, { kind: 'Qualifier', rank: 'Recognized', entryFee: 100, entries: 1, ...data });

/** Closes Monday, February 8, 2027 at 0:45 Eastern and runs that night. */
const week = (data: Partial<MajorEventWeek> = {}): MajorEventWeek => ({
  closesAt: '2027-02-08T05:45:00.000Z',
  runsOn: '2027-02-08T05:00:00.000Z',
  entriesOpen: true,
  lines: [
    { competition: 'Dressage', showType: 'ridden', events: [qualifier(10), event(11)] },
    {
      competition: 'Conformation',
      showType: 'conformation',
      events: [
        event(12, {
          name: 'Conformation Championship, week of February 1, 2027',
          requirement: 'For horses with the Prestige rank Accomplished in Conformation.',
          prizeNote: "Each age class shares its own horses' entry fees, 50, 30 and 20.",
        }),
      ],
    },
  ],
  ...data,
});
const next = (data = {}) => ({
  kind: 'Qualifier',
  rank: 'Recognized',
  entryFee: 100,
  opensOn: '2027-02-08T05:00:00.000Z',
  opensOvernight: false,
  ...data,
});

function show(answer: Partial<MajorEvents>) {
  server.use(
    http.get(url, () =>
      HttpResponse.json({
        success: true,
        data: { weeks: [], next: [], activeBarn: null, horses, ...answer },
      })
    )
  );
  return renderPanel();
}

const NoActiveBarn = () => {
  const setActive = useSetActiveCustomBarn();
  return <button onClick={() => setActive.mutate(null)}>No Active barn</button>;
};

function renderPanel(beside: ReactNode = null) {
  const onOpenShow = vi.fn();
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={qc}>
      <MockAuthProvider>
        <MemoryRouter>
          <MajorEventsPanel onOpenShow={onOpenShow} />
          {beside}
        </MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
  return { onOpenShow, user: userEvent.setup() };
}

const line = async (showId: number) => within(await screen.findByTestId(`major-event-${showId}`));
const intro =
  'Ordinary shows make a horse’s name. These nights make its career. Open to every level.';

describe('before a week opens', () => {
  it('names the Monday, the rank and the fee', async () => {
    show({ next: [next()] });
    expect(
      await screen.findByText('The next Qualifiers open Monday, February 8.')
    ).toBeInTheDocument();
    expect(screen.getByText(/^One in each discipline/)).toHaveTextContent(
      'One in each discipline and one in Conformation, for horses with the Prestige rank Recognized there. 100 EQ to enter.'
    );
    expect(screen.queryByText(intro)).not.toBeInTheDocument();
  });

  it('says a week that is due opens overnight', async () => {
    show({ next: [next({ opensOn: null, opensOvernight: true })] });
    expect(await screen.findByText("This week's Qualifiers open overnight.")).toBeInTheDocument();
  });
});

describe('loading', () => {
  it('says so while the program is read', () => {
    server.use(
      http.get(url, async () => {
        await delay('infinite');
        return HttpResponse.json({});
      })
    );
    renderPanel();
    expect(screen.getByRole('status', { name: /Loading the program/ })).toBeInTheDocument();
  });

  it('a failed read has its own words and Try again', async () => {
    let reads = 0;
    server.use(
      http.get(url, () => {
        reads += 1;
        return reads === 1
          ? HttpResponse.json({ success: false, message: 'RAW-SERVER-TEXT' }, { status: 500 })
          : HttpResponse.json({
              success: true,
              data: { weeks: [week()], next: [], activeBarn: null, horses },
            });
      })
    );
    const { user } = renderPanel();
    expect(
      await screen.findByText("Couldn't load the Qualifiers and Championships.")
    ).toBeInTheDocument();
    expect(screen.queryByText(/RAW-SERVER-TEXT/)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { name: 'Dressage' })).toBeInTheDocument();
  });
});

describe('a week that takes entries', () => {
  it('is headed by the night to enter by, with the intro once', async () => {
    show({ weeks: [week()], next: [next({ opensOn: '2027-02-08T05:00:00.000Z' })] });
    expect(
      await screen.findByRole('heading', {
        name: /^Enter by Sunday night, February\s7, before midnight Eastern\.$/,
      })
    ).toBeInTheDocument();
    expect(
      screen.getByText('The shows run overnight, into Monday, February 8.')
    ).toBeInTheDocument();
    expect(screen.getAllByText(intro)).toHaveLength(1);
    expect(screen.queryByText(/The next Qualifiers/)).not.toBeInTheDocument();
  });

  it('names the hour when closing was moved to another day than the run', async () => {
    show({
      weeks: [week({ closesAt: '2027-02-08T19:00:00.000Z', runsOn: '2027-02-09T05:00:00.000Z' })],
    });
    expect(
      await screen.findByRole('heading', {
        name: /^Enter by Monday, February\s8, 2:00\sPM Eastern\.$/,
      })
    ).toBeInTheDocument();
    expect(
      screen.getByText('The shows run overnight, into Tuesday, February 9.')
    ).toBeInTheDocument();
  });

  it('gives each event its rank, fee and field, and says how many horses hold the rank', async () => {
    const lines = [
      {
        competition: 'Dressage',
        showType: 'ridden' as const,
        events: [
          qualifier(10, { horsesWithRank: 1 }),
          event(11, { horsesWithRank: 3 }),
          event(13, { kind: 'Prestige Invitational', rank: 'Distinguished', entryFee: 500 }),
        ],
      },
    ];
    show({ weeks: [week({ lines })] });
    const championship = await line(11);
    for (const words of [
      'Championship',
      'Prestige rank Accomplished',
      '250 EQ',
      '12 horses entered',
      '3 of your horses hold this rank',
    ]) {
      expect(championship.getByText(words)).toBeInTheDocument();
    }
    expect(championship.getByRole('button')).toHaveTextContent('Choose a horse');
    const first = await line(10);
    expect(first.getByText('1 of your horses holds this rank')).toBeInTheDocument();
    expect(first.getByText('1 horse entered')).toBeInTheDocument();
    const invitational = await line(13);
    expect(invitational.getByRole('button')).toHaveTextContent('Look closer');
    expect(
      screen.getAllByText('Where a show says Look closer, none of your horses has its rank yet.')
    ).toHaveLength(1);
  });

  it('says once that no horse is ready, not on every line', async () => {
    show({ weeks: [week()] });
    expect(
      await screen.findByText('None of your horses has a rank these shows ask for yet.')
    ).toBeInTheDocument();
    expect(screen.queryByText(/^Where a show says/)).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /^Look closer at the/ })).toHaveLength(3);
  });

  it('names the horses the player entered and keeps the button', async () => {
    const lines = [
      {
        competition: 'Dressage',
        showType: 'ridden' as const,
        events: [event(11, { enteredHorses: ['Moonflower', 'Juniper'], horsesWithRank: 3 })],
      },
    ];
    show({ weeks: [week({ lines })] });
    const entered = await line(11);
    expect(entered.getByText('Entered: Moonflower, Juniper.')).toBeInTheDocument();
    expect(entered.getByRole('button')).toHaveTextContent('Choose a horse');
  });

  it('hands a ridden event to the entry window with its words', async () => {
    const { onOpenShow, user } = show({ weeks: [week()] });
    await user.click((await line(11)).getByRole('button'));
    expect(onOpenShow).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 11,
        name: 'Dressage Championship, week of February 1, 2027',
        discipline: 'Dressage',
        date: '2027-02-08T05:00:00.000Z',
        entryFee: 250,
        currentEntries: 12,
        requirement: 'For horses with the Prestige rank Accomplished in Dressage.',
        prizeNote: riddenPrize,
      })
    );
  });
});

describe('while a barn is Active', () => {
  const activeBarn = 'Youngsters';
  const dressage = (...events: MajorEvent[]) => [
    week({ lines: [{ competition: 'Dressage', showType: 'ridden', events }] }),
  ];

  it('does not say that no horse has the rank when one outside the barn does', async () => {
    show({ activeBarn, weeks: dressage(qualifier(10), event(11, { rankedElsewhere: 1 })) });
    expect(
      await screen.findByText(
        'No horse in Youngsters, your Active barn, has a rank these shows ask for yet, but another of your horses does.'
      )
    ).toBeInTheDocument();
    expect(screen.queryByText(/none of your horses/i)).not.toBeInTheDocument();
  });

  it('speaks of the barn when some shows can be entered from it', async () => {
    show({
      activeBarn,
      weeks: dressage(
        qualifier(10, { horsesWithRank: 1, rankedHorseIds: [1], rankedElsewhere: 2 }),
        event(11, { rankedElsewhere: 2 })
      ),
    });
    expect((await line(10)).getByText('1 horse in Youngsters holds this rank')).toBeInTheDocument();
    expect(
      screen.getByText(
        'Where a show says Look closer, no horse in Youngsters, your Active barn, has its rank yet.'
      )
    ).toBeInTheDocument();
    expect(screen.queryByText(/of your horses/i)).not.toBeInTheDocument();
  });

  it('keeps the plain words when no ranked horse stands elsewhere', async () => {
    show({ activeBarn, weeks: [week()] });
    expect(
      await screen.findByText('None of your horses has a rank these shows ask for yet.')
    ).toBeInTheDocument();
  });

  it('reads the program again after another barn is made Active', async () => {
    let made = false;
    server.use(
      http.delete(`${base}/api/v1/custom-barns/active`, () => {
        made = true;
        return HttpResponse.json({ success: true, data: null });
      }),
      http.get(url, () =>
        HttpResponse.json({
          success: true,
          data: {
            weeks: dressage(made ? event(11, { horsesWithRank: 1 }) : event(11)),
            next: [],
            activeBarn: made ? null : activeBarn,
            horses,
          },
        })
      )
    );
    const { user } = renderPanel(<NoActiveBarn />);
    expect((await line(11)).getByRole('button')).toHaveTextContent('Look closer');
    await user.click(screen.getByRole('button', { name: 'No Active barn' }));
    expect(await screen.findByText('1 of your horses holds this rank')).toBeInTheDocument();
  });
});

describe('a week whose entries have closed', () => {
  it('keeps its lines and the entered horses, with no buttons, above the new week', async () => {
    const closed = week({
      closesAt: '2027-02-01T05:45:00.000Z',
      runsOn: '2027-02-01T05:00:00.000Z',
      entriesOpen: false,
      lines: [
        {
          competition: 'Reining',
          showType: 'ridden',
          events: [event(20, { enteredHorses: ['Juniper'] })],
        },
      ],
    });
    show({ weeks: [closed, week()] });
    const [first, second] = await screen.findAllByTestId('major-events-week');
    expect(
      within(first).getByRole('heading', {
        name: 'Entries have closed. The shows run overnight.',
      })
    ).toBeInTheDocument();
    expect(within(first).getByText('Entered: Juniper.')).toBeInTheDocument();
    expect(within(first).queryByRole('button')).not.toBeInTheDocument();
    expect(within(first).queryByText(/none of your horses/i)).not.toBeInTheDocument();
    expect(within(second).getAllByRole('button')).toHaveLength(3);
  });
});

describe('a week in which some entries have closed', () => {
  it('keeps the button of an event that still takes entries, and only that one', async () => {
    const lines = [
      {
        competition: 'Dressage',
        showType: 'ridden' as const,
        events: [
          qualifier(10, { entriesClosed: true, enteredHorses: ['Juniper'] }),
          event(11, { horsesWithRank: 1 }),
        ],
      },
    ];
    const { onOpenShow, user } = show({
      weeks: [week({ closesAt: '2027-02-08T05:52:00.000Z', lines })],
    });
    const closed = await line(10);
    expect(closed.getByText('Entered: Juniper.')).toBeInTheDocument();
    expect(closed.queryByRole('button')).not.toBeInTheDocument();
    // The ranks are asked for only where a horse can still be entered.
    expect(screen.queryByText(/has its rank yet|a rank these shows ask for/)).toBeNull();
    expect(
      screen.getByRole('heading', { name: /^Enter by Sunday night, February\s7, before midnight/ })
    ).toBeInTheDocument();
    expect(screen.queryByText(/^Entries have closed/)).not.toBeInTheDocument();
    await user.click((await line(11)).getByRole('button'));
    expect(onOpenShow).toHaveBeenCalledWith(expect.objectContaining({ id: 11 }));
  });
});

describe('the Conformation window', () => {
  const grooms = http.get(`${base}/api/v1/grooms/user/:userId`, () =>
    HttpResponse.json({
      success: true,
      data: [{ id: 3, name: 'Mara Quill', personality: 'gentle', starLevel: 2, isActive: true }],
    })
  );
  const eligibility = (horseId: string, reads: string[]) => {
    reads.push(horseId);
    const eligible = horseId === '2';
    return HttpResponse.json({
      success: true,
      data: {
        horseId: Number(horseId),
        eligible,
        errors: eligible ? [] : ['Moonflower has not reached the rank.'],
        warnings: [],
        ageClass: 'Mature Horses',
        groomAssigned: true,
      },
    });
  };

  async function openWindow(answer: Partial<MajorEvents> = { weeks: [week()] }) {
    const reads: string[] = [];
    server.use(
      grooms,
      http.get(`${base}/api/v1/competition/conformation/eligibility/:horseId`, ({ params }) =>
        eligibility(String(params.horseId), reads)
      )
    );
    const { user } = show(answer);
    await user.click((await line(12)).getByRole('button'));
    const dialog = within(await screen.findByTestId('conformation-entry-modal'));
    return { user, dialog, reads };
  }

  it('asks which horse first, then gives the server’s answer for it', async () => {
    const { user, dialog, reads } = await openWindow();
    expect(
      dialog.getByText('For horses with the Prestige rank Accomplished in Conformation.')
    ).toBeInTheDocument();
    expect(
      dialog.getByText("Each age class shares its own horses' entry fees, 50, 30 and 20.")
    ).toBeInTheDocument();
    const submit = dialog.getByTestId('conformation-entry-submit');
    expect(submit).toHaveTextContent('Enter for 250 EQ');
    expect(submit).toBeDisabled();
    expect(reads).toEqual([]);

    await user.selectOptions(dialog.getByLabelText('Horse'), 'Moonflower');
    expect(await dialog.findByText('Moonflower has not reached the rank.')).toBeInTheDocument();
    expect(submit).toBeDisabled();
  });

  it('puts the horses that hold the rank first, under their own heading', async () => {
    const conformation = event(12, { horsesWithRank: 1, rankedHorseIds: [2] });
    const { dialog } = await openWindow({
      weeks: [
        week({
          lines: [
            { competition: 'Conformation', showType: 'conformation', events: [conformation] },
          ],
        }),
      ],
    });
    const [ranked, others] = dialog
      .getAllByRole('group')
      .filter((group) => group.tagName === 'OPTGROUP');
    expect(ranked).toHaveAccessibleName('Holds this rank');
    expect(within(ranked).getByRole('option')).toHaveTextContent('Juniper');
    expect(others).toHaveAccessibleName('Not at this rank yet');
    expect(within(others).getByRole('option')).toHaveTextContent('Moonflower');
  });

  it('names the Active barn when it has no horse to offer', async () => {
    const { dialog } = await openWindow({
      weeks: [week()],
      activeBarn: 'Youngsters',
      horses: [],
    });
    expect(
      dialog.getByText('Your Active barn, Youngsters, has no horses to enter.')
    ).toBeInTheDocument();
  });

  it('a rank refused at the last moment is named, and the horse is judged again', async () => {
    server.use(
      http.post(`${base}/api/v1/competition/conformation/enter`, () =>
        HttpResponse.json(
          { success: false, code: 'prestigeRankRequired', message: 'RAW-SERVER-TEXT' },
          { status: 400 }
        )
      )
    );
    const { user, dialog, reads } = await openWindow();
    await user.selectOptions(dialog.getByLabelText('Horse'), 'Juniper');
    await dialog.findByText('Eligible to enter');
    await dialog.findByRole('option', { name: /Mara Quill/ });
    await user.selectOptions(dialog.getByLabelText('Groom'), '3');
    await user.click(dialog.getByTestId('conformation-entry-submit'));
    expect(
      await dialog.findByText("That horse hasn't reached the Prestige rank this show asks for.")
    ).toBeInTheDocument();
    expect(reads).toEqual(['2', '2']);
  });
});
