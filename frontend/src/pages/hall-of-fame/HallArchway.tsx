/**
 * HallArchway: the Hall of Fame's place of honor (Equoria-r7nhc.2; Q-DESK-1035 A).
 * A tall arch looks out on the night valley, and the newest horse to join stands
 * on its sill in the lantern light.
 *
 * Every word is on the slate sill under the arch, never on the painting. The
 * arch is there, lit and at its full size, before anything has been read, so
 * nothing moves when the horse arrives.
 */

import type { CSSProperties, ReactNode } from 'react';
import { Link } from 'react-router';
import { useHorseStallPicture } from '@/hooks/useHorseStallPicture';
import type { HallOfFameInductee } from '@/lib/api/hallOfFame';
import '@/styles/horsePage.css';
import { hallArt, type ArchPaintings } from './hallArt';
import './hallArchway.css';
import { HallPortrait } from './HallPortrait';
import { horseLine, joinedLine } from './hallWords';

interface HallArchwayProps {
  /**
   * The Hall has not been read yet, or could not be: the arch is lit, empty and
   * silent, and the page says what is happening.
   */
  reading: boolean;
  /** The newest horse to join. None, once the Hall has been read: no one has yet. */
  newest?: HallOfFameInductee | null;
  /** The owner's small crest. The page gives it only when it belongs to `ownerName`. */
  crest?: ReactNode;
}

export function HallArchway({ reading, newest, crest }: HallArchwayProps) {
  const picture = useHorseStallPicture(newest?.imageUrl, newest?.breedName);
  return (
    <section className="hall-archway" aria-labelledby="hof-inductees">
      <h2 id="hof-inductees" className="horse-page-title">
        Hall of Fame Horses
      </h2>
      <div
        className="hall-archway__scene"
        style={{ '--hall-archway-ground': hallArt.sillHeight } as CSSProperties}
        aria-hidden="true"
      >
        <ArchView painting={hallArt.arch} />
        <div className="hall-archway__light" />
        {newest && (
          <div
            className={
              picture.src
                ? 'hall-archway__place'
                : 'hall-archway__place hall-archway__place--medallion'
            }
          >
            <HallPortrait picture={picture} />
          </div>
        )}
      </div>
      <div className="hall-archway__sill">
        {newest ? (
          <div data-testid={`hof-inductee-${newest.horseId}`}>
            <p className="hall-archway__newest">Newest to join</p>
            <h3 className="hall-archway__name">
              <Link
                className="horse-page-link horse-page-link--standalone"
                to={`/horses/${newest.horseId}`}
              >
                {newest.horseName}
              </Link>
            </h3>
            <p className="hall-archway__line hall-archway__line--owner">
              {crest}
              {horseLine(newest.breedName, newest.ownerName)}
            </p>
            <p className="hall-archway__line">{joinedLine(newest.inductedAt)}</p>
            {picture.note && <p className="horse-page-quiet">{picture.note}</p>}
          </div>
        ) : (
          !reading && (
            <p className="hall-archway__line">
              No one has earned the right to be in the Hall of Fame yet.
            </p>
          )
        )}
      </div>
    </section>
  );
}

/** The arch and what is seen through it: the painting cut for this screen, or the drawn one. */
export function ArchView({ painting }: { painting: ArchPaintings | null }) {
  if (!painting) {
    const { src, width, height } = hallArt.valley;
    return (
      <div className="hall-archway__drawn">
        <div className="hall-archway__opening">
          <img src={src} width={width} height={height} alt="" decoding="async" draggable={false} />
        </div>
      </div>
    );
  }
  const { wide, phone } = painting;
  return (
    <picture>
      <source
        media="(min-width: 480px)"
        srcSet={wide.src}
        width={wide.width}
        height={wide.height}
      />
      <img
        className="hall-archway__painted"
        src={phone.src}
        width={phone.width}
        height={phone.height}
        alt=""
        decoding="async"
        draggable={false}
      />
    </picture>
  );
}
