const GOOGLE_MAPS_CONSENT_KEY = 'listacrosseu-google-maps-consent';

type ConsentStorage = Pick<Storage, 'getItem' | 'setItem'>;

export function hasGoogleMapsEmbedConsent(storage: ConsentStorage | null | undefined): boolean {
  try {
    return storage?.getItem(GOOGLE_MAPS_CONSENT_KEY) === 'accepted';
  } catch {
    return false;
  }
}

export function grantGoogleMapsEmbedConsent(storage: ConsentStorage | null | undefined): void {
  try {
    storage?.setItem(GOOGLE_MAPS_CONSENT_KEY, 'accepted');
  } catch {
    // Keep the explicit, per-page consent action usable if storage is blocked.
  }
}
