import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from './index.js';

async function fixture(t) {
  const directory = await mkdtemp(join(tmpdir(), 'family-cue-test-'));
  const dataFile = join(directory, 'data.json');
  const server = await createApp({ dataFile });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await rm(directory, { recursive: true, force: true });
  });
  async function request(method, path, body, bearer) {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: {
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: response.status, body: await response.json() };
  }
  return { request, dataFile };
}

test('group access, opt-in status, chat, event prompts, and deduplication', async (t) => {
  const { request, dataFile } = await fixture(t);
  const create = await request('POST', '/api/groups', {
    familyName: 'The Maple Family', memberName: 'Alex', deviceName: 'Alex iPhone',
  });
  assert.equal(create.status, 201);
  assert.equal(create.body.group.name, 'The Maple Family');
  assert.match(create.body.group.inviteCode, /^[A-Z2-9]{8}$/);
  assert.equal(create.body.member.status.sharingEnabled, false);

  const alexToken = create.body.token;
  const join = await request('POST', '/api/groups/join', {
    inviteCode: create.body.group.inviteCode.toLowerCase(), memberName: 'Sam',
  });
  assert.equal(join.status, 201);
  const samToken = join.body.token;
  assert.equal(join.body.group.id, create.body.group.id);

  const other = await request('POST', '/api/groups', { familyName: 'Other', memberName: 'Taylor' });
  assert.equal(other.status, 201);
  const blockedEvent = await request('POST', '/api/events', { type: 'pickup', source: 'motion' }, alexToken);
  assert.equal(blockedEvent.status, 403);
  assert.equal(blockedEvent.body.error.code, 'SHARING_DISABLED');

  const status = await request('PATCH', '/api/me/status', {
    sharingEnabled: true, batteryPercent: 73, latitude: 43.6532, longitude: -79.3832, accuracy: 12,
  }, alexToken);
  assert.equal(status.status, 200);
  assert.equal(status.body.member.status.batteryPercent, 73);

  const members = await request('GET', '/api/members', undefined, samToken);
  assert.equal(members.status, 200);
  assert.equal(members.body.members.length, 2);
  assert.equal(members.body.members.find((member) => member.name === 'Alex').status.batteryPercent, 73);
  const isolated = await request('GET', '/api/members', undefined, other.body.token);
  assert.deepEqual(isolated.body.members.map((member) => member.name), ['Taylor']);

  const pickup = await request('POST', '/api/events', { type: 'pickup', source: 'app_open' }, alexToken);
  assert.equal(pickup.status, 201);
  assert.equal(pickup.body.item.kind, 'event');
  assert.equal(pickup.body.item.text, 'Alex opened the app.');
  assert.equal(pickup.body.prompt.type, 'take_selfie');
  const duplicatePickup = await request('POST', '/api/events', { type: 'pickup', source: 'app_open' }, alexToken);
  assert.equal(duplicatePickup.body.deduplicated, true);
  assert.equal(duplicatePickup.body.item.id, pickup.body.item.id);

  const location = await request('POST', '/api/events', {
    type: 'location_changed', latitude: 43.6532, longitude: -79.3832, placeLabel: 'Downtown',
  }, alexToken);
  assert.equal(location.status, 201);
  assert.match(location.body.item.text, /Downtown/);
  const duplicateLocation = await request('POST', '/api/events', {
    type: 'location_changed', latitude: 43.6533, longitude: -79.3832,
  }, alexToken);
  assert.equal(duplicateLocation.body.deduplicated, true);
  assert.equal(duplicateLocation.body.item.id, location.body.item.id);
  const newLocation = await request('POST', '/api/events', {
    type: 'location_changed', latitude: 43.66, longitude: -79.38,
  }, alexToken);
  assert.equal(newLocation.status, 201);
  assert.notEqual(newLocation.body.item.id, location.body.item.id);

  const chat = await request('POST', '/api/messages', { text: 'Ready for the walk?' }, samToken);
  assert.equal(chat.status, 201);
  assert.equal(chat.body.item.actorName, 'Sam');
  const feed = await request('GET', '/api/feed', undefined, samToken);
  assert.deepEqual(feed.body.items.map((item) => item.kind), ['event', 'event', 'event', 'message']);
  assert.equal(feed.body.nextCursor, chat.body.item.id);
  const noNewItems = await request('GET', `/api/feed?after=${feed.body.nextCursor}`, undefined, samToken);
  assert.deepEqual(noNewItems.body.items, []);
  const otherFeed = await request('GET', '/api/feed', undefined, other.body.token);
  assert.deepEqual(otherFeed.body.items, []);

  const saved = JSON.parse(await readFile(dataFile, 'utf8'));
  assert.equal(saved.sessions.length, 3);
  assert.equal(saved.sessions.some((session) => session.tokenHash === alexToken), false);

  const disabled = await request('PATCH', '/api/me/status', { sharingEnabled: false }, alexToken);
  assert.equal(disabled.body.member.status.latitude, null);
  const redacted = await request('GET', '/api/members', undefined, samToken);
  assert.equal(redacted.body.members.find((member) => member.name === 'Alex').status.batteryPercent, null);
});

test('bad input and authentication return useful errors without mutating feed', async (t) => {
  const { request } = await fixture(t);
  const created = await request('POST', '/api/groups', { familyName: 'Family', memberName: 'Mia' });
  const token = created.body.token;
  assert.equal((await request('GET', '/api/me')).status, 401);
  assert.equal((await request('POST', '/api/groups/join', { inviteCode: 'WRONG', memberName: 'Dan' })).status, 404);
  assert.equal((await request('PATCH', '/api/me/status', { latitude: 12 }, token)).status, 400);
  assert.equal((await request('PATCH', '/api/me/status', { batteryPercent: 101 }, token)).status, 400);
  assert.equal((await request('GET', '/api/feed?after=nope', undefined, token)).status, 400);
  assert.equal((await request('POST', '/api/messages', { text: '  ' }, token)).status, 400);
  assert.equal((await request('GET', '/api/feed', undefined, token)).body.items.length, 0);
  const manual = await request('POST', '/api/events', { type: 'pickup', source: 'manual' }, token);
  assert.equal(manual.status, 201);
  assert.equal(manual.body.item.text, 'Mia logged a phone pickup.');
  assert.equal(manual.body.prompt.type, 'take_selfie');
  assert.equal((await request('POST', '/api/events', {
    type: 'location_changed', latitude: 43, longitude: -79,
  }, token)).status, 403);
  assert.equal((await request('DELETE', '/api/session', undefined, token)).status, 200);
  assert.equal((await request('GET', '/api/me', undefined, token)).status, 401);
});

test('sessions and group data survive server restart', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'family-cue-persist-'));
  const dataFile = join(directory, 'data.json');
  t.after(() => rm(directory, { recursive: true, force: true }));
  const first = await createApp({ dataFile });
  await new Promise((resolve) => first.listen(0, '127.0.0.1', resolve));
  const response = await fetch(`http://127.0.0.1:${first.address().port}/api/groups`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ familyName: 'Persisted', memberName: 'Lee' }),
  });
  const created = await response.json();
  await new Promise((resolve) => first.close(resolve));

  const second = await createApp({ dataFile });
  await new Promise((resolve) => second.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => second.close(resolve)));
  const me = await fetch(`http://127.0.0.1:${second.address().port}/api/me`, {
    headers: { Authorization: `Bearer ${created.token}` },
  });
  assert.equal(me.status, 200);
  assert.equal((await me.json()).group.name, 'Persisted');
});
