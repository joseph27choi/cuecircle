import { useEffect, useState } from 'react';
import { nearbyPlace } from '../logic/nearbyPlace';

export function useNearbyPlace(latitude: number | null | undefined, longitude: number | null | undefined) {
  const [result, setResult] = useState<{ latitude: number; longitude: number; label: string | null } | null>(null);

  useEffect(() => {
    if (latitude == null || longitude == null) return;
    let current = true;
    void nearbyPlace(latitude, longitude).catch(() => null).then((label) => {
      if (current) setResult({ latitude, longitude, label });
    });
    return () => { current = false; };
  }, [latitude, longitude]);

  if (latitude == null || longitude == null) return null;
  if (result?.latitude === latitude && result.longitude === longitude) {
    return result.label ?? 'Nearby street unavailable';
  }
  return 'Finding nearby street…';
}
