/**
 * The first three of a leaderboard on their plinths (Equoria-yaagy.3; Stacey's approved
 * pictures, Q-DESK-1249). First stands in the middle, but reads first. A horse stands
 * there herself; players and clubs have the cup and rosettes (Q-DESK-1246). A place
 * nobody holds is an empty plinth.
 */
import { useEffect, useRef, useState } from 'react';
import { CrestBadge } from '@/components/crest/CrestBadge';
import type { CrestCatalogReady, StoredCrest } from '@/lib/api/crest';
import { getHorseStallImage } from '@/lib/horseStallImage';
import { counted, formatBoardBacking, formatBoardFigure } from '@/lib/leaderboardFigures';
import type { BoardMark, LeaderboardCategory, LeaderboardEntryData } from '@/types/leaderboard';
import Rosette, { type RosetteMetal } from './Rosette';
import { PlinthStraw, StandPlatform } from './StandPlatform';
import './standings.css';
import './standingsLayouts.css';

/** A row of the board, with what a horse's picture needs. */
export type StandEntry = LeaderboardEntryData & {
  imageUrl?: string | null;
  breedName?: string | null;
};

export interface WinnersStandProps {
  /** The board's first places, best first: three, or fewer on a short board. */
  champions: StandEntry[];
  category: LeaderboardCategory;
  /** Opens a horse. Players and clubs cannot be pressed. */
  onHorseClick?: (_entry: StandEntry) => void;
  /** Small crests by player id, as usePlayerCrests gives them. */
  crests?: Record<string, StoredCrest | null>;
  crestCatalog?: CrestCatalogReady | null;
  /** The horse whose plinth is marked and focused, when she is one of the three. */
  mark?: BoardMark | null;
}

const places: { name: string; metal: RosetteMetal }[] = [
  { name: '1st', metal: 'gold' },
  { name: '2nd', metal: 'silver' },
  { name: '3rd', metal: 'bronze' },
];

const cup = '/images/leaderboard/cup.webp';
const halter = '/images/leaderboard/halter.webp';

const joined = (parts: (string | null | undefined)[]) => parts.filter(Boolean).join(' · ');

const isMarked = (entry: StandEntry, mark: BoardMark | null | undefined) =>
  mark != null && entry.horseId === mark.horseId;

const clubWords = ({ clubCategory, memberCount }: StandEntry) =>
  joined([clubCategory, memberCount === undefined ? null : counted(memberCount, 'member')]);

/** What stands on a plinth: the horse, or her halter while she has no painting. */
function HorseOnPlinth({ picture, onFail }: { picture: string | null; onFail: () => void }) {
  return picture ? (
    <span className="stand-winner__horse">
      <img src={picture} alt="" onError={onFail} />
    </span>
  ) : (
    <span className="stand-winner__unpainted">
      <img src={halter} alt="" />
      <span>No painting yet</span>
    </span>
  );
}

function Winner({
  entry,
  place,
  category,
  onHorseClick,
  crests,
  crestCatalog = null,
  mark,
}: Omit<WinnersStandProps, 'champions'> & { entry: StandEntry; place: number }) {
  const [failedPicture, setFailedPicture] = useState<string | null>(null);
  const press = useRef<HTMLButtonElement>(null);
  const marked = isMarked(entry, mark);
  useEffect(() => {
    if (marked) press.current?.focus();
  }, [marked, mark]);
  const { name, metal } = places[place];
  const isClub = category === 'club-wins';
  const isHorse = category === 'discipline' || category.startsWith('horse-');

  const cutOut = isHorse ? getHorseStallImage(entry.imageUrl, entry.breedName).src : null;
  const picture = cutOut === failedPicture ? null : cutOut;
  // Without a painting the breed tells what is missing.
  const about = isHorse
    ? joined([entry.ownerName, picture ? null : entry.breedName])
    : isClub && clubWords(entry);
  const backing = formatBoardBacking(category, entry.secondaryStats);
  const crest = (
    <CrestBadge catalog={crestCatalog} crest={entry.ownerId ? crests?.[entry.ownerId] : null} />
  );
  const rosette = <Rosette metal={metal} text={name} />;

  const standing = (
    <>
      <span className="sr-only">{name} place: </span>
      <span className="stand-winner__picture">
        <span className="stand-winner__glow" />
        {isHorse ? (
          <>
            <HorseOnPlinth picture={picture} onFail={() => setFailedPicture(picture)} />
            <span className="stand-winner__medal">{rosette}</span>
          </>
        ) : (
          <span className="stand-winner__prize">
            {place === 0 && <img src={cup} alt="" />}
            {rosette}
          </span>
        )}
      </span>{' '}
      <span className="stand-plinth">
        {entry.isCurrentUser && (
          <span className="standings-you">{isClub ? 'Your club' : 'You'}</span>
        )}{' '}
        <span className="stand-plaque">
          <span className="stand-plaque__name">
            {!isHorse && crest}
            {isHorse ? entry.horseName : isClub ? entry.clubName : entry.ownerName}
          </span>{' '}
          {about && (
            <span className="stand-plaque__about">
              {isHorse && crest}
              {about}
            </span>
          )}{' '}
          <span className="stand-plaque__figure">
            {formatBoardFigure(category, entry.primaryStat)}
          </span>{' '}
          {backing && <span className="stand-plaque__backing">{backing}</span>}
        </span>
        <PlinthStraw />
      </span>
    </>
  );

  return isHorse && onHorseClick ? (
    <button
      ref={press}
      type="button"
      className="stand-winner__body"
      onClick={() => onHorseClick(entry)}
    >
      {standing}
    </button>
  ) : (
    <div className="stand-winner__body">{standing}</div>
  );
}

/** Nobody holds this place yet. On first place the cup waits. */
const EmptyPlinth = ({ place }: { place: number }) => {
  const { name, metal } = places[place];
  return (
    <div className="stand-winner__body">
      <span className="stand-winner__picture">
        <span className="stand-winner__glow" />
        {place === 0 && (
          <span className="stand-winner__waiting">
            <img src={cup} alt="" />
          </span>
        )}
        <span className="stand-winner__medal">
          <Rosette metal={metal} text={name} />
        </span>
      </span>
      <span className="stand-plinth">
        <span className="sr-only">{name} place: nobody yet</span>
        <PlinthStraw />
      </span>
    </div>
  );
};

export default function WinnersStand({ champions, ...rest }: WinnersStandProps) {
  return (
    <div className="winners-stand">
      <div className="winners-stand__ground">
        {/* One platform for all three, or one under each row: the style sheet picks. */}
        <StandPlatform shape="wide" />
        <StandPlatform shape="narrow" className="stand-platform--row-1" />
        <StandPlatform shape="narrow" className="stand-platform--row-2" />
        <StandPlatform shape="narrow" className="stand-platform--row-3" />
        {/* The list has no box of its own (display: contents), and some browsers then
            drop its role, so the role is written out. */}
        <ol className="winners-stand__places" role="list" aria-label="The first three">
          {places.map(({ name }, place) => {
            const entry = champions[place];
            const yours = entry?.isCurrentUser ? ' stand-winner--you' : '';
            const found = entry && isMarked(entry, rest.mark) ? ' stand-winner--marked' : '';
            return (
              <li key={name} className={`stand-winner stand-winner--${place + 1}${yours}${found}`}>
                {entry ? (
                  <Winner entry={entry} place={place} {...rest} />
                ) : (
                  <EmptyPlinth place={place} />
                )}
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}
