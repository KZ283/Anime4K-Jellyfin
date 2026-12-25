const ENABLED_KEY = 'anime4k-jellyfin.enabled';

export function isEnabled(): boolean {
  return localStorage.getItem(ENABLED_KEY) === 'true';
}

export function setEnabled(enabled: boolean): void {
  localStorage.setItem(ENABLED_KEY, String(enabled));
}
