/** The ring on a phone: the same panel in a window over the book (Equoria-aqxv4.6). */
import type { ReactNode } from 'react';
import { CatalogWindow } from './CatalogWindow';
import { RingPanel, type RingPanelProps } from './RingPanel';

interface RingWindowProps extends Omit<RingPanelProps, 'nameAs'> {
  onClose: () => void;
  /** Words about other horses, under the panel. */
  children?: ReactNode;
}

export function RingWindow({ onClose, children, ...ring }: RingWindowProps) {
  return (
    <CatalogWindow title="In the ring" onClose={onClose}>
      <RingPanel {...ring} nameAs="h3" />
      {children}
    </CatalogWindow>
  );
}
