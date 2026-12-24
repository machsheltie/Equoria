/**
 * The stall's Groom button (Equoria-mz0at.4): one press grooms a grown horse; a
 * foal's opens the day's activities above the panel. The rules are in
 * useGroomAction. Its lines go to `notesHost` when the panel has a place for
 * them, and beside the button when it stands alone.
 */

import React, { useId } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router';
import { Brush } from 'lucide-react';
import { ActionButton, ActionNote } from './StallActionPieces';
import { showRefusal as bringIntoView } from '@/lib/utils/showRefusal';
import { stallArt } from './stallArt';
import { useGroomAction } from './useGroomAction';

interface StallGroomActionProps {
  horseId: number;
  className?: string;
  /** Where the lines go; null until the page has drawn that place. */
  notesHost?: HTMLElement | null;
}

export default function StallGroomAction({ horseId, className, notesHost }: StallGroomActionProps) {
  const navigate = useNavigate();
  const groom = useGroomAction(horseId);
  const { foal, openList, careError, refusal } = groom;
  const noteId = useId();
  const listId = useId();
  const look = ['stall-action stall-action--groom', className].filter(Boolean).join(' ');

  if (groom.needsGroom) {
    return (
      <ActionButton
        picture={stallArt.actions?.groom}
        icon={Brush}
        className={look}
        onClick={() => navigate(`/grooms?horseId=${horseId}`)}
        title="Assign a groom to this horse"
        data-testid="action-assign-groom"
      >
        Assign Groom
      </ActionButton>
    );
  }

  // One line for the button: what went wrong comes before why it is off.
  const line = careError ?? refusal ?? groom.reason;
  const notes = line && (
    <>
      <ActionNote id={noteId} action="Groom" refused={Boolean(careError ?? refusal)}>
        {line}
      </ActionNote>
      {careError && (
        <button
          type="button"
          className="horse-page-link horse-page-link--standalone stall-note__retry"
          onClick={groom.retryCare}
          data-testid="groom-status-retry"
        >
          Try Again
        </button>
      )}
    </>
  );

  const closeOnEscape = (event: React.KeyboardEvent) => {
    if (event.key !== 'Escape' || !openList) return;
    groom.closeList();
    groom.pressRef.current?.focus();
  };

  return (
    <>
      <ActionButton
        ref={groom.pressRef}
        picture={stallArt.actions?.groom}
        icon={Brush}
        className={look}
        onClick={groom.press}
        onKeyDown={closeOnEscape}
        disabled={groom.disabled || groom.pending}
        aria-busy={groom.pending || undefined}
        aria-expanded={foal ? openList !== null : undefined}
        aria-controls={openList ? listId : undefined}
        aria-describedby={line ? noteId : undefined}
        title={groom.reason ?? 'Groom this horse'}
        data-testid="action-groom-horse"
      >
        {groom.groomedToday ? (
          'Groomed Today'
        ) : (
          <>
            Groom <span className="horse-page-spoken">Horse</span>
          </>
        )}
      </ActionButton>
      {openList && (
        <div
          ref={bringIntoView}
          id={listId}
          className="stall-actions__foal"
          role="group"
          aria-label={`Today's activity for ${groom.horseName}`}
          onKeyDown={closeOnEscape}
          data-testid="groom-activity-picker"
        >
          <p className="horse-page-text">
            Day {openList.day}, {openList.band.label}. Choose today&rsquo;s activity:
          </p>
          <div className="horse-page-actions">
            {openList.activities.map((activity) => (
              <button
                key={activity.id}
                type="button"
                className="horse-page-button"
                disabled={groom.pending}
                onClick={() => groom.choose(activity.id)}
              >
                {activity.label}
              </button>
            ))}
          </div>
        </div>
      )}
      {notesHost === undefined ? notes : notesHost && createPortal(notes, notesHost)}
    </>
  );
}
