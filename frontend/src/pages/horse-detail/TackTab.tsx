/**
 * TackTab — lists equipped tack items. Tack does not degrade with use,
 * so no condition / repair UI here.
 * Equoria-kdduk: extracted from HorseDetailPage.tsx.
 *
 * Equoria-67wi8: each item reads by its authored name, which the horse page
 * read sends in `tackNames` from the tack catalogue. Players never see a stored
 * id (owner ruling 2026-10-23): an item the server could not name reads
 * "Unnamed <slot>".
 */

import React from 'react';
import { Link } from 'react-router';
import { ShoppingCart } from 'lucide-react';
import type { Horse } from './HorseDetailPageTypes';
import '@/styles/horsePage.css';
import '@/styles/horseTackRoom.css';

const tackDisplayCategories = [
  { key: 'saddle', label: 'Saddle' },
  { key: 'bridle', label: 'Bridle' },
  { key: 'halter', label: 'Halter' },
  { key: 'leadRope', label: 'Lead Rope' },
  { key: 'saddlePad', label: 'Saddle Pad' },
  { key: 'legWraps', label: 'Leg Wraps' },
  { key: 'reins', label: 'Reins' },
  { key: 'girth', label: 'Girth' },
  { key: 'breastplate', label: 'Breastplate' },
];

/** The worn item's authored name, or an unnamed piece of its slot. */
function wornItemName(horse: Horse, key: string, label: string): string {
  const name = horse.tackNames?.[key];
  return typeof name === 'string' && name.trim() !== '' ? name : `Unnamed ${label.toLowerCase()}`;
}

const TackTab: React.FC<{ horse: Horse }> = ({ horse }) => {
  const tack = horse.tack;

  const equippedItems = tackDisplayCategories.filter(
    ({ key }) => tack && typeof tack[key] === 'string'
  );

  if (!tack || equippedItems.length === 0) {
    return (
      <div className="tack-room__empty">
        <ShoppingCart className="tack-room__empty-mark" aria-hidden="true" />
        <p className="horse-page-text">No tack equipped</p>
        <p className="horse-page-quiet">Visit the Tack Shop to equip saddles, bridles, and more.</p>
        <Link to="/tack-shop" className="horse-page-link horse-page-link--standalone">
          Go to Tack Shop →
        </Link>
      </div>
    );
  }

  return (
    <div>
      <h3 className="horse-page-title">Equipped Tack</h3>
      <dl className="horse-page-ledger horse-page-ledger--paired">
        {equippedItems.map(({ key, label }) => (
          <div key={key} className="horse-page-ledger__row" data-testid={`tack-equipped-${key}`}>
            <dt className="horse-page-ledger__label">{label}</dt>
            <dd className="horse-page-ledger__value">{wornItemName(horse, key, label)}</dd>
          </div>
        ))}
      </dl>

      <p className="tack-room__shop-line">
        <Link to="/tack-shop" className="horse-page-link horse-page-link--standalone">
          Manage tack in Tack Shop →
        </Link>
      </p>
    </div>
  );
};

export default TackTab;
