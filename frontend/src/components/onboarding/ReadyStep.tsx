/** The wizard's last step: the horse she is about to start with, and what comes next. */

import React from 'react';
import { HorsePicture } from '@/components/horse/HorsePicture';
import type { Gender } from '@/components/onboarding/BreedSelector';

interface ReadyStepProps {
  horseName: string;
  breedName: string;
  gender: Gender | undefined;
}

export const ReadyStep: React.FC<ReadyStepProps> = ({ horseName, breedName, gender }) => (
  <div className="text-center space-y-5">
    {/* Breed-specific horse image */}
    <div className="flex items-center justify-center">
      <HorsePicture
        imageUrl={null}
        breed={breedName}
        alt={horseName || 'Your new horse'}
        size="birth"
      />
    </div>

    {/* Horse details */}
    {horseName && (
      <div className="inline-flex flex-col items-center gap-1 px-5 py-3 rounded-[var(--radius-xl)] bg-[var(--alpha-gold-primary-10)] border border-[var(--alpha-gold-ember-25)] shadow-[0_0_18px_var(--alpha-gold-primary-8)]">
        <span
          className="text-base font-bold text-[var(--gold-400)]"
          style={{ fontFamily: 'var(--font-body)' }}
        >
          {horseName}
        </span>
        {(breedName || gender) && (
          <span className="text-xs text-[var(--text-muted)] font-[var(--font-body)]">
            {[gender, breedName].filter(Boolean).join(' · ')}
          </span>
        )}
      </div>
    )}

    <div>
      <h2
        className="text-lg font-bold text-[var(--cream)] mb-2"
        style={{ fontFamily: 'var(--font-body)' }}
      >
        Your stable awaits
      </h2>
      <p className="text-[var(--text-muted)] text-sm leading-relaxed max-w-sm mx-auto font-[var(--font-body)]">
        Head to your Stable to view your first horse, then visit the Tack Shop to equip it. A guided
        tour will show you the way — your legend begins now.
      </p>
    </div>

    {/* Next steps */}
    <ul className="space-y-3 text-sm text-left">
      {[
        {
          img: '/images/horses/stableicon.png',
          label: 'View your horse in the stable',
        },
        {
          img: '/images/horses/inventoryicon.png',
          label: 'Equip saddle & bridle',
        },
        {
          img: '/images/horses/showicon.png',
          label: 'Enter your first show',
        },
      ].map(({ img, label }) => (
        <li
          key={label}
          className="flex items-center gap-3 px-3 py-2 rounded-xl bg-[rgba(10,22,50,0.5)] border border-[rgba(100,130,165,0.15)]"
        >
          <img
            src={img}
            alt=""
            className="flex-shrink-0 object-contain w-8 h-8 sm:w-[50px] sm:h-[50px]"
          />
          <div>
            <span className="text-[var(--alpha-cream-80)] font-[var(--font-body)]">{label}</span>
          </div>
        </li>
      ))}
    </ul>
  </div>
);
