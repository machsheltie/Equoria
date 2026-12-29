/** The ring on a phone: the same panel in a window over the book (Equoria-aqxv4.6). */
import { CatalogWindow } from './CatalogWindow';
import { RingPanel, type RingPanelProps } from './RingPanel';

interface RingWindowProps extends Omit<RingPanelProps, 'nameAs'> {
  onClose: () => void;
}

export function RingWindow({ onClose, ...ring }: RingWindowProps) {
  return (
    <CatalogWindow title="In the ring" onClose={onClose}>
      <RingPanel {...ring} nameAs="h3" />
    </CatalogWindow>
  );
}
