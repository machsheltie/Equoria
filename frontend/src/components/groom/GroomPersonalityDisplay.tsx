/**
 * GroomPersonalityDisplay Component
 *
 * The groom personality's name and its one-line description, and nothing else
 * (owner ruling Q-DESK-1101 A).
 */

import React from 'react';
import { getPersonalityInfo } from '../../types/groomPersonality';

interface GroomPersonalityDisplayProps {
  personality: string;
}

const GroomPersonalityDisplay: React.FC<GroomPersonalityDisplayProps> = ({ personality }) => {
  const info = getPersonalityInfo(personality);

  return (
    <div
      className="rounded-lg border border-[rgba(37,99,235,0.3)] overflow-hidden"
      data-testid="personality-display"
      aria-label={`Personality display: ${info.label}`}
    >
      <div className={`px-4 py-3 flex items-center gap-3 ${info.colorClass}`}>
        <span className="text-2xl" role="img" aria-hidden="true">
          {info.icon}
        </span>
        <div>
          <h4 className="font-bold text-base" data-testid="personality-label">
            {info.label} Personality
          </h4>
          <p className="text-xs opacity-80" data-testid="personality-description">
            {info.description}
          </p>
        </div>
      </div>
    </div>
  );
};

export default GroomPersonalityDisplay;
