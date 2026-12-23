/**
 * HorsePicture: a horse's picture in a small frame (Equoria-3tg70).
 *
 * The frame has the paintings' own 4:3 shape, so the whole horse shows, nose to
 * tail; a picture of another shape stands inside it, never cropped or squashed.
 * A color picture has no background: the frame gives it a lamplit wall to stand
 * against, with its hooves on the lower edge (Equoria-6877c).
 * Use it wherever a horse appears small. Leave `size` out when the caller's own
 * class sets the width (see horsePicture.css).
 */

import type { ComponentProps } from 'react';
import { getHorseImage } from '@/lib/breed-images';
import { findColorPicture } from '@/lib/horseStallImage';
import { cn } from '@/lib/utils';
import './horsePicture.css';

const placeholderPicture = '/images/horse-placeholder.png';

interface HorsePictureProps {
  imageUrl: string | null | undefined;
  breed: Parameters<typeof getHorseImage>[1];
  /** Empty when the horse's name is beside the picture. */
  alt: string;
  size?: 'row' | 'profile' | 'listing' | 'card' | 'home' | 'dialog' | 'birth';
  className?: string;
  loading?: ComponentProps<'img'>['loading'];
}

export function HorsePicture({
  imageUrl,
  breed,
  alt,
  size,
  className,
  loading,
}: HorsePictureProps) {
  const src = getHorseImage(imageUrl, breed);
  return (
    <span
      className={cn(
        'horse-picture',
        findColorPicture(src) && 'horse-picture--standing',
        size && `horse-picture--${size}`,
        className
      )}
    >
      <img
        src={src}
        alt={alt}
        loading={loading}
        onError={(event) => {
          const img = event.currentTarget;
          // Once only: a missing placeholder must not be asked for again and again.
          if (!img.src.includes(placeholderPicture)) img.src = placeholderPicture;
        }}
      />
    </span>
  );
}
