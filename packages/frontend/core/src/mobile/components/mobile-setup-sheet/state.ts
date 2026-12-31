export const MOBILE_SETUP_SEEN_KEY = 'nota-mobile-setup:seen:v1';

export function hasSeenMobileSetup(): boolean {
  try {
    return localStorage.getItem(MOBILE_SETUP_SEEN_KEY) === '1';
  } catch {
    return true;
  }
}
