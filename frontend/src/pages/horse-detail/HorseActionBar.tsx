/**
 * HorseActionBar — bottom quick-actions bar content. Story 12-5.
 * Equoria-kdduk: extracted from HorseDetailPage.tsx.
 *
 * Equoria-o5hub.5 (D-24): no longer portals itself to document.body with
 * its own fixed positioning + z-modal. It is now a plain content bar that
 * HorseDetailPage registers through the DashboardLayout contextual slot
 * (<ContextualBottomActions>), which owns positioning (above BottomNav on
 * mobile, viewport bottom on desktop) at the --z-nav tier so dialogs layer
 * above it. In provider-less renders (tests) the bar renders in place.
 *
 * The Feed button calls POST /api/v1/horses/:id/feed via the
 * useFeedHorse mutation. Disabled when no feed equipped, already-fed-
 * today (Eastern game-day boundary), or horse is retired and not in foal. Feed-system redesign
 * 2026-04-29 (A16).
 *
 * Owner ruling 2026-10-28 (Equoria-7dje4): once a groom is assigned, the
 * daily Groom Horse press lives here (GroomHorseAction); without a groom the
 * same slot offers Assign Groom.
 *
 * Owner ruling 2026-10-28 (Equoria-k8wxl): the Quick Actions buttons look like
 * the gold Train / Enter Competition buttons, at their own small size, and
 * Enter Competition lives here; the middle of the page no longer carries Train
 * or Enter Competition. Old contract: secondary (frosted) buttons here and the
 * two gold buttons in the middle of the page.
 *
 * Equoria-iuh05: during a training cooldown the Train button says when the
 * horse can train, on as many lines as the screen needs, and names no price;
 * a horse too old to train has no Train button (hooks/useTrainingCooldown).
 *
 * Equoria-mz0at.4: what each button may do is in useHorseActions, shared with
 * the stall's buttons (StallActions); this file is only this bar's look.
 */

import React from 'react';
import { useNavigate } from 'react-router';
import { Award, Backpack, Dumbbell, Tag, Users, Wheat, Wrench, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { InlineError } from '@/components/ui/state';
import Currency from '@/components/ui/Currency';
import GroomHorseAction from './GroomHorseAction';
import { useHorseActions, type FeedOffReason, type HorseActionsProps } from './useHorseActions';
import { showRefusal } from '@/lib/utils/showRefusal';
import '@/styles/horseCare.css';

const feedOffWords: Record<FeedOffReason, string> = {
  noFeed: 'No feed selected. Click Equip first.',
  fedToday: 'Fed today. Available again at midnight Eastern time.',
  retired: 'Retired.',
};

/**
 * The keyboard's button comes wholly into the row; a browser may leave it cut
 * off. Keyboard only: a finger or mouse also focuses the button it presses, and
 * a row that moves under the press loses it.
 */
const showInRow = (event: React.FocusEvent<HTMLElement>) => {
  if (event.target.matches(':focus-visible'))
    event.target.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
};

const HorseActionBar: React.FC<HorseActionsProps> = ({
  horse,
  onAssignRider,
  onListForSale,
  refetch,
}) => {
  const navigate = useNavigate();
  const { feed, train, rider, show, delist } = useHorseActions(horse, refetch);
  const feedDisabledReason = feed.offReason && feedOffWords[feed.offReason];
  const hasTrainOffer = train.offer !== 'none' && train.offer !== 'tooYoung';

  return (
    /* Fully opaque bg: the bar overlays page content (gold CTAs at load) and a
       translucent bg made labels unreadable (Equoria-o5hub.28). No backdrop
       blur — an opaque surface must not blur (D-06). Positioning/z-index are
       owned by the DashboardLayout contextual slot (Equoria-o5hub.5). */
    <div
      className="bg-[var(--bg-deep-space)] border-t border-[var(--alpha-gold-primary-40)]"
      data-testid="horse-action-bar"
    >
      {/* Equoria-o5hub.20: no inner max-w wrapper — the DashboardLayout
          contextual slot owns positioning/width; the bar only lays out its
          own content (D §1: pages don't re-add width constraints). */}
      <div
        className="horse-action-row px-4 py-3 flex items-center gap-3 overflow-x-auto"
        onFocus={showInRow}
      >
        <span className="text-xs fantasy-caption text-[var(--text-secondary)] whitespace-nowrap mr-1 flex-shrink-0">
          Quick Actions:
        </span>
        <Button
          type="button"
          size="sm"
          onClick={feed.press}
          disabled={feedDisabledReason !== null || feed.pending}
          title={feedDisabledReason ?? 'Feed this horse'}
          data-testid="action-feed"
        >
          <Wheat className="w-3.5 h-3.5" />
          {feed.pending ? 'Feeding…' : 'Feed'}
        </Button>
        {feed.refusal && (
          <span ref={showRefusal} className="whitespace-nowrap flex-shrink-0">
            <InlineError message={feed.refusal} />
          </span>
        )}
        {hasTrainOffer && (
          <Button
            type="button"
            size="sm"
            className={train.offer === 'wait' ? 'horse-action-next' : undefined}
            onClick={() => navigate(train.path)}
            data-testid="action-train"
          >
            <Dumbbell className="w-3.5 h-3.5" />
            {train.offer === 'assignTrainer' ? (
              'Assign Trainer'
            ) : train.nextTime ? (
              <span>Can train {train.nextTime}</span>
            ) : train.fee > 0 ? (
              <span className="inline-flex items-center gap-1.5">
                Train Horse <Currency amount={train.fee} />
              </span>
            ) : (
              'Train'
            )}
          </Button>
        )}
        <Button
          type="button"
          size="sm"
          onClick={() => navigate(show.path)}
          data-testid="action-enter-competition"
        >
          <Award className="w-3.5 h-3.5" />
          Enter Competition
        </Button>
        {rider.offered && (
          <Button
            type="button"
            size="sm"
            onClick={onAssignRider}
            title="Assign a rider to this horse"
            data-testid="action-assign-rider"
          >
            <Users className="w-3.5 h-3.5" />
            Assign Rider
          </Button>
        )}
        <GroomHorseAction horseId={Number(horse.id)} />
        <Button
          type="button"
          size="sm"
          onClick={() => navigate(`/horses/${horse.id}/equip`)}
          title="Manage tack and feed for this horse"
          data-testid="action-equip"
        >
          <Backpack className="w-3.5 h-3.5" />
          Equip
        </Button>
        <Button
          type="button"
          size="sm"
          onClick={() => navigate(`/farrier?horseId=${horse.id}`)}
          title="Shoe this horse"
          data-testid="action-shoe-horse"
        >
          <Wrench className="w-3.5 h-3.5" />
          Shoe Horse
        </Button>
        {horse.forSale ? (
          <Button
            type="button"
            size="sm"
            onClick={delist.press}
            disabled={delist.pending}
            data-testid="action-delist"
          >
            <X className="w-3.5 h-3.5" />
            Delist
          </Button>
        ) : (
          <Button
            type="button"
            size="sm"
            onClick={onListForSale}
            data-testid="action-list-for-sale"
          >
            <Tag className="w-3.5 h-3.5" />
            List for Sale
          </Button>
        )}
        {/* A refused delist says why beside the button (owner ruling 2026-10-28, q161). */}
        {delist.refusal && (
          <span ref={showRefusal} className="whitespace-nowrap flex-shrink-0">
            <InlineError message={delist.refusal} />
          </span>
        )}
      </div>
      {train.tooYoungNote && (
        <p className="horse-action-bar__note" data-testid="action-train-age-note">
          {train.tooYoungNote}
        </p>
      )}
    </div>
  );
};

export default HorseActionBar;
