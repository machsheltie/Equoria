/**
 * Where a part's own words are drawn (Equoria-aqxv4.7). In the ring beside the Sale Catalog the
 * menu at the foot of the screen lies over whatever stands under the buttons, so words and the
 * mare list stand above them there. Anywhere else they stay where the part itself has them.
 */
import { createContext, useContext, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/** Undefined: in the part itself. Null: the place is only being drawn, and nothing is said yet. */
const Place = createContext<HTMLElement | null | undefined>(undefined);

export const ToldPlace = Place.Provider;
export const useToldPlace = () => useContext(Place);

export function Told({ children }: { children: ReactNode }) {
  const place = useToldPlace();
  if (place === undefined) return <>{children}</>;
  return place && createPortal(children, place);
}
