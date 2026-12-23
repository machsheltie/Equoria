/**
 * StablePlate — the stable's name plate (Equoria-7ho8q.6.4), from Stacey's
 * approved pictures (Q-DESK-1108 A): portrait and level, the stable's name, how
 * many horses live here, and how many of those that can be fed are fed today.
 *
 * It fills whatever width it is given: one row on a computer, the drawn phone
 * plate when narrow. A number that has not arrived is a dash, never 0.
 *
 * No page uses it yet; Equoria-7ho8q.6.9 does.
 */
import { Link } from 'react-router';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { careSideMedia, stableArt } from './stableArt';
import './stableScene.css';

export interface StablePlateProps {
  /** The stable's own name, empty until the player names it. Never the username. */
  stableName?: string | null;
  level?: number;
  avatarUrl?: string;
  /** Every horse in the stable, retired ones too. Left out until it is known. */
  horseCount?: number;
  /** Left out until it is known. */
  fed?: { fedToday: number; canBeFed: number };
  /** Opens Tonight's Care on screens too narrow to show it beside the horses. */
  onOpenCare: () => void;
}

/** Long names step down in size instead of being cut. */
function nameLength(name: string) {
  if (name.length <= 18) return 'short';
  return name.length <= 26 ? 'long' : 'veryLong';
}

function HayIcon() {
  return (
    <svg className="stable-plate__hay" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M2.5 10.5 9 6l12.5 2.8-6 5zM2.5 10.5v6l13 4v-6.7M15.5 20.5l6-5V8.8M6.5 11.6v6M11.5 13v6.2M6.5 11.6l6-4.8M11.5 13l6-5M4.5 13.6l.8 1.6M8.4 14.5l.8 1.6M13 16l.6 1.5" />
    </svg>
  );
}

function StarRule() {
  return (
    <span className="stable-plate__rule" aria-hidden="true">
      <svg viewBox="0 0 24 24">
        <path d="M12 0c.7 8.2 2.3 11 9 12-6.7 1-8.3 3.8-9 12-.7-8.2-2.3-11-9-12 6.7-1 8.3-3.8 9-12z" />
      </svg>
    </span>
  );
}

interface FedPillProps extends Pick<StablePlateProps, 'fed' | 'onOpenCare'> {
  careIsBeside: boolean;
}

function FedPill({ fed, onOpenCare, careIsBeside }: FedPillProps) {
  const noneCanBeFed = fed?.canBeFed === 0;
  const count = fed ? `${fed.fedToday}/${fed.canBeFed}` : '–';
  const spoken = fed ? 'today' : '(not known yet)';
  const words = (
    <>
      <HayIcon />
      <span>{noneCanBeFed ? 'None to feed' : `${count} Fed`}</span>{' '}
      <span className="stable-plate__spoken">
        {careIsBeside ? spoken : `${spoken}. Open Tonight's Care`}
      </span>
    </>
  );
  if (careIsBeside) return <p className="stable-plate__fed">{words}</p>;
  return (
    <button
      type="button"
      className="stable-plate__fed stable-plate__press"
      aria-haspopup="dialog"
      onClick={onOpenCare}
    >
      {words}
    </button>
  );
}

export function StablePlate({
  stableName,
  level,
  avatarUrl,
  horseCount,
  fed,
  onOpenCare,
}: StablePlateProps) {
  const careIsBeside = useMediaQuery(careSideMedia);
  const ownName = stableName?.trim() ?? '';
  const name = ownName || 'My Stable';
  const { playerPortrait } = stableArt;
  const hasHorses = horseCount !== 0;
  const fedShare =
    fed && fed.canBeFed > 0 ? Math.min(100, (fed.fedToday / fed.canBeFed) * 100) : null;

  return (
    <div className="stable-plate">
      <div className="stable-plate__body">
        <div className="stable-plate__portrait">
          <img
            src={avatarUrl || playerPortrait.src}
            width={playerPortrait.width}
            height={playerPortrait.height}
            alt=""
            draggable={false}
          />
          {level !== undefined && (
            <span className="stable-plate__level">
              <span aria-hidden="true">Lvl {level}</span>
              <span className="stable-plate__spoken">Level {level}</span>
            </span>
          )}
        </div>

        <div className="stable-plate__title">
          <h1 className="stable-plate__name" data-name-length={nameLength(name)}>
            <span>{name}</span>{' '}
            {!/stable/i.test(name) && <span className="stable-plate__spoken">stable</span>}
          </h1>
          {!ownName && (
            <Link to="/profile" className="stable-plate__naming stable-plate__press">
              Name your stable
            </Link>
          )}
        </div>
        <StarRule />

        <p className="stable-plate__count">
          <b>{horseCount ?? '–'}</b> {horseCount === 1 ? 'horse' : 'horses'}{' '}
          {horseCount === undefined && (
            <span className="stable-plate__spoken">(not known yet)</span>
          )}
        </p>
        {hasHorses && fed?.canBeFed !== 0 && (
          <span className="stable-plate__meter" aria-hidden="true">
            {fedShare !== null && (
              <span className="stable-plate__fill" style={{ width: `${fedShare}%` }} />
            )}
          </span>
        )}
        {hasHorses && <FedPill fed={fed} onOpenCare={onOpenCare} careIsBeside={careIsBeside} />}
      </div>
    </div>
  );
}
