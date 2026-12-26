import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';
// One-time cleanup: remove orphaned urt-seen-<id> keys left by pre-L7 implementation.
// Safe: wrapped, idempotent, runs before React renders (Equoria-o7c0x C).
import { purgeOrphanedUrtSeenKeys } from './lib/traitEventSeen';
import { installStaleBuildReload } from './lib/staleBuildReload';
import { preloadPage } from './lib/preloadPage';
purgeOrphanedUrtSeenKeys();
// A deploy removes the old build's chunks; reload once (guarded) instead of crashing (Equoria-bvddn.32).
installStaleBuildReload();
// After it, so a missing page file still gets that one reload (Equoria-h7c4n).
void preloadPage();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
