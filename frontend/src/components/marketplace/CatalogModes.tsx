/** The Sale Catalog's four choices: All offers, For sale, At stud, All horses (Q-DESK-1251 A). */
import type { ChangeSearch } from '@/hooks/useCatalogSearch';
import type { MarketplaceSearchFilters } from '@/lib/api-client';
import { catalogModeOf, catalogModes, withCatalogMode } from '@/lib/utils/saleCatalogFilters';
import './saleCatalog.css';

/** Both from `useCatalogSearch`, which every part of the catalog shares. */
export interface CatalogPartProps {
  filters: MarketplaceSearchFilters;
  onChange: ChangeSearch;
}

interface CatalogModesProps extends CatalogPartProps {
  /** The shortlist lies over the results: none of the four is open until one is pressed. */
  isShortlistOpen?: boolean;
}

export function CatalogModes({ filters, onChange, isShortlistOpen }: CatalogModesProps) {
  const chosen = isShortlistOpen ? undefined : catalogModeOf(filters);
  return (
    <div className="catalog-modes" role="group" aria-label="Show">
      {catalogModes.map(({ mode, label }) => (
        <button
          key={mode}
          type="button"
          className="catalog-modes__mode"
          aria-pressed={mode === chosen}
          onClick={() => onChange((before) => withCatalogMode(before, mode))}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
