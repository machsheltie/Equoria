/**
 * FoalBirthCard: the card that shows once, the first time a player opens a new
 * foal (Equoria-c72yq, owner ruling Q-DESK-858 A). An authored game moment, not a
 * routine dialog: the foal is the payload. It carries only: portrait, sex, coat
 * and markings, the server's mane, tail and feathering words when it sends any
 * (Q-DESK-1012 A), both parents, and any trait the foal shows at birth. Never
 * odds, genotype, or a hidden trait.
 *
 * It stays until the player continues (button, Escape or Back); it does not
 * time out, because it is the only time it is shown. Reduced motion removes the
 * entrance only; the card is the same.
 */

import React, { useRef } from 'react';
import { createPortal } from 'react-dom';
import { useBackClosesDialog } from '@/hooks/useBackClosesDialog';
import { useDialogFocus } from '@/hooks/useDialogFocus';
import { useDismissFoalBirthCard, useFoalBirthCard } from '@/hooks/api/useFoalBirthCard';
import type { FoalBirthCardData } from '@/hooks/api/useFoalBirthCard';
import { Button } from '@/components/ui/button';
import { HorsePicture } from '@/components/horse/HorsePicture';
import MarkingsPanel from '@/components/horse/MarkingsPanel';
import { colorWithShade } from '@/lib/coatColor';
import '@/styles/foalBirthCard.css';

interface CardProps {
  card: FoalBirthCardData;
  breed: string;
  onContinue: () => void;
  /** True when the last Continue did not reach the server; the card is still open. */
  dismissFailed?: boolean;
}

export const FoalBirthCardView: React.FC<CardProps> = ({
  card,
  breed,
  onContinue,
  dismissFailed = false,
}) => {
  useBackClosesDialog(true, onContinue);
  const overlayRef = useRef<HTMLDivElement>(null);
  useDialogFocus(overlayRef, true);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') onContinue();
  };

  return createPortal(
    <div
      ref={overlayRef}
      tabIndex={-1}
      className="foal-birth-card__overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="foal-birth-card-title"
      data-testid="foal-birth-card"
      onKeyDown={onKeyDown}
    >
      <div className="foal-birth-card__card">
        <h2 id="foal-birth-card-title" className="foal-birth-card__title">
          A foal is born
        </h2>
        <HorsePicture
          imageUrl={card.imageUrl}
          breed={breed}
          alt="The new foal"
          size="birth"
          className="foal-birth-card__portrait"
        />
        <dl className="foal-birth-card__facts">
          <div>
            <dt>Sex</dt>
            <dd data-testid="foal-birth-card-sex">{card.sex}</dd>
          </div>
          <div>
            <dt>Coat</dt>
            <dd data-testid="foal-birth-card-coat">
              {colorWithShade(card.colorName, card.shade, card.whitePattern)}
            </dd>
          </div>
          <div>
            <dt>Markings</dt>
            <dd data-testid="foal-birth-card-markings">
              <MarkingsPanel markings={card.markings} inline />
            </dd>
          </div>
          {card.hairLines?.map((line) => (
            <div key={line.label}>
              <dt>{line.label}</dt>
              <dd>{line.value}</dd>
            </div>
          ))}
          <div>
            <dt>Sire</dt>
            <dd data-testid="foal-birth-card-sire">{card.sire?.name ?? 'not recorded'}</dd>
          </div>
          <div>
            <dt>Dam</dt>
            <dd data-testid="foal-birth-card-dam">{card.dam?.name ?? 'not recorded'}</dd>
          </div>
          {card.traits.length > 0 && (
            <div>
              <dt>Shows at birth</dt>
              <dd data-testid="foal-birth-card-traits">
                {card.traits.map((t) => t.name).join(', ')}
              </dd>
            </div>
          )}
        </dl>
        {dismissFailed && (
          <p role="alert" className="foal-birth-card__retry" data-testid="foal-birth-card-retry">
            That didn&apos;t go through. Please try again.
          </p>
        )}
        <Button type="button" onClick={onContinue} data-testid="foal-birth-card-continue">
          Continue
        </Button>
      </div>
    </div>,
    document.body
  );
};

interface GateProps {
  horseId: number;
  breed: string;
  /** Only an owner opening a foal asks; visitors and grown horses never do. */
  eligible: boolean;
}

/** Asks for the card when a foal is opened and shows it until the player continues. */
const FoalBirthCard: React.FC<GateProps> = ({ horseId, breed, eligible }) => {
  const { data } = useFoalBirthCard(horseId, eligible);
  const dismiss = useDismissFoalBirthCard(horseId);
  const [dismissedFor, setDismissedFor] = React.useState<number | null>(null);
  const [dismissFailed, setDismissFailed] = React.useState(false);
  if (!data?.card || dismissedFor === horseId) return null;
  return (
    <FoalBirthCardView
      card={data.card}
      breed={breed}
      dismissFailed={dismissFailed}
      onContinue={() => {
        // Hide at once; the dismissal is recorded so a reload does not show it again.
        // If the record fails, the card comes back with a retry line until it is recorded.
        setDismissedFor(horseId);
        setDismissFailed(false);
        dismiss.mutate(undefined, {
          onError: () => {
            setDismissedFor(null);
            setDismissFailed(true);
          },
        });
      }}
    />
  );
};

export default FoalBirthCard;
