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
import { Surface } from '@/components/ui/Surface';
import type { Horse } from './HorseDetailPageTypes';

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
      <div className="text-center py-12">
        <ShoppingCart className="w-10 h-10 text-[var(--alpha-text-secondary-40)] mx-auto mb-4" />
        <p className="fantasy-body text-[var(--text-secondary)] mb-2">No tack equipped</p>
        <p className="text-sm text-[var(--text-secondary)] mb-4">
          Visit the Tack Shop to equip saddles, bridles, and more.
        </p>
        <Link
          to="/tack-shop"
          className="text-sm text-[var(--gold-primary)] hover:text-[var(--text-primary)] underline transition-colors"
        >
          Go to Tack Shop →
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <h3 className="type-section-heading mb-4">Equipped Tack</h3>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {equippedItems.map(({ key, label }) => {
          const itemName = wornItemName(horse, key, label);
          return (
            <Surface
              key={key}
              variant="subtle"
              className="p-4"
              data-testid={`tack-equipped-${key}`}
            >
              <span className="fantasy-caption text-[var(--text-secondary)] capitalize block mb-1">
                {label}
              </span>
              <p className="fantasy-body text-[var(--text-primary)] text-sm truncate">{itemName}</p>
            </Surface>
          );
        })}
      </div>

      <div className="mt-4 text-right">
        <Link
          to="/tack-shop"
          className="text-sm text-[var(--gold-primary)] hover:text-[var(--text-primary)] underline transition-colors"
        >
          Manage tack in Tack Shop →
        </Link>
      </div>
    </div>
  );
};

export default TackTab;
