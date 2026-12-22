/**
 * ReturningStaffCard — one rider or groom back for hire (Equoria-266h7).
 *
 * Owner rulings 2026-10-28: a released or unpaid staff member returns at its current
 * level with what it has revealed intact (q177); the card shows its name, stars,
 * personality and ONLY its revealed items, as authored words (never stored codes);
 * hiring is one click with the weekly price on the button and no confirmation (q230).
 * Owner ruling 2026-10-29 (q284, Equoria-hwboq): the card sits in the same hire list
 * as the newly generated staff, with no separate section.
 */

import React, { useEffect, useRef } from 'react';
import { Button } from '@/components/ui/button';
import { Surface } from '@/components/ui/Surface';
import Currency from '@/components/ui/Currency';
import { InlineError } from '@/components/ui/state';
import StaffLevelStars from '@/components/common/StaffLevelStars';
import type { StaffGrowthItem, StaffGrowthView } from '@/lib/api/types';
import '@/styles/returningStaff.css';

export interface ReturningStaffCardProps {
  testId: string;
  name: string;
  starLevel: string | null | undefined;
  /** The personality badge (already an authored label). */
  personality: React.ReactNode;
  growth?: StaffGrowthView;
  bio?: string | null;
  weeklyPrice: number;
  affordable: boolean;
  /** This card's hire is in flight. */
  hiring: boolean;
  /** Any hire on the page is in flight. */
  disabled: boolean;
  onHire: () => void;
  /** The refusal of this card's last hire, already in player words. */
  errorMessage?: string | null;
  /** Somebody else has them: the refusal stands in the Hire button's place. */
  taken?: boolean;
  /** The name can take the keyboard's place when a card before it goes away. */
  nameRef?: React.Ref<HTMLHeadingElement>;
}

function noteModifier(item: StaffGrowthItem): string {
  if (item.note === 'Favorite') return 'favorite';
  return item.sign === 'negative' ? 'weakness' : 'strength';
}

const RevealedItems: React.FC<{ growth?: StaffGrowthView }> = ({ growth }) => {
  const groups = (growth?.categories ?? []).filter((c) => c.revealed.length > 0);
  return (
    <div className="returning-staff__reveals" data-testid="returning-staff-reveals">
      <h4 className="returning-staff__reveals-heading">Discovered so far</h4>
      {groups.length === 0 ? (
        <p className="returning-staff__nothing">Nothing revealed yet.</p>
      ) : (
        groups.map((group) => (
          <dl className="returning-staff__reveal-group" key={group.label}>
            <dt className="returning-staff__reveal-kind">{group.label}</dt>
            <dd className="returning-staff__reveal-items">
              {group.revealed.map((item) => (
                <span className="returning-staff__reveal" key={`${item.label}-${item.note}`}>
                  {item.label}
                  <span
                    className={`returning-staff__reveal-note returning-staff__reveal-note--${noteModifier(item)}`}
                  >
                    ({item.note})
                  </span>
                </span>
              ))}
            </dd>
          </dl>
        ))
      )}
    </div>
  );
};

const ReturningStaffCard: React.FC<ReturningStaffCardProps> = ({
  testId,
  name,
  starLevel,
  personality,
  growth,
  bio,
  weeklyPrice,
  affordable,
  hiring,
  disabled,
  onHire,
  errorMessage,
  taken = false,
  nameRef,
}) => {
  const refusalRef = useRef<HTMLDivElement>(null);
  // The pressed button is switched off during the hire, and gone when somebody else was
  // first, so the browser drops the player's place: the refusal takes it, and is in view.
  useEffect(() => {
    if (errorMessage && document.activeElement === document.body) refusalRef.current?.focus();
  }, [errorMessage]);

  return (
    <Surface variant="panel" data-testid={testId} className="returning-staff__card">
      <div>
        <h3 ref={nameRef} tabIndex={-1} className="returning-staff__name">
          {name}
        </h3>
        <div className="returning-staff__identity">
          <StaffLevelStars level={starLevel} />
          {personality}
        </div>
      </div>

      <RevealedItems growth={growth} />

      {bio && <p className="returning-staff__bio">&ldquo;{bio}&rdquo;</p>}

      <div className="returning-staff__hire">
        {!taken && (
          <Button
            type="button"
            onClick={onHire}
            disabled={!affordable || disabled}
            aria-busy={hiring || undefined}
            className="returning-staff__hire-button"
            aria-label={`Hire ${name}, ${weeklyPrice.toLocaleString('en-US')} EQ a week`}
            data-testid={`${testId}-hire`}
          >
            {hiring ? (
              'Hiring...'
            ) : (
              <span className="returning-staff__price">
                Hire — <Currency amount={weeklyPrice} /> /wk
              </span>
            )}
          </Button>
        )}
        {!affordable && !taken && (
          <p className="returning-staff__short">Your balance doesn&rsquo;t cover a week yet.</p>
        )}
        {errorMessage && (
          <div
            ref={refusalRef}
            tabIndex={-1}
            className={taken ? 'returning-staff__taken' : 'returning-staff__error'}
          >
            <InlineError message={errorMessage} />
          </div>
        )}
      </div>
    </Surface>
  );
};

export default ReturningStaffCard;
