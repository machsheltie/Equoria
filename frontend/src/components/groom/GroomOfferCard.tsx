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
import StaffLevelStars from '@/components/common/StaffLevelStars';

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
}

const GroomOfferCard: React.FC<GroomOfferCardProps> = ({
  groom,
  affordable,
  hiring,
  disabled,
  onHire,
  errorMessage,
}) => (
  <Surface variant="panel" data-testid={`groom-card-${groom.marketplaceId}`} className="p-6">
    {/* Groom Header */}
    <div className="flex items-start justify-between mb-4">
      <div>
        <h3 className="text-xl font-bold text-[var(--text-primary)]">
          {groom.firstName} {groom.lastName}
        </h3>
        <div className="flex items-center gap-2 mt-1">
          <StaffLevelStars level={groom.starLevel} />
        </div>
      </div>
      <Star className="w-6 h-6 text-[var(--gold-400)]" aria-hidden="true" />
    </div>

    {/* Groom Details */}
    <div className="space-y-2 mb-4 text-sm border-y border-[var(--glass-border)] py-4">
      <div className="flex justify-between">
        <span className="text-[var(--text-secondary)]">Experience:</span>
        <span className="font-semibold text-[var(--text-primary)]">{groom.experience} years</span>
      </div>
      <div className="flex justify-between items-center">
        <span className="text-[var(--text-secondary)]">Personality:</span>
        <GroomPersonalityBadge personality={groom.personality} />
      </div>
      {/* Owner ruling 2026-10-28 (q228): the groom's star level price each week, however
          many horses they look after. */}
      <div className="flex justify-between">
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
    <Button
      onClick={onHire}
      disabled={!affordable || disabled}
      variant={affordable ? 'default' : 'outline'}
      className="w-full"
      aria-label={`Hire ${groom.firstName} ${groom.lastName}`}
    >
      {hiring ? (
        'Processing...'
      ) : affordable ? (
        <span className="inline-flex items-center gap-1.5">
          Hire for <Currency amount={groom.weeklyFee} />
        </span>
      ) : (
        'Insufficient Funds'
      )}
    </Button>
    {errorMessage && <InlineError message={errorMessage} className="mt-3" />}
  </Surface>
);

export default GroomOfferCard;
