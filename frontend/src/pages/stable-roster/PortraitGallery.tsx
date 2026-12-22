/**
 * PortraitGallery — every horse in the open barn, each in its own bay
 * (Equoria-1sx3d.6; wireframe F2).
 *
 * One continuous collection: every bay is in the page, with no pages and no
 * "show more". The browser skips drawing the bays that are off screen
 * (portrait.css) and fetches each picture as it comes near.
 *
 * Give it the horses already chosen and in order, inside RosterFrame. Not used
 * by the live page yet; Equoria-1sx3d.9 puts it on /stable.
 */
import { PortraitBay, type PortraitHorse, type PortraitStates } from './PortraitBay';
import { RosterBays } from './RosterFrame';
import './portrait.css';

export interface PortraitGalleryProps<Horse extends PortraitHorse> {
  horses: Horse[];
  /** The three words for a horse. */
  statesOf: (horse: Horse) => PortraitStates;
}

export function PortraitGallery<Horse extends PortraitHorse>({
  horses,
  statesOf,
}: PortraitGalleryProps<Horse>) {
  return (
    <div className="roster-gallery">
      {/* The role is written out because Safari drops it from a list with no bullets. */}
      <RosterBays role="list" aria-label="Horses">
        {horses.map((horse) => (
          <PortraitBay key={horse.id} horse={horse} states={statesOf(horse)} />
        ))}
      </RosterBays>
    </div>
  );
}
