/**
 * Application Constants
 *
 * Centralized constants for error messages, validation rules,
 * and configuration values used across the application.
 *
 * Story 1.1: User Registration - Task 1 Foundation
 * Story 2.1: Profile Management - Added profileSchema
 */

import { bioMaxLength } from '../constants/profileTextLimits';

// =============================================================================
// Validation Rules
// =============================================================================

/**
 * The server's password policy (backend/modules/auth/validators/strongPasswordChain.mjs):
 * 12-128 characters, lowercase + uppercase + digit + one of @$!%*?& (Equoria-hh4dc).
 * Every client surface reads these two numbers.
 */
export const passwordPolicy = { minLength: 12, maxLength: 128 } as const;

export const validationRules = {
  email: {
    minLength: 1,
    maxLength: 255,
    pattern: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
  },
  username: {
    minLength: 3,
    maxLength: 30,
    pattern: /^[a-zA-Z0-9_]+$/,
  },
  password: {
    minLength: passwordPolicy.minLength,
    maxLength: passwordPolicy.maxLength,
    requireLowercase: true,
    requireUppercase: true,
    requireNumber: true,
    patterns: {
      lowercase: /[a-z]/,
      uppercase: /[A-Z]/,
      number: /[0-9]/,
      special: /[^a-zA-Z0-9]/,
    },
  },
  firstName: {
    minLength: 1,
    maxLength: 50,
  },
  lastName: {
    minLength: 1,
    maxLength: 50,
  },
  displayName: {
    minLength: 3,
    maxLength: 30,
  },
  bio: {
    maxLength: bioMaxLength,
  },
} as const;

// =============================================================================
// Error Messages - Validation
// =============================================================================

export const validationErrors = {
  // Email
  email: {
    required: 'Email is required',
    invalid: 'Please enter a valid email address',
    tooLong: `Email must be at most ${validationRules.email.maxLength} characters`,
  },
  // Username
  username: {
    required: 'Username is required',
    tooShort: `Username must be at least ${validationRules.username.minLength} characters`,
    tooLong: `Username must be at most ${validationRules.username.maxLength} characters`,
    invalidFormat: 'Username can only contain letters, numbers, and underscores',
  },
  // Password
  password: {
    required: 'Password is required',
    tooShort: `Password must be at least ${validationRules.password.minLength} characters`,
    tooLong: `Password must be at most ${validationRules.password.maxLength} characters`,
    missingLowercase: 'Password must contain at least one lowercase letter',
    missingUppercase: 'Password must contain at least one uppercase letter',
    missingNumber: 'Password must contain at least one number',
  },
  // Confirm Password
  confirmPassword: {
    required: 'Please confirm your password',
    mismatch: 'Passwords do not match',
  },
  // First Name
  firstName: {
    required: 'First name is required',
    tooLong: `First name must be at most ${validationRules.firstName.maxLength} characters`,
  },
  // Last Name
  lastName: {
    required: 'Last name is required',
    tooLong: `Last name must be at most ${validationRules.lastName.maxLength} characters`,
  },
  // Display Name
  displayName: {
    required: 'Display name is required',
    tooShort: `Display name must be at least ${validationRules.displayName.minLength} characters`,
    tooLong: `Display name must be at most ${validationRules.displayName.maxLength} characters`,
  },
  // Bio
  bio: {
    tooLong: `Bio must be at most ${validationRules.bio.maxLength} characters`,
  },
} as const;

// =============================================================================
// Error Messages - API
// =============================================================================

export const apiErrors = {
  // Authentication
  auth: {
    invalidCredentials: 'Invalid email or password',
    emailExists: 'Email already registered',
    usernameExists: 'Username already taken',
    accountLocked: 'Account temporarily locked. Please try again later.',
    emailNotVerified: 'Please verify your email address',
    tokenExpired: 'Session expired. Please log in again.',
    tokenInvalid: 'Invalid session. Please log in again.',
  },
  // Server
  server: {
    internal: 'An unexpected error occurred. Please try again.',
    unavailable: 'Service temporarily unavailable. Please try again later.',
    maintenance: 'System under maintenance. Please try again later.',
  },
  // Network
  network: {
    offline: 'No internet connection. Please check your network.',
    timeout: 'Request timed out. Please try again.',
    generic: 'Network error. Please check your connection and try again.',
  },
  // Rate Limiting
  rateLimit: {
    exceeded: 'Too many requests. Please wait a moment and try again.',
    authExceeded: 'Too many login attempts. Please try again later.',
  },
} as const;

// =============================================================================
// Success Messages
// =============================================================================

export const successMessages = {
  auth: {
    registered: 'Registration successful! Please check your email to verify your account.',
    loggedIn: 'Welcome back!',
    loggedOut: 'You have been logged out.',
    passwordReset: 'Password reset email sent. Please check your inbox.',
    passwordChanged: 'Password changed successfully.',
    emailVerified: 'Email verified successfully!',
  },
  profile: {
    updated: 'Profile updated successfully.',
  },
} as const;

// =============================================================================
// Password Strength
// =============================================================================

export const passwordStrength = {
  levels: ['weak', 'weak', 'fair', 'good', 'strong'] as const,
  colors: {
    weak: '#ef4444', // red-500
    fair: '#f59e0b', // amber-500
    good: '#22c55e', // green-500
    strong: '#10b981', // emerald-500
  },
  requirements: [
    {
      key: 'minLength',
      label: '12+ characters',
      check: (pw: string) => pw.length >= 12,
    },
    { key: 'hasLowercase', label: 'Lowercase', check: (pw: string) => /[a-z]/.test(pw) },
    { key: 'hasUppercase', label: 'Uppercase', check: (pw: string) => /[A-Z]/.test(pw) },
    { key: 'hasNumber', label: 'Number', check: (pw: string) => /[0-9]/.test(pw) },
  ],
} as const;

// =============================================================================
// UI Text
// =============================================================================

export const uiText = {
  profile: {
    title: 'My Profile',
    subtitle: 'Manage your profile information',
    displayNameLabel: 'Display Name',
    displayNamePlaceholder: 'Enter your display name',
    bioLabel: 'Bio',
    bioPlaceholder: 'Tell us about yourself...',
    avatarLabel: 'Profile Picture',
    saveButton: 'Save Changes',
    savingButton: 'Saving...',
    cancelButton: 'Cancel',
    charactersRemaining: (count: number) => `${count} characters remaining`,
  },
  auth: {
    login: {
      title: 'Welcome Back',
      subtitle: 'Sign in to continue your journey',
      submitButton: 'Sign In',
      loadingButton: 'Signing In...',
      registerPrompt: "Don't have an account?",
      registerLink: 'Create Account',
      forgotPassword: 'Forgot password?',
    },
    register: {
      title: 'Join the Realm',
      subtitle: 'Create your account and begin your journey',
      submitButton: 'Begin Your Journey',
      loadingButton: 'Creating Account...',
      loginPrompt: 'Already have an account?',
      loginLink: 'Sign In',
    },
    forgotPassword: {
      title: 'Reset Password',
      subtitle: 'Enter your email to receive reset instructions',
      submitButton: 'Send Reset Link',
      loadingButton: 'Sending...',
      backToLogin: 'Back to Sign In',
    },
    resetPassword: {
      title: 'Create New Password',
      subtitle: 'Enter your new password below',
      submitButton: 'Reset Password',
      loadingButton: 'Resetting...',
    },
    verifyEmail: {
      title: 'Verify Your Email',
      subtitle: 'Please check your email for the verification link',
      resendButton: 'Resend Email',
      resendLoadingButton: 'Sending...',
    },
  },
  common: {
    loading: 'Loading...',
    error: 'Error',
    success: 'Success',
    retry: 'Try Again',
    cancel: 'Cancel',
    save: 'Save',
    close: 'Close',
  },
} as const;

// =============================================================================
// API Endpoints
// =============================================================================

export const apiEndpoints = {
  auth: {
    login: '/api/v1/auth/login',
    register: '/api/v1/auth/register',
    logout: '/api/v1/auth/logout',
    refresh: '/api/v1/auth/refresh',
    profile: '/api/v1/auth/me',
    forgotPassword: '/api/v1/auth/forgot-password',
    resetPassword: '/api/v1/auth/reset-password',
    verifyEmail: '/api/v1/auth/verify-email',
    resendVerification: '/api/v1/auth/resend-verification',
  },
} as const;

// =============================================================================
// Type Exports
// =============================================================================

export type PasswordStrengthLevel = (typeof passwordStrength.levels)[number];

// =============================================================================
// Zod Validation Schemas
// =============================================================================

// NOTE: All validation schemas have been moved to validation-schemas.ts
// See: frontend/src/lib/validation-schemas.ts
