import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { JsonStore } from './store.js';

const DEFAULT_DATA_FILE = join(dirname(fileURLToPath(import.meta.url)), 'data.json');
const INVITE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MAX_BODY_BYTES = 16 * 1024;
const MAX_FEED_ITEMS = 2_000;
const JOIN_WINDOW_MS = 10 * 60 * 1000;
const JOIN_LIMIT = 20;
const PICKUP_COOLDOWN_MS = 2 * 60 * 1000;
const LOCATION_COOLDOWN_MS = 10 * 60 * 1000;
const LOCATION_COOLDOWN_METERS = 200;

class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const fail = (status, code, message) => {
  throw new ApiError(status, code, message);
};

const now = () => new Date().toISOString();
const sha256 = (value) => createHash('sha256').update(value).digest('hex');
const token = () => randomBytes(32).toString('base64url');
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

function textField(value, name, maxLength, minLength = 1) {
  if (typeof value !== 'string') fail(400, 'INVALID_INPUT', `${name} must be text.`);
  const normalized = value.trim();
  if (normalized.length < minLength || normalized.length > maxLength) {
    fail(400, 'INVALID_INPUT', `${name} must be ${minLength}–${maxLength} characters.`);
  }
  return normalized;
}

function optionalText(value, name, maxLength) {
  if (value === undefined || value === null || value === '') return null;
  return textField(value, name, maxLength);
}

function finiteRange(value, name, min, max, nullable = false) {
  if (nullable && value === null) return null;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
    fail(400, 'INVALID_INPUT', `${name} must be a number from ${min} to ${max}.`);
  }
  return value;
}

function createInviteCode(groups) {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const code = [...randomBytes(8)]
      .map((byte) => INVITE_ALPHABET[byte % INVITE_ALPHABET.length])
      .join('');
    if (!groups.some((group) => group.inviteCode === code)) return code;
  }
  throw new Error('Could not generate a unique invite code');
}

function publicMember(member, viewerId) {
  const status = member.status || {};
  const visible = status.sharingEnabled || member.id === viewerId;
  return {
    id: member.id,
    name: member.name,
    deviceName: member.deviceName,
    joinedAt: member.joinedAt,
    lastSeenAt: member.lastSeenAt,
    status: {
      batteryPercent: visible ? (status.batteryPercent ?? null) : null,
      latitude: visible ? (status.latitude ?? null) : null,
      longitude: visible ? (status.longitude ?? null) : null,
      accuracy: visible ? (status.accuracy ?? null) : null,
      updatedAt: visible ? (status.updatedAt ?? null) : null,
      sharingEnabled: Boolean(status.sharingEnabled),
    },
  };
}

function freshMember(groupId, body) {
  const timestamp = now();
  return {
    id: randomUUID(),
    groupId,
    name: textField(body.memberName, 'memberName', 60),
    deviceName: optionalText(body.deviceName, 'deviceName', 80),
    joinedAt: timestamp,
    lastSeenAt: timestamp,
    status: {
      batteryPercent: null,
      latitude: null,
      longitude: null,
      accuracy: null,
      updatedAt: null,
      sharingEnabled: false,
    },
  };
}

function addSession(data, group, member) {
  const plainToken = token();
  data.sessions.push({
    tokenHash: sha256(plainToken),
    groupId: group.id,
    memberId: member.id,
    createdAt: now(),
  });
  return { token: plainToken, group, member: publicMember(member, member.id) };
}

function auth(data, request) {
  const match = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(request.headers.authorization || '');
  if (!match) fail(401, 'UNAUTHORIZED', 'A bearer token is required.');
  const session = data.sessions.find((item) => item.tokenHash === sha256(match[1]));
  if (!session) fail(401, 'UNAUTHORIZED', 'Invalid bearer token.');
  const member = data.members.find((item) => item.id === session.memberId && item.groupId === session.groupId);
  const group = data.groups.find((item) => item.id === session.groupId);
  if (!member || !group) fail(401, 'UNAUTHORIZED', 'This session is no longer valid.');
  return { member, group, session };
}

function addFeedItem(data, group, member, fields) {
  const item = {
    id: data.nextFeedId++,
    kind: fields.kind,
    actorId: member.id,
    actorName: member.name,
    text: fields.text,
    createdAt: now(),
    ...fields.extra,
    groupId: group.id,
  };
  data.feed.push(item);
  if (data.feed.length > MAX_FEED_ITEMS) data.feed.splice(0, data.feed.length - MAX_FEED_ITEMS);
  return publicFeedItem(item);
}

function publicFeedItem({ groupId, ...item }) {
  return item;
}

function distanceMeters(firstLatitude, firstLongitude, secondLatitude, secondLongitude) {
  const radians = (degrees) => degrees * Math.PI / 180;
  const latitudeDelta = radians(secondLatitude - firstLatitude);
  const longitudeDelta = radians(secondLongitude - firstLongitude);
  const arc = Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(radians(firstLatitude)) * Math.cos(radians(secondLatitude)) * Math.sin(longitudeDelta / 2) ** 2;
  return 2 * 6_371_000 * Math.atan2(Math.sqrt(arc), Math.sqrt(1 - arc));
}

function recentEvent(data, group, member, type) {
  return data.feed.findLast((item) =>
    item.groupId === group.id && item.actorId === member.id && item.kind === 'event' && item.type === type);
}

async function readJson(request) {
  const contentType = request.headers['content-type'] || '';
  if (!/^application\/json(?:\s*;|$)/i.test(contentType)) {
    fail(415, 'UNSUPPORTED_MEDIA_TYPE', 'Send JSON with Content-Type: application/json.');
  }
  let length = 0;
  const chunks = [];
  for await (const chunk of request) {
    length += chunk.length;
    if (length > MAX_BODY_BYTES) fail(413, 'BODY_TOO_LARGE', 'Request body is too large.');
    chunks.push(chunk);
  }
  let value;
  try {
    value = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    fail(400, 'INVALID_JSON', 'Request body must be valid JSON.');
  }
  if (!isObject(value)) fail(400, 'INVALID_INPUT', 'Request body must be a JSON object.');
  return value;
}

function response(reply, status, body, corsOrigin) {
  reply.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Access-Control-Allow-Origin': corsOrigin,
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
    Vary: 'Origin',
  });
  reply.end(JSON.stringify(body));
}

function updateStatus(member, body) {
  const status = member.status;
  const keys = ['batteryPercent', 'latitude', 'longitude', 'accuracy', 'sharingEnabled'];
  if (!keys.some((key) => Object.hasOwn(body, key))) {
    fail(400, 'INVALID_INPUT', 'Provide at least one status field.');
  }
  if (Object.hasOwn(body, 'sharingEnabled')) {
    if (typeof body.sharingEnabled !== 'boolean') {
      fail(400, 'INVALID_INPUT', 'sharingEnabled must be true or false.');
    }
    status.sharingEnabled = body.sharingEnabled;
  }
  if (Object.hasOwn(body, 'batteryPercent')) {
    const value = finiteRange(body.batteryPercent, 'batteryPercent', 0, 100, true);
    if (value !== null && !Number.isInteger(value)) {
      fail(400, 'INVALID_INPUT', 'batteryPercent must be a whole number.');
    }
    status.batteryPercent = value;
  }
  const hasLatitude = Object.hasOwn(body, 'latitude');
  const hasLongitude = Object.hasOwn(body, 'longitude');
  if (hasLatitude !== hasLongitude) {
    fail(400, 'INVALID_INPUT', 'Send latitude and longitude together.');
  }
  if (hasLatitude) {
    const latitude = finiteRange(body.latitude, 'latitude', -90, 90, true);
    const longitude = finiteRange(body.longitude, 'longitude', -180, 180, true);
    if ((latitude === null) !== (longitude === null)) {
      fail(400, 'INVALID_INPUT', 'Send latitude and longitude together.');
    }
    status.latitude = latitude;
    status.longitude = longitude;
    if (latitude === null) status.accuracy = null;
  }
  if (Object.hasOwn(body, 'accuracy')) {
    status.accuracy = finiteRange(body.accuracy, 'accuracy', 0, 100_000, true);
  }
  if (!status.sharingEnabled) {
    status.batteryPercent = null;
    status.latitude = null;
    status.longitude = null;
    status.accuracy = null;
  }
  status.updatedAt = now();
  member.lastSeenAt = status.updatedAt;
}

function applyEvent(data, group, member, body) {
  if (body.type === 'pickup') {
    const source = body.source;
    if (!['motion', 'app_open', 'manual'].includes(source)) {
      fail(400, 'INVALID_INPUT', 'source must be motion, app_open, or manual.');
    }
    if (source !== 'manual' && !member.status.sharingEnabled) {
      fail(403, 'SHARING_DISABLED', 'Enable sharing before posting automatic activity events.');
    }
    const eventText = {
      motion: `${member.name}'s phone moved while the app was active.`,
      app_open: `${member.name} opened the app.`,
      manual: `${member.name} logged a phone pickup.`,
    }[source];
    const previous = recentEvent(data, group, member, 'pickup');
    const prompt = { type: 'take_selfie', text: 'Take a selfie for your habit.' };
    if (previous?.source === source && Date.now() - Date.parse(previous.createdAt) < PICKUP_COOLDOWN_MS) {
      return { item: publicFeedItem(previous), prompt, deduplicated: true };
    }
    return {
      item: addFeedItem(data, group, member, {
        kind: 'event',
        text: eventText,
        extra: { type: 'pickup', source },
      }),
      prompt,
    };
  }
  if (body.type === 'location_changed') {
    if (!member.status.sharingEnabled) {
      fail(403, 'SHARING_DISABLED', 'Enable sharing before posting location events.');
    }
    const latitude = finiteRange(body.latitude, 'latitude', -90, 90);
    const longitude = finiteRange(body.longitude, 'longitude', -180, 180);
    const accuracy = body.accuracy === undefined ? null : finiteRange(body.accuracy, 'accuracy', 0, 100_000, true);
    const placeLabel = optionalText(body.placeLabel, 'placeLabel', 100);
    member.status.latitude = latitude;
    member.status.longitude = longitude;
    member.status.accuracy = accuracy;
    member.status.updatedAt = now();
    member.lastSeenAt = member.status.updatedAt;
    const previous = recentEvent(data, group, member, 'location_changed');
    if (
      previous &&
      Date.now() - Date.parse(previous.createdAt) < LOCATION_COOLDOWN_MS &&
      distanceMeters(previous.latitude, previous.longitude, latitude, longitude) < LOCATION_COOLDOWN_METERS
    ) {
      return { item: publicFeedItem(previous), deduplicated: true };
    }
    return {
      item: addFeedItem(data, group, member, {
        kind: 'event',
        text: placeLabel ? `${member.name} reported a location change near ${placeLabel}.` : `${member.name} reported a location change.`,
        extra: { type: 'location_changed', latitude, longitude, accuracy, placeLabel },
      }),
    };
  }
  fail(400, 'INVALID_INPUT', 'type must be pickup or location_changed.');
}

export async function createApp({ dataFile = process.env.DATA_FILE || DEFAULT_DATA_FILE, corsOrigin = process.env.CORS_ORIGIN || '*' } = {}) {
  const store = await JsonStore.open(dataFile);
  const joinAttempts = new Map();

  function limitJoin(request) {
    const address = request.socket.remoteAddress || 'unknown';
    const recent = (joinAttempts.get(address) || []).filter((time) => Date.now() - time < JOIN_WINDOW_MS);
    if (recent.length >= JOIN_LIMIT) fail(429, 'RATE_LIMITED', 'Too many group requests. Try again later.');
    recent.push(Date.now());
    joinAttempts.set(address, recent);
  }

  const server = createServer(async (request, reply) => {
    try {
      const url = new URL(request.url, 'http://localhost');
      if (request.method === 'OPTIONS') {
        response(reply, 204, null, corsOrigin);
        return;
      }
      if (request.method === 'GET' && url.pathname === '/api/health') {
        response(reply, 200, { ok: true }, corsOrigin);
        return;
      }
      if (request.method === 'POST' && url.pathname === '/api/groups') {
        limitJoin(request);
        const body = await readJson(request);
        const familyName = textField(body.familyName, 'familyName', 80);
        const result = await store.mutate((data) => {
          const group = { id: randomUUID(), name: familyName, inviteCode: createInviteCode(data.groups), createdAt: now() };
          const member = freshMember(group.id, body);
          data.groups.push(group);
          data.members.push(member);
          return addSession(data, group, member);
        });
        response(reply, 201, result, corsOrigin);
        return;
      }
      if (request.method === 'POST' && url.pathname === '/api/groups/join') {
        limitJoin(request);
        const body = await readJson(request);
        const inviteCode = textField(body.inviteCode, 'inviteCode', 16).toUpperCase().replaceAll('-', '');
        const result = await store.mutate((data) => {
          const group = data.groups.find((item) => item.inviteCode === inviteCode);
          if (!group) fail(404, 'INVITE_NOT_FOUND', 'Invite code not found.');
          const member = freshMember(group.id, body);
          data.members.push(member);
          return addSession(data, group, member);
        });
        response(reply, 201, result, corsOrigin);
        return;
      }
      if (request.method === 'GET' && url.pathname === '/api/me') {
        const result = await store.read((data) => {
          const { group, member } = auth(data, request);
          return { group, member: publicMember(member, member.id) };
        });
        response(reply, 200, result, corsOrigin);
        return;
      }
      if (request.method === 'GET' && url.pathname === '/api/members') {
        const result = await store.read((data) => {
          const { group, member } = auth(data, request);
          return { members: data.members.filter((item) => item.groupId === group.id).map((item) => publicMember(item, member.id)) };
        });
        response(reply, 200, result, corsOrigin);
        return;
      }
      if (request.method === 'PATCH' && url.pathname === '/api/me/status') {
        const body = await readJson(request);
        const result = await store.mutate((data) => {
          const { member } = auth(data, request);
          updateStatus(member, body);
          return { member: publicMember(member, member.id) };
        });
        response(reply, 200, result, corsOrigin);
        return;
      }
      if (request.method === 'GET' && url.pathname === '/api/feed') {
        const rawAfter = url.searchParams.get('after');
        const rawLimit = url.searchParams.get('limit');
        if (rawAfter !== null && !/^(0|[1-9]\d*)$/.test(rawAfter)) fail(400, 'INVALID_INPUT', 'after must be a nonnegative integer.');
        if (rawLimit !== null && !/^[1-9]\d*$/.test(rawLimit)) fail(400, 'INVALID_INPUT', 'limit must be a positive integer.');
        const after = rawAfter === null ? null : Number(rawAfter);
        const limit = rawLimit === null ? 50 : Number(rawLimit);
        if ((after !== null && !Number.isSafeInteger(after)) || !Number.isSafeInteger(limit) || limit > 100) {
          fail(400, 'INVALID_INPUT', 'Invalid feed cursor or limit.');
        }
        const result = await store.read((data) => {
          const { group } = auth(data, request);
          const groupFeed = data.feed.filter((item) => item.groupId === group.id);
          const items = after === null
            ? groupFeed.slice(-limit)
            : groupFeed.filter((item) => item.id > after).slice(0, limit);
          return {
            items: items.map(publicFeedItem),
            nextCursor: items.length ? items.at(-1).id : (after ?? 0),
          };
        });
        response(reply, 200, result, corsOrigin);
        return;
      }
      if (request.method === 'POST' && url.pathname === '/api/messages') {
        const body = await readJson(request);
        const message = textField(body.text, 'text', 1000);
        const result = await store.mutate((data) => {
          const { group, member } = auth(data, request);
          member.lastSeenAt = now();
          return { item: addFeedItem(data, group, member, { kind: 'message', text: message }) };
        });
        response(reply, 201, result, corsOrigin);
        return;
      }
      if (request.method === 'POST' && url.pathname === '/api/events') {
        const body = await readJson(request);
        const result = await store.mutate((data) => {
          const { group, member } = auth(data, request);
          member.lastSeenAt = now();
          return applyEvent(data, group, member, body);
        });
        response(reply, 201, result, corsOrigin);
        return;
      }
      if (request.method === 'DELETE' && url.pathname === '/api/session') {
        await store.mutate((data) => {
          const { session } = auth(data, request);
          data.sessions = data.sessions.filter((item) => item !== session);
        });
        response(reply, 200, { ok: true }, corsOrigin);
        return;
      }
      fail(404, 'NOT_FOUND', 'Endpoint not found.');
    } catch (error) {
      const status = error instanceof ApiError ? error.status : 500;
      const code = error instanceof ApiError ? error.code : 'INTERNAL_ERROR';
      const message = error instanceof ApiError ? error.message : 'An unexpected server error occurred.';
      if (!(error instanceof ApiError)) console.error(error);
      if (!reply.headersSent) response(reply, status, { error: { code, message } }, corsOrigin);
      else reply.end();
    }
  });
  return server;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const app = await createApp();
  const port = Number(process.env.PORT || 8787);
  const host = process.env.HOST || '0.0.0.0';
  app.listen(port, host, () => console.log(`Family Cue Tracker API listening on http://${host}:${port}`));
}
