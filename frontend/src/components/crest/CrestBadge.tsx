/**
 * CrestBadge (Equoria-rxkkf; Q-DESK-566 A): the small crest that sits beside a player's
 * name. It is decorative (the name beside it is the text), draws nothing without a crest
 * or before the catalog is ready, and never takes space for a crest that is not there.
 */

import { StableCrest } from './StableCrest';
import type { CrestCatalogReady, StoredCrest } from '@/lib/api/crest';

export interface CrestBadgeProps {
  catalog: CrestCatalogReady | null;
  crest: StoredCrest | null | undefined;
}

export function CrestBadge({ catalog, crest }: CrestBadgeProps) {
  if (!catalog || !crest) return null;
  return (
    <span className="crest-badge" data-testid="crest-badge">
      <StableCrest catalog={catalog} document={crest} stored={crest} tier="badge" decorative />
    </span>
  );
}

export default CrestBadge;
