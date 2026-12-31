/**
 * "Breed · 500 EQ" or "Request · 500 EQ" in the ring (Equoria-aqxv4.6): the horse page's
 * own mare list and rules, with the short words of the approved picture. Choosing the mare
 * is the one click. The player's own stallion is free and keeps the horse page's words.
 */
import BreedToStallion from '@/pages/horse-detail/stud/BreedToStallion';
import type { ApiError, MarketplaceSearchHorse } from '@/lib/api-client';
import { inEq } from '@/lib/utils/saleCatalogFilters';
import { priceLetters } from './priceLetters';
import '@/styles/horsePage.css';
import '@/styles/horseTackRoom.css';
import '@/styles/studBreeding.css';
import './ringPanel.css';

interface StudPairingProps {
  stallion: MarketplaceSearchHorse;
  terms: NonNullable<MarketplaceSearchHorse['stud']>;
  onRefused: (error: ApiError, press: number) => void;
  /** These are BreedToStallion's own. */
  onTold: (press: number) => void;
  isAnswerOnly: boolean;
  isLeftStudSaid: boolean;
}

export function StudPairing({ stallion, terms: { mode, fee }, ...rest }: StudPairingProps) {
  const { id, name, breed, owner, isOwnHorse } = stallion;
  const label = `${mode === 'private' ? 'Request' : 'Breed'} · ${inEq(fee)}`;
  return (
    <div className="ring-panel__stud" style={priceLetters(label)}>
      <BreedToStallion
        stallion={{ id, name, breed }}
        kind={isOwnHorse ? 'own' : mode}
        fee={fee}
        ownerName={owner.username}
        {...rest}
        buttonClass={`ring-panel__button${isOwnHorse ? '' : ' ring-panel__button--priced'}`}
        label={isOwnHorse ? undefined : label}
      />
    </div>
  );
}
