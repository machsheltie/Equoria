/**
 * BreedPicture: how a breed looks in the breed chooser (Equoria-6877c). A breed
 * painted in every color shows its Standard Bay, or another of its colors where it
 * has no bay; any other shows the silhouette of its body type, so the breeds
 * without a painting are not all alike (Equoria-x83v4).
 */

import { getBreedCategoryPlaceholder, getBreedColorPicture } from '@/lib/breed-images';
import { cn } from '@/lib/utils';
import './breedPicture.css';

export function BreedPicture({ breedName, size }: { breedName: string; size: 'card' | 'row' }) {
  const colorPicture = getBreedColorPicture(breedName);
  return (
    <div
      className={cn(
        'breed-picture',
        `breed-picture--${size}`,
        colorPicture && 'breed-picture--standing'
      )}
    >
      <img
        src={colorPicture ?? getBreedCategoryPlaceholder(breedName)}
        alt={breedName}
        loading="lazy"
      />
    </div>
  );
}
