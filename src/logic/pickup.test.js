import assert from 'node:assert/strict';
import test from 'node:test';
import { observePickup } from './pickup.ts';

test('pickup cue requires rest, a clear movement, and cooldown', () => {
  let state = {};
  for (const time of [0, 500, 1000, 1600]) {
    const result = observePickup(state, { x: 0, y: 0, z: 1 }, time);
    state = result.state;
    assert.equal(result.cue, false);
  }
  const moved = observePickup(state, { x: 1, y: 0, z: 1 }, 1700);
  assert.equal(moved.cue, true);
  const immediate = observePickup(moved.state, { x: -1, y: 0, z: 1 }, 1800);
  assert.equal(immediate.cue, false);
});

test('small vibration does not produce a pickup cue', () => {
  let state = {};
  for (const time of [0, 500, 1000, 1600]) {
    state = observePickup(state, { x: 0, y: 0, z: 1 }, time).state;
  }
  assert.equal(observePickup(state, { x: 0.2, y: 0, z: 1 }, 1700).cue, false);
});
