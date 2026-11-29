# Family Cue Tracker API

A small Node.js API for family groups, member status, and a shared activity/chat feed. It uses only Node built-ins and writes to `server/data.json` by default. Node 20 or newer is required.

## Run

```sh
cd server
npm start
```

The API listens on port `8787`. Set `PORT`, `HOST`, `DATA_FILE`, and optionally `CORS_ORIGIN` in the environment. `HOST` defaults to `0.0.0.0` so a phone on the same network can reach it. Use HTTPS when exposing the app beyond a trusted local development network: bearer tokens and precise locations are sent to this API.

Run `npm test` for the integration tests.

## API

All bodies are JSON. Responses use `Cache-Control: no-store`. Except for creating/joining groups and the health check, send `Authorization: Bearer <token>`. Tokens are returned once during create/join; only their hashes are stored on disk. Errors have the shape `{ "error": { "code": "...", "message": "..." } }`.

| Method | Path | Body / result |
| --- | --- | --- |
| `GET` | `/api/health` | `{ok:true}` |
| `POST` | `/api/groups` | `{familyName, memberName, deviceName?}` → `{token, group, member}` |
| `POST` | `/api/groups/join` | `{inviteCode, memberName, deviceName?}` → `{token, group, member}` |
| `GET` | `/api/me` | `{group, member}` |
| `GET` | `/api/members` | `{members:[...]}` in the current group |
| `PATCH` | `/api/me/status` | Any of `{sharingEnabled, batteryPercent, latitude, longitude, accuracy}` → `{member}` |
| `GET` | `/api/feed?after=123&limit=50` | `{items:[...], nextCursor}`. Without `after`, returns the latest items; with it, returns newer items. |
| `POST` | `/api/messages` | `{text}` → `{item}` |
| `POST` | `/api/events` | `{type:"pickup", source:"motion"\|"app_open"\|"manual"}` → `{item,prompt}` |
| `POST` | `/api/events` | `{type:"location_changed", latitude, longitude, accuracy?, placeLabel?}` → `{item}` |
| `DELETE` | `/api/session` | Revokes the current token. |

`group` has `{id, name, inviteCode, createdAt}`. `member` has `{id, name, deviceName, joinedAt, lastSeenAt, status}`. `status` has `{batteryPercent, latitude, longitude, accuracy, updatedAt, sharingEnabled}`. Sharing starts off. Set `sharingEnabled:true` before sending automatic pickup or location events. Explicit manual pickup logs work while sharing is paused. Turning sharing off clears current battery and location values; other members see null values while it is off. Chat remains available.

Feed items have `{id, kind, actorId, actorName, text, createdAt}`. Event items also include `type`, and may include `source`, `latitude`, `longitude`, `accuracy`, and `placeLabel`. Feed items are group scoped and ordered by their numeric `id`. The feed retains the latest 2,000 items across all groups. Location event history already posted to the family feed remains there after sharing is turned off.

Pickup events are deduplicated for the same member and source within two minutes. Location events within 200 metres of that member's last location event are deduplicated for ten minutes. A deduplicated response returns the existing `item` and `deduplicated:true`; the latest location still updates member status. Status updates alone never create feed items.

This API receives device signals that a client explicitly sends. It cannot detect a phone pickup or a location change by itself; the mobile client must request the relevant platform permissions and post events when those signals occur.
