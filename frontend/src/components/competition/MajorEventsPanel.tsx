/**
 * MajorEventsPanel (Equoria-3siaj.6)
 *
 * The Arena's Qualifiers & Championships tab: the printed program of the season's great nights,
 * sister to the Parades program. Each week is one page of it: when to enter by, then a line for
 * each discipline and for Conformation, with the week's events on it and the player's own horses
 * named where they are entered.
 *
 * Every rank, fee and rule is the server's (majorEventsView.mjs); this file words only the dates.
 * The buttons on the lines are quiet: the gold one, with the fee on it, is in the entry window.
 * Authored CSS in styles/majorEvents.css; no utility classes.
 */

import { type JSX, useState } from 'react';
import { formatDate, formatTime } from '@/lib/formatDate';
import { gameDayIndex } from '@/lib/gameTime';
import type {
  MajorEvent,
  MajorEventLine,
  MajorEventOpening,
  MajorEventWeek,
} from '@/lib/api/majorEvents';
import type { Competition } from '@/lib/api-client';
import { useMajorEvents } from '@/hooks/api/useMajorEvents';
import ConformationEntryModal from '@/components/competition/ConformationEntryModal';
import Currency from '@/components/ui/Currency';
import { Button } from '@/components/ui/button';
import { InlineError, SectionLoading } from '@/components/ui/state';
import '@/styles/majorEvents.css';

const longDay: Intl.DateTimeFormatOptions = { weekday: 'long', month: 'long', day: 'numeric' };
const halfDayMs = 12 * 60 * 60 * 1000;

/** "Enter by Sunday night, February 7. The shows run overnight, into Monday, February 8." */
function weekWords({ closesAt, runsOn }: MajorEventWeek): { enterBy: string; run: string } {
  const run = `The shows run overnight, into ${formatDate(runsOn, longDay)}.`;
  if (gameDayIndex(closesAt) === gameDayIndex(runsOn)) {
    // Closing and running fall in one night, which players know by the evening before.
    const eve = new Date(new Date(runsOn).getTime() - halfDayMs);
    const weekday = formatDate(eve, { weekday: 'long' });
    const date = formatDate(eve, { month: 'long', day: 'numeric' });
    return { enterBy: `Enter by ${weekday} night, ${date}.`, run };
  }
  // A closing that was moved by a Time Back: name the moment itself.
  const time = formatTime(closesAt, { hour: 'numeric', minute: '2-digit' });
  return { enterBy: `Enter by ${formatDate(closesAt, longDay)}, ${time} Eastern.`, run };
}

const enteredCount = (count: number) => `${count} ${count === 1 ? 'horse' : 'horses'} entered`;

const rankedCount = (count: number) =>
  count === 1 ? '1 of your horses holds this rank' : `${count} of your horses hold this rank`;

interface EventProps {
  event: MajorEvent;
  competition: string;
  entriesOpen: boolean;
  /** The week's heading already says that no horse holds any of its ranks. */
  noneRankedSaid: boolean;
  onOpen: () => void;
}

const ProgramEvent = ({ event, competition, entriesOpen, noneRankedSaid, onOpen }: EventProps) => {
  const ranked = event.horsesWithRank > 0;
  return (
    <li
      className="major-event"
      data-ranked={ranked ? 'yes' : 'no'}
      data-testid={`major-event-${event.showId}`}
    >
      <div className="major-event__words">
        <p className="major-event__kind">
          <span className="major-event__title">{event.kind}</span>{' '}
          <span className="major-event__fee">
            <Currency amount={event.entryFee} />
          </span>
        </p>
        <p>Prestige rank {event.rank}</p>
        <p>{enteredCount(event.entries)}</p>
        {entriesOpen && ranked && (
          <p className="major-event__ranked">{rankedCount(event.horsesWithRank)}</p>
        )}
        {entriesOpen && !ranked && !noneRankedSaid && <p>None of your horses has this rank yet</p>}
      </div>
      {entriesOpen && (
        <Button
          type="button"
          variant={ranked ? 'secondary' : 'ghost'}
          className="major-event__open"
          onClick={onOpen}
          aria-label={
            ranked
              ? `Choose a horse for the ${competition} ${event.kind}`
              : `Look closer at the ${competition} ${event.kind}`
          }
        >
          {ranked ? 'Choose a horse' : 'Look closer'}
        </Button>
      )}
      {event.enteredHorses.length > 0 && (
        <p className="major-event__entered">Entered: {event.enteredHorses.join(', ')}.</p>
      )}
    </li>
  );
};

interface WeekProps {
  week: MajorEventWeek;
  onOpen: (_line: MajorEventLine, _event: MajorEvent) => void;
}

const ProgramWeek = ({ week, onOpen }: WeekProps) => {
  const { enterBy, run } = weekWords(week);
  const headingId = `major-events-${Date.parse(week.closesAt)}`;
  const noneRanked =
    week.entriesOpen &&
    week.lines.every(({ events }) => events.every((event) => event.horsesWithRank === 0));

  return (
    <section
      className="major-events__week"
      aria-labelledby={headingId}
      data-testid="major-events-week"
    >
      <header className="major-events__heading">
        <h2 id={headingId}>
          {week.entriesOpen ? enterBy : 'Entries have closed. The shows run overnight.'}
        </h2>
        {week.entriesOpen && <p>{run}</p>}
        {noneRanked && (
          <p className="major-events__none">
            None of your horses has a rank these shows ask for yet.
          </p>
        )}
      </header>
      <ul className="major-events__lines">
        {week.lines.map((line) => (
          <li
            key={line.competition}
            className="major-events__line"
            data-entered={line.events.some((event) => event.enteredHorses.length > 0)}
          >
            <h3 className="major-events__discipline">{line.competition}</h3>
            <ul className="major-events__events">
              {line.events.map((event) => (
                <ProgramEvent
                  key={event.showId}
                  event={event}
                  competition={line.competition}
                  entriesOpen={week.entriesOpen}
                  noneRankedSaid={noneRanked}
                  onOpen={() => onOpen(line, event)}
                />
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </section>
  );
};

const NextOpening = ({ opening }: { opening: MajorEventOpening }) => (
  <li>
    <p className="major-events__opening">
      {opening.opensOvernight
        ? `This week's ${opening.kind}s open overnight.`
        : `The next ${opening.kind}s open ${formatDate(opening.opensOn, longDay)}.`}
    </p>
    <p>
      For horses with the Prestige rank {opening.rank} in that discipline.{' '}
      <Currency amount={opening.entryFee} /> to enter.
    </p>
  </li>
);

/** What the page needs to open a show in its entry window. */
export type OpenableShow = Pick<
  Competition,
  'id' | 'name' | 'discipline' | 'date' | 'prizePool' | 'entryFee'
> &
  Partial<Competition>;

export interface MajorEventsPanelProps {
  /** Opens the Arena's entry window for a ridden event. */
  onOpenShow: (_show: OpenableShow) => void;
  /** The horses the Conformation window offers. */
  horses: Array<{ id: number; name: string }>;
}

const MajorEventsPanel = ({ onOpenShow, horses }: MajorEventsPanelProps): JSX.Element => {
  const { data, isPending, error, refetch, isFetching } = useMajorEvents();
  const [inHand, setInHand] = useState<MajorEvent | null>(null);
  const weeks = data?.weeks ?? [];
  const takingEntries = weeks.some((week) => week.entriesOpen);
  // While a week takes entries, the week after it is no news; one that opens tonight always is.
  const next = (data?.next ?? []).filter((opening) => opening.opensOvernight || !takingEntries);

  const open = (week: MajorEventWeek, line: MajorEventLine, event: MajorEvent) => {
    if (line.showType === 'conformation') {
      setInHand(event);
      return;
    }
    onOpenShow({
      id: event.showId,
      name: event.name,
      discipline: line.competition,
      date: week.runsOn,
      prizePool: 0,
      entryFee: event.entryFee,
      currentEntries: event.entries,
      levelMin: event.levelMin,
      levelMax: event.levelMax,
      requirement: event.requirement,
      prizeNote: event.prizeNote,
    });
  };

  return (
    <div className="major-events" data-testid="major-events-panel">
      {isPending && !error && <SectionLoading label="Loading the program" minHeight="240px" />}

      {error && (
        <div className="major-events__error">
          <InlineError message="Couldn't load the Qualifiers and Championships." />
          <Button
            type="button"
            variant="outline"
            onClick={() => void refetch()}
            pending={isFetching}
          >
            Try again
          </Button>
        </div>
      )}

      {weeks.length > 0 && (
        <p className="major-events__intro">
          Ordinary shows make a horse&rsquo;s name. These nights make its career. Open to every
          level.
        </p>
      )}

      {next.length > 0 && (
        <ul className="major-events__next">
          {next.map((opening) => (
            <NextOpening key={opening.kind} opening={opening} />
          ))}
        </ul>
      )}

      {weeks.map((week) => (
        <ProgramWeek
          key={week.closesAt}
          week={week}
          onOpen={(line, event) => open(week, line, event)}
        />
      ))}

      {inHand && (
        <ConformationEntryModal
          isOpen
          onClose={() => setInHand(null)}
          show={{ ...inHand, id: inHand.showId }}
          horse={null}
          horses={horses}
        />
      )}
    </div>
  );
};

export default MajorEventsPanel;
