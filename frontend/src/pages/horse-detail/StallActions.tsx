/**
 * StallActions: the five buttons and three tags in the horse's stall
 * (Equoria-mz0at.4; Q-DESK-982 A, horsepage.jpg), with the lines that say why a
 * button is off or was refused. StallFront takes it as `actions`.
 *
 * No page uses it yet. It takes HorseActionBar's props and test ids, so
 * Equoria-mz0at.5 can put it in that bar's place once the paintings are in
 * (Q-DESK-1114 B). What each button may do is in useHorseActions and
 * useGroomAction, which the live bar uses too.
 */

import React, { useId, useState } from 'react';
import { useNavigate } from 'react-router';
import { Award, Backpack, Dumbbell, Tag, Users, Wheat, Wrench } from 'lucide-react';
import Currency from '@/components/ui/Currency';
import { feedHorseRefused } from '@/lib/http/actionMessage';
import { ActionButton, ActionNote } from './StallActionPieces';
import StallGroomAction from './StallGroomAction';
import { stallArt } from './stallArt';
import { useHorseActions, type FeedOffReason, type HorseActionsProps } from './useHorseActions';

const feedOffWords: Record<FeedOffReason, string> = {
  noFeed: 'No feed chosen yet. Open Tack to choose one.',
  fedToday: 'Fed today. Available again at midnight Eastern time.',
  retired: 'Retired.',
};

/** No button here is called Equip, which the live bar's words name. */
const feedRefused = {
  ...feedHorseRefused,
  400: "That horse couldn't be fed. It may already have been fed today, or its feed may have run out. Open Tack to choose feed, or buy more, and try again.",
};

/** One word on the button, its whole name for a screen reader. */
function SaidInFull({ shown, said }: { shown: string; said: string }) {
  return (
    <>
      <span aria-hidden="true">{shown}</span>
      <span className="horse-page-spoken">{said}</span>
    </>
  );
}

function TrainWords({ train }: { train: ReturnType<typeof useHorseActions>['train'] }) {
  if (train.offer === 'assignTrainer') return 'Assign Trainer';
  if (!train.nextTime && train.fee > 0)
    return (
      <>
        Train <span className="horse-page-spoken">Horse</span>{' '}
        <Currency amount={train.fee} className="stall-action__price" />
      </>
    );
  if (train.nextTime)
    return <SaidInFull shown="Train" said={`Train: Can train ${train.nextTime}`} />;
  return 'Train';
}

export default function StallActions({
  horse,
  onAssignRider,
  onListForSale,
  refetch,
}: HorseActionsProps) {
  const navigate = useNavigate();
  const { feed, train, rider, show, delist } = useHorseActions(horse, refetch, feedRefused);
  const feedNoteId = useId();
  const delistNoteId = useId();
  const [groomNotes, setGroomNotes] = useState<HTMLElement | null>(null);

  const feedOff = feed.offReason && feedOffWords[feed.offReason];
  const feedLine = feed.refusal ?? feedOff;
  const hasTrainOffer = train.offer !== 'none' && train.offer !== 'tooYoung';

  return (
    <div className="stall-actions" data-testid="horse-action-bar">
      <div className="stall-actions__five">
        <ActionButton
          picture={stallArt.actions?.feed}
          icon={Wheat}
          className="stall-action stall-action--feed"
          onClick={feed.press}
          disabled={feedOff !== null || feed.pending}
          aria-busy={feed.pending || undefined}
          aria-describedby={feedLine ? feedNoteId : undefined}
          title={feedOff ?? 'Feed this horse'}
          data-testid="action-feed"
        >
          {feed.pending ? 'Feeding…' : 'Feed'}
        </ActionButton>
        <StallGroomAction horseId={Number(horse.id)} notesHost={groomNotes} />
        {hasTrainOffer && (
          <ActionButton
            picture={stallArt.actions?.train}
            icon={Dumbbell}
            className="stall-action stall-action--train"
            onClick={() => navigate(train.path)}
            data-testid="action-train"
          >
            <TrainWords train={train} />
          </ActionButton>
        )}
        <ActionButton
          picture={stallArt.actions?.tack}
          icon={Backpack}
          className="stall-action stall-action--tack"
          onClick={() => navigate(`/horses/${horse.id}/equip`)}
          title="Manage tack and feed for this horse"
          data-testid="action-equip"
        >
          <SaidInFull shown="Tack" said="Tack: Equip" />
        </ActionButton>
        <ActionButton
          picture={stallArt.actions?.show}
          icon={Award}
          className="stall-action stall-action--show"
          onClick={() => navigate(show.path)}
          data-testid="action-enter-competition"
        >
          <SaidInFull shown="Show" said="Show: Enter Competition" />
        </ActionButton>
      </div>

      <div className="stall-actions__tags">
        <ActionButton
          picture={stallArt.tags?.shoe}
          icon={Wrench}
          className="stall-tag"
          onClick={() => navigate(`/farrier?horseId=${horse.id}`)}
          title="Shoe this horse"
          data-testid="action-shoe-horse"
        >
          Shoe Horse
        </ActionButton>
        {rider.offered && (
          <ActionButton
            picture={stallArt.tags?.rider}
            icon={Users}
            className="stall-tag"
            onClick={onAssignRider}
            title="Assign a rider to this horse"
            data-testid="action-assign-rider"
          >
            Assign Rider
          </ActionButton>
        )}
        {horse.forSale ? (
          <ActionButton
            picture={stallArt.tags?.sale}
            icon={Tag}
            className="stall-tag"
            onClick={delist.press}
            disabled={delist.pending}
            aria-busy={delist.pending || undefined}
            aria-describedby={delist.refusal ? delistNoteId : undefined}
            data-testid="action-delist"
          >
            Delist
          </ActionButton>
        ) : (
          <ActionButton
            picture={stallArt.tags?.sale}
            icon={Tag}
            className="stall-tag"
            onClick={onListForSale}
            data-testid="action-list-for-sale"
          >
            List for Sale
          </ActionButton>
        )}
      </div>

      {/* Drawn only while it holds a line (StallActions.css). */}
      <div className="stall-actions__notes" data-testid="stall-action-notes">
        {feedLine && (
          <ActionNote id={feedNoteId} action="Feed" refused={feed.refusal !== null}>
            {feedLine}
          </ActionNote>
        )}
        <div ref={setGroomNotes} className="stall-actions__groom-notes" />
        {/* The button itself says this to a screen reader. */}
        {train.nextTime && (
          <p className="stall-note" aria-hidden="true">
            <strong className="stall-note__action">Train:</strong> Can train {train.nextTime}
          </p>
        )}
        {train.tooYoungNote && (
          <p className="stall-note" data-testid="action-train-age-note">
            {train.tooYoungNote}
          </p>
        )}
        {delist.refusal && (
          <ActionNote id={delistNoteId} action="Delist" refused>
            {delist.refusal}
          </ActionNote>
        )}
      </div>
    </div>
  );
}
