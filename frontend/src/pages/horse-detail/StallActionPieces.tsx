/**
 * The two pieces the stall's action panel is made of (Equoria-mz0at.4): a plate
 * to press, and a line that says why one cannot be pressed or was refused.
 */

import React from 'react';
import type { LucideIcon } from 'lucide-react';
import { showRefusal } from '@/lib/utils/showRefusal';
import '@/styles/horsePage.css';
import './StallActions.css';
import type { StallArtPicture } from './stallArt';

interface ActionButtonProps extends React.ComponentPropsWithRef<'button'> {
  /** The painted picture; until it arrives, the drawn icon. */
  picture: StallArtPicture | undefined;
  icon: LucideIcon;
}

/** A picture above its words. `className` says whether it is a plate or a tag. */
export function ActionButton({ picture, icon: Icon, children, ...button }: ActionButtonProps) {
  return (
    <button type="button" {...button}>
      <span className="stall-action__picture" aria-hidden="true">
        {picture ? (
          <img src={picture.src} width={picture.width} height={picture.height} alt="" />
        ) : (
          <Icon strokeWidth={1.75} />
        )}
      </span>
      <span className="stall-action__words">{children}</span>
    </button>
  );
}

interface ActionNoteProps {
  /** The button names it in aria-describedby. */
  id: string;
  /** The word on the button it belongs to. */
  action: string;
  /** A press was refused: said at once by a screen reader, and brought into view. */
  refused?: boolean;
  children: React.ReactNode;
}

export function ActionNote({ id, action, refused = false, children }: ActionNoteProps) {
  return (
    <p
      id={id}
      ref={refused ? showRefusal : undefined}
      role={refused ? 'alert' : undefined}
      className={refused ? 'stall-note stall-note--refused' : 'stall-note'}
    >
      <strong className="stall-note__action">{action}:</strong> <span>{children}</span>
    </p>
  );
}
