// Nullish coalescing: empty string = relative URLs (correct for monolithic deploy).
// Set VITE_API_URL only for split-deploy scenarios.
export const apiBaseUrl = import.meta.env.VITE_API_URL ?? '';
