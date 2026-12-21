import { useEffect, useState } from 'react';

export const GOOGLE_MAPS_API_KEY =
  (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim() || '';

export const hasGoogleMapsApiKey = GOOGLE_MAPS_API_KEY.length > 0;

/**
 * Default Google Cloud Map ID required to render AdvancedMarkerElement instances
 * when no custom Cloud-styled Map ID is configured.
 */
export const GOOGLE_MAPS_MAP_ID = 'DEMO_MAP_ID';

/**
 * Usage attribution ID for Google Maps Platform telemetry in AI Studio apps.
 */
export const GOOGLE_MAPS_ATTRIBUTION_IDS: string[] = ['gmp_mcp_codeassist_v1_aistudio'];

export const GOOGLE_MAPS_LANGUAGE = 'fr';
export const GOOGLE_MAPS_REGION = 'MG';

export const GMP_QUOTA_EXCEEDED_EVENT = 'gmp-quota-exceeded';

/**
 * Tracks whether the Google Maps Platform API key reported a quota or auth error
 * during the current session via the global `gmp-quota-exceeded` window event.
 */
export function useGmpQuotaExceeded(): boolean {
  const [exceeded, setExceeded] = useState(false);

  useEffect(() => {
    const handleQuotaExceeded = () => setExceeded(true);
    window.addEventListener(GMP_QUOTA_EXCEEDED_EVENT, handleQuotaExceeded);
    return () => window.removeEventListener(GMP_QUOTA_EXCEEDED_EVENT, handleQuotaExceeded);
  }, []);

  return exceeded;
}
