/**
 * The horse a player shows on a Horse Sales thread (Equoria-m2jpv.2, owner ruling
 * Q-DESK-910 A). The server works the card out at every read, so a price, a sale or a
 * withdrawal shows on the next visit. Deals happen only in the Marketplace: an offered
 * horse has one link there, any other state is one plain line. A sold horse has no name
 * here, because its new owner may have renamed it.
 */

import React from 'react';
import { Link } from 'react-router';
import Currency from '@/components/ui/Currency';
import { HorsePicture } from '@/components/horse/HorsePicture';
import type { SalesHorseCard as SalesHorse } from '@/lib/api/forum';
import type { HorseTerms } from '@/lib/utils/horseListing';
import { defaultMarketplaceFilters, paramsFromFilters } from '@/lib/utils/marketplaceSearchParams';
import '@/styles/salesHorse.css';

/** "All horses" is the one search that finds a horse for its owner and everyone else alike. */
function marketplaceLink(horseId: number): string {
  const search = paramsFromFilters({
    ...defaultMarketplaceFilters,
    forSale: false,
    atStud: false,
    horseId,
  });
  return `/marketplace/horses?${search}`;
}

export function salesHorseFacts(horse: {
  breed: string;
  age: number;
  sex: string;
  color: string | null | undefined;
}): string {
  return [horse.breed, `${horse.age} yr`, horse.sex, horse.color].filter(Boolean).join(' · ');
}

export const SalesHorseTerms: React.FC<HorseTerms> = ({ sale, stud }) => (
  <dl className="sales-horse-terms">
    {sale && (
      <div>
        <dt>For sale</dt>
        <dd>
          <Currency amount={sale.price} />
        </dd>
      </div>
    )}
    {stud && (
      <div>
        <dt>{stud.mode === 'public' ? 'Public Stud' : 'Private Stud'}</dt>
        <dd>
          <Currency amount={stud.fee} />
        </dd>
      </div>
    )}
  </dl>
);

function noticeFor(card: Exclude<SalesHorse, { state: 'listed' }>): string {
  if (card.state === 'sold') return 'This horse has been sold.';
  if (card.state === 'retired') return `${card.name} has retired.`;
  return `${card.name ?? 'This horse'} is not for sale or at stud right now.`;
}

export const SalesHorseCard: React.FC<{ card: SalesHorse }> = ({ card }) => {
  if (card.state !== 'listed') {
    return (
      <section className="sales-horse sales-horse--notice" aria-label="The horse in this thread">
        <p>{noticeFor(card)}</p>
      </section>
    );
  }
  return (
    <section className="sales-horse" aria-label="The horse in this thread">
      <HorsePicture
        imageUrl={card.imageUrl}
        breed={card.breed}
        alt=""
        className="sales-horse__picture"
      />
      <div className="sales-horse__words">
        <h2 className="sales-horse__name">{card.name}</h2>
        <p className="sales-horse__facts">{salesHorseFacts(card)}</p>
      </div>
      <div className="sales-horse__offer">
        <SalesHorseTerms sale={card.sale} stud={card.stud} />
        <Link to={marketplaceLink(card.horseId)} className="sales-horse__link">
          See {card.name} in the Marketplace
        </Link>
      </div>
    </section>
  );
};
