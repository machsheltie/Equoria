/**
 * Settings constants + shared Toggle (extracted from SettingsPage — Equoria-qk3vi)
 *
 * The reusable Toggle switch, the sidebar `sections` config, the
 * defaultPreferences baseline, and the display key union.
 * Extracted verbatim so the page container and its section components share
 * one source of truth. Uses JSX (section icons + Toggle) so this is .tsx.
 */

import React from 'react';
import '@/styles/settings.css';
import { User, Monitor, Volume2, UserX } from 'lucide-react';
import { Switch } from '@/components/ui/form';
import type { UserPreferences } from '@/lib/api-client';

export interface ToggleProps {
  checked: boolean;
  onChange: (_checked: boolean) => void;
  label: string;
  description?: string;
  testId?: string;
}

/**
 * Toggle — settings row composing the canonical Switch (Equoria-o5hub.22).
 * The local hand-rolled switch button was replaced by the design-system
 * Switch primitive; this wrapper only owns the label/description row layout.
 * The wrapping <label> keeps implicit label→control activation (clicking the
 * text toggles the switch), matching the pre-migration behavior, and the
 * e2e contract (`[data-testid] button[role="switch"]`) is preserved because
 * Switch renders a button[role=switch].
 */
export const Toggle: React.FC<ToggleProps> = ({
  checked,
  onChange,
  label,
  description,
  testId,
}) => (
  <label className="settings-switch" data-testid={testId}>
    <div className="settings-switch__copy">
      <p className="settings-switch__title text-role-primary">{label}</p>
      {description && (
        <p className="settings-note settings-switch__description text-role-muted">{description}</p>
      )}
    </div>
    <Switch checked={checked} onCheckedChange={onChange} aria-label={label} />
  </label>
);

export interface SettingsSection {
  id: string;
  title: string;
  icon: React.ReactNode;
}

export const sections: SettingsSection[] = [
  { id: 'account', title: 'Account', icon: <User className="settings-nav__icon" /> },
  { id: 'display', title: 'Display', icon: <Monitor className="settings-nav__icon" /> },
  { id: 'sound', title: 'Sound', icon: <Volume2 className="settings-nav__icon" /> },
  // Equoria-10fyr (BF-09B-10): undo a mute or block made from a post or message.
  { id: 'blocked', title: 'Muted & Blocked', icon: <UserX className="settings-nav__icon" /> },
];

/**
 * Defaults applied when the account has never saved a preference. Kept in
 * sync with the server's ALLOWED_PREFERENCE_KEYS (Story 21S-5).
 */
export const defaultPreferences: UserPreferences = {
  emailCompetition: true,
  emailBreeding: false,
  emailSystem: true,
  inAppTraining: true,
  inAppAchievements: true,
  inAppNews: false,
  reducedMotion: false,
  highContrast: false,
  compactCards: false,
  soundEnabled: false,
};

export type { DisplayKey } from '@/lib/displayPreferences';
