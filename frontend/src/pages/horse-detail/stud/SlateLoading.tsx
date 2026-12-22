/**
 * A section still being read, on the horse page's slate (Equoria-mz0at.10):
 * the shared turning ring and "Loading…", with what is loading said aloud.
 */

import React from 'react';
import '@/styles/horsePage.css';
import '@/styles/horseTackRoom.css';

const SlateLoading: React.FC<{ label: string }> = ({ label }) => (
  <div className="horse-page-loading" role="status" aria-live="polite" aria-label={label}>
    <span className="tack-room__spoken">{label}</span>
    <span aria-hidden="true">Loading…</span>
  </div>
);

export default SlateLoading;
