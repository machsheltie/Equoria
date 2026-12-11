/**
 * TintedLayer (Equoria-e31ko.2; design draft CU-05): one painted layer, optionally tinted.
 * A neutral gray layer takes its color from the swatch it is tinted with (the layer's own
 * alpha is the mask, the swatch multiplies over the gray shading). A layer that fails to
 * load is hidden rather than shown broken. Paths come from the server's catalog.
 */

import { useState } from 'react';
import '@/styles/identity.css';

export interface TintedLayerProps {
  path: string;
  /** A hex swatch to tint with; leave out for an untinted layer. */
  tint?: string;
  /** Which layer this is, for tests and styling. */
  name: string;
}

export function TintedLayer({ path, tint, name }: TintedLayerProps) {
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  return (
    <span
      className={tint ? 'identity-layer identity-layer--tinted' : 'identity-layer'}
      data-layer={name}
      style={
        tint
          ? ({
              '--identity-tint': tint,
              '--identity-mask': `url(${JSON.stringify(path)})`,
            } as React.CSSProperties)
          : undefined
      }
    >
      <img src={path} alt="" draggable={false} onError={() => setFailed(true)} />
    </span>
  );
}

export default TintedLayer;
