import { readDeviceValue, removeDeviceValue, writeDeviceValue } from './deviceStorage';

const HOSTED_FAMILY_SERVER = 'https://cuecircle.choi-joseph0302.workers.dev';
const PREVIOUS_FAMILY_SERVER = 'https://cuecircle-family-server.amylch2020.chatgpt.site';
export const DEFAULT_SERVER_URL = process.env.EXPO_PUBLIC_API_URL || HOSTED_FAMILY_SERVER;

const SESSION_KEY = 'cuecircle.session.v1';
const SHARING_KEY = 'cuecircle.sharing.v1';

export type MemberStatus = {
  batteryPercent: number | null;
  latitude: number | null;
  longitude: number | null;
  accuracy: number | null;
  updatedAt: string | null;
  sharingEnabled: boolean;
};

export type ApiMember = {
  id: string;
  name: string;
  deviceName: string | null;
  joinedAt: string;
  lastSeenAt: string;
  status: MemberStatus;
};

export type ApiGroup = { id: string; name: string; inviteCode: string };

export type ApiFeedItem = {
  id: number;
  kind: 'message' | 'event';
  type?: 'pickup' | 'location_changed';
  actorId: string;
  actorName: string;
  text: string;
  createdAt: string;
  source?: 'motion' | 'app_open' | 'manual';
  latitude?: number;
  longitude?: number;
  placeLabel?: string;
};

export type Session = {
  token: string;
  serverUrl: string;
  group: ApiGroup;
  member: ApiMember;
};

export type LocationPayload = {
  latitude: number;
  longitude: number;
  accuracy?: number | null;
};

export function normalizeServerUrl(input: string): string {
  const trimmed = input.trim().replace(/\/+$/, '');
  const url = /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
  const match = /^(https?):\/\/([a-z0-9.-]+|\[[0-9a-f:]+\])(?::\d{1,5})?$/i.exec(url);
  if (!match) {
    throw new Error('Enter a server address such as https://family.example.com or http://192.168.1.5:8787.');
  }
  const host = match[2].toLowerCase();
  const localHost = host === 'localhost' || host === '127.0.0.1' || host === '[::1]' ||
    host.endsWith('.local') || /^10\./.test(host) || /^192\.168\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host);
  if (match[1].toLowerCase() === 'http' && !localHost) {
    throw new Error('Use HTTPS for a server outside your local network.');
  }
  return url;
}

async function request<T>(serverUrl: string, path: string, options: { token?: string; method?: string; body?: unknown } = {}): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);
  try {
    const response = await fetch(`${serverUrl}${path}`, {
      method: options.method ?? 'GET',
      headers: {
        Accept: 'application/json',
        ...(options.body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
      },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: controller.signal,
    });
    const payload = await response.json().catch(() => null) as { error?: { code?: string; message?: string } | string; message?: string } | null;
    if (!response.ok) {
      const serverMessage = typeof payload?.error === 'object' ? payload.error.message : payload?.error;
      throw new Error(payload?.message || serverMessage || `Server returned ${response.status}.`);
    }
    return payload as T;
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw new Error('The family server did not respond. Check its address and connection.');
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

export async function createFamily(serverInput: string, familyName: string, memberName: string): Promise<Session> {
  const serverUrl = normalizeServerUrl(serverInput);
  const result = await request<{ token: string; group: ApiGroup; member: ApiMember }>(serverUrl, '/api/groups', {
    method: 'POST',
    body: { familyName, memberName },
  });
  return { ...result, serverUrl };
}

export async function joinFamily(serverInput: string, inviteCode: string, memberName: string): Promise<Session> {
  const serverUrl = normalizeServerUrl(serverInput);
  const result = await request<{ token: string; group: ApiGroup; member: ApiMember }>(serverUrl, '/api/groups/join', {
    method: 'POST',
    body: { inviteCode: inviteCode.trim().toUpperCase(), memberName },
  });
  return { ...result, serverUrl };
}

export async function saveSession(session: Session): Promise<void> {
  await writeDeviceValue(SESSION_KEY, JSON.stringify(session));
}

export async function getSession(): Promise<Session | null> {
  const value = await readDeviceValue(SESSION_KEY);
  if (!value) return null;
  try {
    const session = JSON.parse(value) as Session | null;
    if (session?.serverUrl === PREVIOUS_FAMILY_SERVER) {
      // This address routes to the same database, so the existing token still works.
      return { ...session, serverUrl: HOSTED_FAMILY_SERVER };
    }
    return session;
  } catch {
    return null;
  }
}

export async function clearSession(): Promise<void> {
  await Promise.all([
    removeDeviceValue(SESSION_KEY),
    removeDeviceValue(SHARING_KEY),
  ]);
}

export async function setSharingEnabledLocally(enabled: boolean): Promise<void> {
  await writeDeviceValue(SHARING_KEY, enabled ? 'true' : 'false');
}

export async function getSharingEnabledLocally(): Promise<boolean> {
  return (await readDeviceValue(SHARING_KEY)) === 'true';
}

export function getMe(session: Session) {
  return request<{ group: ApiGroup; member: ApiMember }>(session.serverUrl, '/api/me', { token: session.token });
}

export function getMembers(session: Session) {
  return request<{ members: ApiMember[] }>(session.serverUrl, '/api/members', { token: session.token });
}

export function getFeed(session: Session, after?: number) {
  const query = after === undefined ? '?limit=100' : `?after=${after}&limit=100`;
  return request<{ items: ApiFeedItem[]; nextCursor: number }>(session.serverUrl, `/api/feed${query}`, { token: session.token });
}

export function sendMessage(session: Session, text: string) {
  return request<{ item: ApiFeedItem }>(session.serverUrl, '/api/messages', {
    token: session.token,
    method: 'POST',
    body: { text },
  });
}

export function postPickup(session: Session, source: 'motion' | 'app_open' | 'manual') {
  return request<{ item: ApiFeedItem; prompt: { type: 'take_selfie'; text: string }; deduplicated?: boolean }>(session.serverUrl, '/api/events', {
    token: session.token,
    method: 'POST',
    body: { type: 'pickup', source },
  });
}

export function postLocationChanged(session: Session, fix: LocationPayload, placeLabel?: string) {
  return request<{ item: ApiFeedItem; deduplicated?: boolean }>(session.serverUrl, '/api/events', {
    token: session.token,
    method: 'POST',
    body: { type: 'location_changed', ...fix, ...(placeLabel ? { placeLabel } : {}) },
  });
}

export function updateStatus(session: Session, fields: Partial<MemberStatus>) {
  return request<{ member: ApiMember }>(session.serverUrl, '/api/me/status', {
    token: session.token,
    method: 'PATCH',
    body: fields,
  });
}

export function revokeSession(session: Session) {
  return request<{ ok: true }>(session.serverUrl, '/api/session', {
    token: session.token,
    method: 'DELETE',
  });
}
