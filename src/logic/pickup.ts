export type Acceleration = { x: number; y: number; z: number };

export type PickupState = {
  gravity?: Acceleration;
  quietSince?: number;
  lastCueAt?: number;
};

const QUIET_DELTA = 0.12;
const MOVEMENT_DELTA = 0.65;
const QUIET_MS = 1_500;
const CUE_COOLDOWN_MS = 3 * 60_000;

function difference(a: Acceleration, b: Acceleration): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

export function observePickup(state: PickupState, acceleration: Acceleration, now: number): { state: PickupState; cue: boolean } {
  if (!state.gravity) return { state: { gravity: acceleration, quietSince: now, lastCueAt: state.lastCueAt }, cue: false };
  const delta = difference(acceleration, state.gravity);
  const gravity = {
    x: state.gravity.x * 0.92 + acceleration.x * 0.08,
    y: state.gravity.y * 0.92 + acceleration.y * 0.08,
    z: state.gravity.z * 0.92 + acceleration.z * 0.08,
  };
  if (delta < QUIET_DELTA) {
    return { state: { ...state, gravity, quietSince: state.quietSince ?? now }, cue: false };
  }
  const rested = state.quietSince !== undefined && now - state.quietSince >= QUIET_MS;
  const cooledDown = state.lastCueAt === undefined || now - state.lastCueAt >= CUE_COOLDOWN_MS;
  if (delta >= MOVEMENT_DELTA && rested && cooledDown) {
    return { state: { gravity, lastCueAt: now }, cue: true };
  }
  return { state: { ...state, gravity, quietSince: undefined }, cue: false };
}
