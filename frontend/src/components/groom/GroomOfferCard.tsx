/**
 * One new groom for hire, in the hire list beside the grooms back for hire. One click hires,
 * with the first week's fee on the button (owner rulings 2026-10-28, q228 and q230).
 */

import React from 'react';
import { Star } from 'lucide-react';
import type { MarketplaceGroom } from '@/lib/api-client';
import GroomPersonalityBadge from './GroomPersonalityBadge';
import { Button } from '@/components/ui/button';
import { Surface } from '@/components/ui/Surface';
import Currency from '@/components/ui/Currency';
import { InlineError } from '@/components/ui/state';
import { useRefusalFocus } from '@/hooks/useRefusalFocus';
import StaffLevelStars from '@/components/common/StaffLevelStars';
import '@/styles/returningStaff.css';

interface GroomOfferCardProps {
  groom: MarketplaceGroom;
  affordable: boolean;
  /** This card's hire is in flight. */
  hiring: boolean;
  /** Any hire on the page is in flight. */
  disabled: boolean;
  onHire: () => void;
  /** The refusal of this card's last hire, already in player words. */
  errorMessage: string | null;
  /** No longer on offer: the refusal stands in the Hire button's place. */
  gone: boolean;
  /** The name can take the keyboard's place when a card before it goes away. */
  nameRef?: React.Ref<HTMLHeadingElement>;
}

const GroomOfferCard: React.FC<GroomOfferCardProps> = ({
  groom,
  affordable,
  hiring,
  disabled,
  onHire,
  errorMessage,
  gone,
  nameRef,
}) => {
  const refusalRef = useRefusalFocus(errorMessage);
  return (
    <Surface variant="panel" data-testid={`groom-card-${groom.marketplaceId}`} className="p-6">
      {/* Groom Header */}
      <div className="flex items-start justify-between mb-4">
        <div>
          <h3 ref={nameRef} tabIndex={-1} className="text-xl font-bold text-[var(--text-primary)]">
            {groom.firstName} {groom.lastName}
          </h3>
          <div className="returning-staff__identity">
            <StaffLevelStars level={groom.starLevel} />
          </div>
        </div>
        <Star className="w-6 h-6 text-[var(--gold-400)]" aria-hidden="true" />
      </div>

      {/* Groom Details */}
      <div className="space-y-2 mb-4 text-sm border-y border-[var(--glass-border)] py-4">
        <div className="returning-staff__row">
          <span className="text-[var(--text-secondary)]">Experience:</span>
          <span className="font-semibold text-[var(--text-primary)]">{groom.experience} years</span>
        </div>
        <div className="returning-staff__row">
          <span className="text-[var(--text-secondary)]">Personality:</span>
          <GroomPersonalityBadge personality={groom.personality} />
        </div>
        {/* Owner ruling 2026-10-28 (q228): the groom's star level price each week, however
          many horses they look after. */}
        <div className="returning-staff__row">
          <span className="text-[var(--text-secondary)]">Weekly fee:</span>
          <span className="font-bold inline-flex items-center gap-1">
            <Currency amount={groom.weeklyFee} />
            /wk
          </span>
        </div>
      </div>

      {/* Bio */}
      <p className="text-sm text-[var(--text-secondary)] mb-6 line-clamp-2 italic">"{groom.bio}"</p>

      {/* Hire Button */}
      {!gone && (
        <Button
          onClick={onHire}
          // The pressed button keeps the keyboard while its hire runs: aria-disabled, as a
          // disabled button loses it (Equoria-4ixyu.2). The page refuses a second press.
          disabled={!hiring && (!affordable || disabled)}
          aria-disabled={hiring || undefined}
          variant={affordable ? 'default' : 'outline'}
          className="returning-staff__hire-button"
          aria-label={`Hire ${groom.firstName} ${groom.lastName}`}
        >
          {hiring ? (
            'Processing...'
          ) : affordable ? (
            <span className="returning-staff__price">
              Hire for <Currency amount={groom.weeklyFee} />
            </span>
          ) : (
            'Insufficient Funds'
          )}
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

export default GroomOfferCard;
