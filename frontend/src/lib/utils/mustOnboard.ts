/** The two account fields that decide it, as the server sends them. */
interface OnboardingFields {
  completedOnboarding?: boolean;
  onboardingStep?: number;
}

/**
 * True while the wizard holds a player back. In the tour that follows it (step 1 and on)
 * she goes where she likes; an old account without the fields never has a wizard.
 */
export const mustOnboard = (user: OnboardingFields): boolean =>
  user.completedOnboarding === false && (user.onboardingStep ?? 0) === 0;
