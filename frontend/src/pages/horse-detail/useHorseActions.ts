/**
 * What the horse page's action buttons may do and what they say when they may
 * not (Equoria-mz0at.4): one set of rules for the Quick Actions bar and the
 * stall's five buttons. Each row of buttons only decides how it looks.
 */

import { useDelistHorse } from '@/hooks/api/useMarketplace';
import { useFeedHorse } from '@/hooks/api/useFeedHorse';
import { useHorseTrainer } from '@/hooks/api/useTrainers';
import { useTrainingOverview } from '@/hooks/api/useTraining';
import { nextTrainingTime, trainOffer, useTrainingCooldown } from '@/hooks/useTrainingCooldown';
import { gameDateKey } from '@/lib/gameTime';
import { formatHealth } from '@/lib/healthWords';
import { isTooYoungToTrain, minActiveAgeYears } from '@/lib/horseAgePolicy';
import {
  actionMessageFor,
  delistHorseRefused,
  feedHorseRefused,
  type ActionCopy,
} from '@/lib/http/actionMessage';
import type { Horse } from './HorseDetailPageTypes';

export type FeedOffReason = 'noFeed' | 'fedToday' | 'retired';

/** The props of either row of buttons. */
export interface HorseActionsProps {
  horse: Horse;
  onAssignRider: () => void;
  onListForSale: () => void;
  refetch: () => void;
}

function feedOffReason(horse: Horse): FeedOffReason | null {
  if (!horse.equippedFeedType) return 'noFeed';
  // Hunger is a fill bar (owner ruling 2026-10-23): a horse below Excellent can be
  // fed again today; at Excellent it is fed once per Eastern game day. The level is
  // the server's (feedHealth). Without one, fed today still means no more today.
  // A time-back can put a mare's feed clock on a day she was not fed on: while the
  // server says that day is open for her foal, she is not "fed today" (Equoria-xrbw9).
  const hungerIsFull =
    horse.feedHealth === undefined ||
    horse.feedHealth === null ||
    formatHealth(horse.feedHealth) === 'Excellent';
  if (
    hungerIsFull &&
    !horse.feedingDayOpen &&
    horse.lastFedDate &&
    gameDateKey(horse.lastFedDate) === gameDateKey(new Date())
  )
    return 'fedToday';
  // A retired mare in foal is still fed (Equoria-7ho8q.6.3).
  return horse.feedHealth === 'retired' && !horse.inFoalSinceDate ? 'retired' : null;
}

/** `feedRefused`: what a refused Feed says, where the shared words name another button. */
export function useHorseActions(
  horse: Horse,
  refetch: () => void,
  feedRefused: ActionCopy = feedHorseRefused
) {
  const feed = useFeedHorse(Number(horse.id));
  const delist = useDelistHorse();
  // Equoria-1poxi: with a trainer assigned the button names the one session charge.
  const {
    assignment: horseTrainer,
    fee,
    feeOnly,
    isLoading: trainerLoading,
    isError: trainerError,
  } = useHorseTrainer(Number(horse.id));
  // Equoria-r8a6h (q81): a trainer is required to train, so a horse with none offers
  // "Assign Trainer" instead. A trainer list still loading or failed offers the plain
  // button; the server's refusal stays the authority. A fee the server just named means
  // there is a trainer, whatever the older list says.
  const needsTrainer = !feeOnly && !trainerLoading && !trainerError && horseTrainer === null;
  // A training read still loading or failed names no day: the plain button stays.
  const trainingRead = useTrainingOverview(Number(horse.id));
  const cooldown = useTrainingCooldown(trainingRead.isError ? undefined : trainingRead.data);
  const offer = trainOffer({ age: horse.age, needsTrainer, cooldown });
  const tooYoung = offer === 'tooYoung';

  return {
    feed: {
      offReason: feedOffReason(horse),
      pending: feed.isPending,
      refusal: feed.isError ? actionMessageFor(feed.error, feedRefused) : null,
      // Owner ruling q173: success is the page changing (the hunger level and the
      // Feed button's "Fed today" state come back with the response; a stat gain
      // arrives as a game notification). No pop-up. A refusal is shown beside the
      // Feed button (q161; Equoria-c1sg6).
      press: () => feed.mutate(),
    },
    train: {
      offer,
      fee,
      /** The day and time it can train, while it rests. */
      nextTime: offer === 'wait' && cooldown ? nextTrainingTime(cooldown) : null,
      /** Why there is no Train or Assign Trainer offer for a foal under 3 (Q-DESK-864 A). */
      tooYoungNote: tooYoung
        ? `Trains and enters ridden shows from age ${minActiveAgeYears}.`
        : null,
      path: `/${offer === 'assignTrainer' ? 'trainers' : 'training'}?horseId=${horse.id}`,
    },
    // The server refuses a rider under the age a horse is ridden from (Equoria-y2ksc).
    rider: { offered: !isTooYoungToTrain(horse.age) },
    show: {
      // Conformation Shows accept foals of any age (Q-DESK-880 A, Equoria-bopjj).
      path: tooYoung
        ? `/competitions?horseId=${horse.id}&tab=conformation`
        : `/competitions?horseId=${horse.id}`,
    },
    delist: {
      pending: delist.isPending,
      refusal: delist.isError ? actionMessageFor(delist.error, delistHorseRefused) : null,
      press: () => delist.mutate(horse.id, { onSuccess: () => refetch() }),
    },
  };
}
