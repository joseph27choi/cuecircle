import { LocationAccuracy, type LocationObject, type LocationOptions } from 'expo-location';

export async function watchForegroundLocation(
  options: LocationOptions,
  onPosition: (position: LocationObject) => void,
  onError?: (message: string) => void,
) {
  const geolocation = navigator.geolocation;
  if (!geolocation) throw new Error('Location is unavailable in this browser.');

  const id = geolocation.watchPosition(
    ({ coords, timestamp }) => {
      if (document.visibilityState !== 'visible') return;
      const { latitude, longitude, altitude, accuracy, altitudeAccuracy, heading, speed } = coords;
      onPosition({ coords: { latitude, longitude, altitude, accuracy, altitudeAccuracy, heading, speed }, timestamp });
    },
    (error) => onError?.(error.message || 'Could not get the current location.'),
    { enableHighAccuracy: (options.accuracy ?? LocationAccuracy.Balanced) >= LocationAccuracy.Balanced },
  );
  return { remove: () => geolocation.clearWatch(id) };
}
