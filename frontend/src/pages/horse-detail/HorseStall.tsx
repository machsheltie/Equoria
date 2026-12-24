/**
 * HorseStall: the horse standing in its stall at the top of the horse page
 * (Equoria-mz0at.12; Q-DESK-922, horsepage.jpg).
 *
 * The room and the horse are separate pictures, so any horse can stand in it
 * and later things (a coat shine, her tack) can lie exactly over the horse:
 * every `horse-stall__layer` fills the same box and is fitted the same way.
 *
 * It is told only what it shows; it never receives the horse record.
 *
 * Until the painted stalls arrive (Equoria-uoww) the room is drawn in CSS;
 * stallArt.ts names the paintings.
 */

import React from 'react';
import { Link } from 'react-router';
import type { HorseStallPicture } from '@/hooks/useHorseStallPicture';
import '@/styles/horsePage.css';
import './HorseStall.css';
import { stallArt, type StallPaintings } from './stallArt';

interface HorseStallProps {
  /** null: an empty stall, while a horse is read or when there is none. */
  horse: {
    name: string;
    unnamed: boolean;
    /** Under 3 game years: a foal stands smaller in the same stall. */
    young: boolean;
    picture: HorseStallPicture;
    /** The id of the StallPictureNote: here in an empty stall, else on the page. */
    noteId?: string;
  } | null;
  /** `state` is what the roster reads to return the player to the same place. */
  backLink: { to: string; label: string; state?: unknown };
  rosettes?: React.ReactNode;
  /** The nameplate and tags. */
  door?: React.ReactNode;
  /** The five buttons (Equoria-mz0at.4), or an empty stall's board. */
  actions?: React.ReactNode;
  /** Extra `horse-stall__layer` elements, drawn over the horse. */
  horseLayers?: React.ReactNode;
}

/** The empty room: the painting cut for this screen, or the drawn one. */
export function StallPainting({ paintings }: { paintings: StallPaintings | null }) {
  if (!paintings) {
    return (
      <div className="horse-stall__drawn">
        <div className="horse-stall__window" />
        <div className="horse-stall__gate" />
        <div className="horse-stall__lantern" />
        <div className="horse-stall__straw" />
      </div>
    );
  }
  const { wide, tablet, phone } = paintings;
  return (
    <picture>
      <source
        media="(min-width: 64rem)"
        srcSet={wide.src}
        width={wide.width}
        height={wide.height}
      />
      <source
        media="(min-width: 40rem)"
        srcSet={tablet.src}
        width={tablet.width}
        height={tablet.height}
      />
      <img
        className="horse-stall__painted"
        src={phone.src}
        width={phone.width}
        height={phone.height}
        alt=""
        fetchPriority="high"
        decoding="async"
        draggable={false}
      />
    </picture>
  );
}

export function HorseStall({
  horse,
  backLink,
  rosettes,
  door,
  actions,
  horseLayers,
}: HorseStallProps) {
  const picture = horse?.picture;
  return (
    <div className="horse-stall">
      <div className="horse-stall__room">
        <Link
          to={backLink.to}
          state={backLink.state}
          className="horse-page-button horse-stall__back"
        >
          {backLink.label}
        </Link>
        <div className="horse-stall__scene">
          <div className="horse-stall__painting" aria-hidden="true">
            <StallPainting paintings={stallArt.paintings} />
          </div>
          {horse && picture && !picture.src && (
            <div className="horse-stall__vacant">
              <StallPictureNote id={horse.noteId} picture={picture} />
            </div>
          )}
          {horse && picture?.src && (
            <div
              className={
                horse.young ? 'horse-stall__horse horse-stall__horse--young' : 'horse-stall__horse'
              }
            >
              <img
                key={picture.src}
                className="horse-stall__layer"
                src={picture.src}
                alt={horse.unnamed ? 'A horse who has not been named yet' : horse.name}
                aria-describedby={picture.note ? horse.noteId : undefined}
                fetchPriority="high"
                decoding="async"
                draggable={false}
                onError={picture.onError}
              />
              {horseLayers}
            </div>
          )}
          {rosettes}
        </div>
        {door && <div className="horse-stall__door">{door}</div>}
        {actions && <div className="horse-stall__actions">{actions}</div>}
      </div>
    </div>
  );
}

/** What the player should know about the picture; nothing for an own portrait. */
export function StallPictureNote({ id, picture }: { id?: string; picture: HorseStallPicture }) {
  return picture.note ? (
    <p id={id} className="horse-page-quiet" data-testid="stall-picture-note">
      {picture.note}
    </p>
  ) : null;
}
