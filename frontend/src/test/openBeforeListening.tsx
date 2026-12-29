/**
 * Opens a page that is drawn but not yet listening, runs `meanwhile`, then lets it listen.
 * React renders a hidden <Activity> without running its effects, so no subscription starts
 * until it is shown: the gap between a page's first render and its subscriptions, held
 * open for as long as the test needs (Equoria-pwx0m).
 */

import React, { Activity } from 'react';
import { render } from '@testing-library/react';

export async function openBeforeListening(
  page: React.ReactElement,
  meanwhile: () => Promise<void>
) {
  const tree = (mode: 'hidden' | 'visible') => <Activity mode={mode}>{page}</Activity>;
  const view = render(tree('hidden'));
  await meanwhile();
  view.rerender(tree('visible'));
  return view;
}
