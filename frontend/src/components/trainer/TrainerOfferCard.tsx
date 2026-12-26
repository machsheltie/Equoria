/**
 * One trainer for hire. One click hires and assigns; hiring is free (owner rulings q14, q230
 * and 2026-10-22), and the name opens the trainer's own page.
 */

import React from 'react';
import { Link } from 'react-router';
import TrainerPersonalityBadge from './TrainerPersonalityBadge';
import type { MarketplaceTrainer } from '@/hooks/api/useTrainers';
import { Button } from '@/components/ui/button';
import { Surface } from '@/components/ui/Surface';
import Currency from '@/components/ui/Currency';
import { InlineError } from '@/components/ui/state';
import StaffLevelStars from '@/components/common/StaffLevelStars';
import { useRefusalFocus } from '@/hooks/useRefusalFocus';
import { disciplineLabel } from '@/lib/utils/training-utils';
import '@/styles/returningStaff.css';

interface TrainerOfferCardProps {
  trainer: MarketplaceTrainer;
  /** The horse the player came from: the trainer's own page keeps it. */
  horseId?: number;
  /** This card's hire is in flight. */
  hiring: boolean;
  /** Any hire on the page is in flight, or no horse is chosen. */
  disabled: boolean;
  onHire: () => void;
  /** The refusal of this card's last hire, already in player words. */
  errorMessage: string | null;
  /** No longer on offer: the refusal stands in the button's place. */
  gone: boolean;
  /** The name can take the keyboard's place when a card before it goes away. */
  nameRef?: React.Ref<HTMLHeadingElement>;
}

const TrainerOfferCard: React.FC<TrainerOfferCardProps> = ({
  trainer,
  horseId,
  hiring,
  disabled,
  onHire,
  errorMessage,
  gone,
  nameRef,
}) => {
  const refusalRef = useRefusalFocus(errorMessage);
  const showSpeciality =
    trainer.starLevel === 'expert' && (trainer.speciality ?? '').trim().length > 0;

  return (
    <Surface variant="panel" data-testid={`trainer-card-${trainer.marketplaceId}`}>
      {/* Header */}
      <div className="flex items-start justify-between mb-4">
        <div>
          <h3 ref={nameRef} tabIndex={-1} className="text-lg font-bold text-[var(--text-primary)]">
            <Link
              to={`/trainers/offers/${trainer.marketplaceId}${horseId ? `?horseId=${horseId}` : ''}`}
              className="hover:underline"
              data-testid={`trainer-link-${trainer.marketplaceId}`}
            >
              {trainer.firstName} {trainer.lastName}
            </Link>
          </h3>
          <div className="returning-staff__identity">
            <StaffLevelStars level={trainer.starLevel} />
            <TrainerPersonalityBadge personality={trainer.personality} size="sm" />
          </div>
        </div>
      </div>

      {/* Details */}
      <div className="space-y-2 text-sm border-y border-[var(--glass-border)] py-3 mb-4">
        {/* Hiring is free (Equoria-3kegj); said on the card now that the
                        confirmation box is gone (q230). */}
        <div className="returning-staff__row">
          <span className="text-[var(--text-muted)]">Hiring:</span>
          <span className="font-semibold">Free</span>
        </div>
        <div className="returning-staff__row">
          <span className="text-[var(--text-muted)]">Training fee:</span>
          <span className="font-semibold inline-flex items-center gap-1">
            <Currency amount={trainer.sessionRate} />
            per training
          </span>
        </div>
        <div className="returning-staff__row">
          <span className="text-[var(--text-muted)]">Specializations:</span>
          <span className="text-[10px] text-[var(--text-muted)] italic">
            {showSpeciality ? 'Shown below' : 'Not shown'}
          </span>
        </div>
      </div>

      {/* Known Speciality (expert only) */}
      {showSpeciality && (
        <div className="mb-4">
          <p className="type-label text-[10px] text-[var(--text-muted)] mb-1">
            Known Specializations
          </p>
          <div className="flex flex-wrap gap-1">
            <span className="px-1.5 py-0.5 bg-[var(--badge-rare-bg)] text-[var(--status-rare)] text-[10px] rounded-[var(--radius-sm)]">
              {disciplineLabel(trainer.speciality ?? '')}
            </span>
          </div>
        </div>
      )}

      {/* Bio */}
      <p className="text-xs text-[var(--text-muted)] italic mb-4 line-clamp-2">
        &ldquo;{trainer.bio}&rdquo;
      </p>

      {/* Hire Button */}
      {!gone && (
        <Button
          type="button"
          onClick={onHire}
          disabled={disabled}
          className="returning-staff__hire-button"
          aria-label={`Assign Trainer ${trainer.firstName} ${trainer.lastName}`}
          data-testid={`hire-button-${trainer.marketplaceId}`}
        >
          {hiring ? 'Assigning...' : 'Assign Trainer'}
        </Button>
      )}
      {errorMessage && (
        <div
          ref={refusalRef}
          tabIndex={-1}
          className={gone ? 'returning-staff__taken' : 'returning-staff__error'}
        >
          <InlineError message={errorMessage} />
        </div>
      )}
    </Surface>
  );
};

export default TrainerOfferCard;
