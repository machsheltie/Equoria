import type { CSSProperties } from 'react';

/** Heard, not seen. Its own style, so the authored pages gain no utility class. */
const unseen: CSSProperties = {
  position: 'absolute',
  width: 1,
  height: 1,
  margin: -1,
  padding: 0,
  overflow: 'hidden',
  clip: 'rect(0 0 0 0)',
  whiteSpace: 'nowrap',
  border: 0,
};

/**
 * Tells a screen reader that a press is being sent (Equoria-r4j5y). The button is off
 * meanwhile, which takes the keyboard off it, so its `aria-busy` is not heard. Keep this on
 * the page while nothing is busy: a live region is heard when its words change, not when it
 * appears.
 */
export default function BusyStatus({ busy, words }: { busy: boolean; words: string }) {
  return (
    <span role="status" style={unseen}>
      {busy ? words : ''}
    </span>
  );
}
