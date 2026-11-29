import assert from 'node:assert/strict';
import test from 'node:test';
import { advanceLocation, distanceMeters } from './location.ts';

const at = (latitude, longitude, timestamp, accuracy = 20) => ({ latitude, longitude, timestamp, accuracy });

test('location cue waits for two accurate fixes at a new place', () => {
  const home = at(43.6532, -79.3832, 0);
  const away = at(43.6632, -79.3832, 120_000);
  const first = advanceLocation({}, home);
  assert.equal(first.notify, false);
  const candidate = advanceLocation(first.state, away);
  assert.equal(candidate.notify, false);
  const confirmed = advanceLocation(candidate.state, at(43.6633, -79.3832, 181_000));
  assert.equal(confirmed.notify, true);
  assert.ok(distanceMeters(home, confirmed.state.anchor) > 1000);
});

test('GPS jitter, poor accuracy, and cooldown do not post extra cues', () => {
  const home = at(43.6532, -79.3832, 0);
  const started = advanceLocation({}, home);
  assert.equal(advanceLocation(started.state, at(43.6535, -79.3832, 30_000)).notify, false);
  assert.equal(advanceLocation(started.state, at(43.6632, -79.3832, 90_000, 500)).notify, false);
  const first = advanceLocation(started.state, at(43.6632, -79.3832, 120_000));
  const confirmed = advanceLocation(first.state, at(43.6632, -79.3832, 181_000));
  assert.equal(confirmed.notify, true);
  assert.equal(advanceLocation(confirmed.state, at(43.6732, -79.3832, 241_000)).notify, false);
});

test('a confirmed move posts while the phone is still travelling', () => {
  const home = at(43.6532, -79.3832, 0);
  const first = advanceLocation(advanceLocation({}, home).state, at(43.6632, -79.3832, 120_000));
  const later = advanceLocation(first.state, at(43.6732, -79.3832, 181_000));
  assert.equal(later.notify, true);
});
