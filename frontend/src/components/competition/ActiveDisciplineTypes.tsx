/**
 * ActiveDisciplineTypes (Equoria-glwx5, Vol 13 row 9)
 *
 * Says in plain words which kinds of show a horse is currently showing in, on
 * the horse page and on the show entry screen, so the player learns it before
 * a new kind is refused. Authored words only: the type names, never a count,
 * never "3/3". Quiet while loading or if the read fails (the entry check still
 * decides; this line only informs).
 */

import React from 'react';
import { useActiveDisciplineTypes } from '@/hooks/api/useActiveDisciplineTypes';
import '@/styles/horsePage.css';

/** "Dressage", "Dressage and Racing", "Dressage, Racing and Show Jumping". */
export function listTypes(types: readonly string[]): string {
  if (types.length <= 1) return types.join('');
  return `${types.slice(0, -1).join(', ')} and ${types[types.length - 1]}`;
}

export const ActiveDisciplineTypes: React.FC<{ horseId: number; className?: string }> = ({
  horseId,
  className = 'horse-page-quiet',
}) => {
  const { data } = useActiveDisciplineTypes(horseId);
  if (!data) return null;
  return (
    <p className={className} data-testid="active-discipline-types">
      {data.length === 0 ? 'Not entered in any show yet.' : `Showing in ${listTypes(data)}.`}
    </p>
  );
};

export default ActiveDisciplineTypes;
