/**
 * Password Strength Indicator Component
 *
 * Displays password strength with visual bar and requirement checklist.
 * Used in registration and password reset forms.
 *
 * Story 1.1: User Registration - Task 2 Component Extraction
 */

import React, { useMemo } from 'react';
import { Check, X } from 'lucide-react';
import { calculatePasswordStrength } from '../../lib/validation-schemas';
import { passwordPolicy } from '../../lib/constants';
import '@/styles/auth.css';

// =============================================================================
// Types
// =============================================================================

export interface PasswordStrengthProps {
  /** The password to evaluate */
  password: string;
  /** Optional className for the container */
  className?: string;
  /** Whether to show the requirements checklist */
  showRequirements?: boolean;
}

export interface PasswordRequirements {
  minLength: boolean;
  hasLowercase: boolean;
  hasUppercase: boolean;
  hasNumber: boolean;
  hasSpecial: boolean;
}

// =============================================================================
// Helper Components
// =============================================================================

interface RequirementCheckProps {
  met: boolean;
  label: string;
}

/**
 * Individual requirement check item
 */
const RequirementCheck: React.FC<RequirementCheckProps> = ({ met, label }) => (
  <div
    className="auth-check"
    data-testid={`requirement-${label.toLowerCase().replace(/\s+/g, '-').replace(/\+/g, '')}`}
  >
    {met ? (
      <Check className="auth-check__icon auth-check__icon--met" aria-hidden="true" />
    ) : (
      <X className="auth-check__icon auth-check__icon--unmet" aria-hidden="true" />
    )}
    <span className={met ? 'auth-check__label auth-check__label--met' : 'auth-check__label'}>
      {label}
    </span>
  </div>
);

// =============================================================================
// Main Component
// =============================================================================

/**
 * Password Strength Indicator
 *
 * Displays:
 * - Visual strength bar (0-100% based on score 0-4)
 * - Strength label (weak/fair/good/strong)
 * - Requirements checklist (optional)
 *
 * @example
 * ```tsx
 * <PasswordStrength password={password} showRequirements />
 * ```
 */
export const PasswordStrength: React.FC<PasswordStrengthProps> = ({
  password,
  className = '',
  showRequirements = true,
}) => {
  // Calculate password strength
  const strength = useMemo(() => calculatePasswordStrength(password), [password]);

  // Calculate requirements status
  const requirements = useMemo<PasswordRequirements>(
    () => ({
      minLength: password.length >= passwordPolicy.minLength,
      hasLowercase: /[a-z]/.test(password),
      hasUppercase: /[A-Z]/.test(password),
      hasNumber: /[0-9]/.test(password),
      hasSpecial: /[@$!%*?&]/.test(password),
    }),
    [password]
  );

  // Don't render if no password
  if (!password) {
    return null;
  }

  return (
    <div
      className={`auth-strength auth-strength--standalone ${className}`}
      data-testid="password-strength"
    >
      {/* Strength Bar */}
      <div className="auth-strength__meter" role="group" aria-label="Password strength indicator">
        <div className="auth-strength__track">
          <div
            className="auth-strength__fill"
            style={{
              width: `${(strength.score / 4) * 100}%`,
              backgroundColor: strength.color,
            }}
            role="progressbar"
            aria-valuenow={strength.score}
            aria-valuemin={0}
            aria-valuemax={4}
            aria-label={`Password strength: ${strength.label}`}
            data-testid="password-strength-bar"
          />
        </div>
        <span
          className="auth-strength__label"
          style={{ color: strength.color }}
          data-testid="password-strength-label"
        >
          {strength.label}
        </span>
      </div>

      {/* Requirements Checklist */}
      {showRequirements && (
        <div className="auth-checks" role="list" aria-label="Password requirements">
          <RequirementCheck
            met={requirements.minLength}
            label={`${passwordPolicy.minLength}+ characters`}
          />
          <RequirementCheck met={requirements.hasLowercase} label="Lowercase" />
          <RequirementCheck met={requirements.hasUppercase} label="Uppercase" />
          <RequirementCheck met={requirements.hasNumber} label="Number" />
          <RequirementCheck met={requirements.hasSpecial} label="Special (@$!%*?&)" />
        </div>
      )}
    </div>
  );
};

// =============================================================================
// Exports
// =============================================================================

export default PasswordStrength;
