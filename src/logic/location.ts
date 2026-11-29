export type LocationFix = {
  latitude: number;
  longitude: number;
  accuracy: number;
  timestamp: number;
};

export type LocationState = {
  anchor?: LocationFix;
  candidate?: LocationFix;
  lastNotifiedAt?: number;
};

const EARTH_RADIUS_METERS = 6_371_000;
const MAX_ACCURACY_METERS = 150;
const MOVE_METERS = 250;
const DWELL_MS = 60_000;
const COOLDOWN_MS = 10 * 60_000;

export function distanceMeters(a: Pick<LocationFix, 'latitude' | 'longitude'>, b: Pick<LocationFix, 'latitude' | 'longitude'>): number {
  const radians = (degrees: number) => degrees * Math.PI / 180;
  const latitudeDelta = radians(b.latitude - a.latitude);
  const longitudeDelta = radians(b.longitude - a.longitude);
  const arc = Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(radians(a.latitude)) * Math.cos(radians(b.latitude)) * Math.sin(longitudeDelta / 2) ** 2;
  return 2 * EARTH_RADIUS_METERS * Math.atan2(Math.sqrt(arc), Math.sqrt(1 - arc));
}

export function advanceLocation(state: LocationState, fix: LocationFix): { state: LocationState; notify: boolean } {
  if (!Number.isFinite(fix.latitude) || !Number.isFinite(fix.longitude) ||
      !Number.isFinite(fix.accuracy) || fix.accuracy < 0 || fix.accuracy > MAX_ACCURACY_METERS ||
      !Number.isFinite(fix.timestamp)) {
    return { state, notify: false };
  }
  if (!state.anchor) return { state: { anchor: fix }, notify: false };

  const threshold = Math.max(MOVE_METERS, state.anchor.accuracy + fix.accuracy + 100);
  if (distanceMeters(state.anchor, fix) < threshold) {
    return { state: { ...state, candidate: undefined }, notify: false };
  }
  if (state.lastNotifiedAt && fix.timestamp - state.lastNotifiedAt < COOLDOWN_MS) {
    return { state, notify: false };
  }
  if (!state.candidate) {
    return { state: { ...state, candidate: fix }, notify: false };
  }
  if (fix.timestamp - state.candidate.timestamp < DWELL_MS) {
    return { state, notify: false };
  }
  return {
    state: { anchor: fix, lastNotifiedAt: fix.timestamp },
    notify: true,
  };
}
