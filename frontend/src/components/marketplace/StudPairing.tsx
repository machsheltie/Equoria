/**
 * "Breed · 500 EQ" or "Request · 500 EQ" in the ring (Equoria-aqxv4.6): the horse page's
 * own mare list and rules, with the short words of the approved picture. Choosing the mare
 * is the one click. The player's own stallion is free and keeps the horse page's words.
 */
import BreedToStallion from '@/pages/horse-detail/stud/BreedToStallion';
import type { MarketplaceSearchHorse } from '@/lib/api-client';
import { inEq } from '@/lib/utils/saleCatalogFilters';
import '@/styles/horsePage.css';
import '@/styles/horseTackRoom.css';
import '@/styles/studBreeding.css';
import './ringPanel.css';

interface StudPairingProps {
  stallion: MarketplaceSearchHorse;
  terms: NonNullable<MarketplaceSearchHorse['stud']>;
}

export function StudPairing({ stallion, terms: { mode, fee } }: StudPairingProps) {
  const { id, name, breed, owner, isOwnHorse } = stallion;
  return (
    <BreedToStallion
      stallion={{ id, name, breed }}
      kind={isOwnHorse ? 'own' : mode}
      fee={fee}
      ownerName={owner.username}
      buttonClass="ring-panel__button"
      label={isOwnHorse ? undefined : `${mode === 'private' ? 'Request' : 'Breed'} · ${inEq(fee)}`}
    />
  );
}
