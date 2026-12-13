# REST API

Base path: `/api/v1`. JSON everywhere. Auth: `Authorization: Bearer <accessJwt>` except where marked public. Contracts live in `packages/shared` (zod schemas).

Phase legend: **P3** auth/users/health (**implemented in this PR**), **P4** upload/processing, **P5** library/catalog/search/streaming, **P6** playlists/playback state/video, **P7** sync/devices/downloads/storage.

## Conventions

Success: `{ "data": <T>, "meta": { "nextCursor": "string|null", "limit": 50 } }` (`meta` only on lists).
Error: `{ "error": { "code": "VALIDATION_FAILED", "message": "...", "details": {}, "requestId": "uuid" } }`. Codes are stable strings; HTTP status mirrors them (400, 401, 403, 404, 409, 413, 422, 429, 5xx). `X-Request-Id` is echoed on every response.

Cursor pagination: `?limit=50&cursor=<opaque>`; default 50, max 200. Cursors encode the keyset `(sortKey, id)`; pass `meta.nextCursor` back until `null`. Do not parse cursors.

Rate limits: strict on auth endpoints (429 with `Retry-After`).

## Auth (P3, implemented)

| Method & path | Auth | Description |
|---|---|---|
| POST `/auth/register` | public | `{email, password, displayName?}` -> user + `{accessToken, refreshToken}`. Password: 10-128 chars, upper, lower, digit. 409 if email exists. |
| POST `/auth/login` | public | `{email, password}` -> tokens. Generic 401 on failure. |
| POST `/auth/refresh` | public | `{refreshToken}` -> new pair; old token is rotated. Reuse of a rotated token revokes the whole family (401). |
| POST `/auth/logout` | bearer | `{refreshToken}` revokes that token's family. 204. |
| POST `/auth/logout-all` | bearer | Revokes all of the user's refresh tokens. 204. |
| POST `/auth/forgot-password` | public | `{email}` -> always 202 (no account enumeration). |
| POST `/auth/reset-password` | public | `{token, password}`; single-use token; revokes all sessions. |
| GET `/auth/me` | bearer | Current user (id, email, role, profile). |

## Users (P3, implemented)

| Method & path | Description |
|---|---|
| GET `/users/me` | Profile + email. |
| PATCH `/users/me` | `displayName`, `bio`, `visibility`, avatar key. |
| GET `/users/me/settings` | Theme, audio quality, autoplay, crossfade, privacy flags. |
| PATCH `/users/me/settings` | Partial update. |

## Health (P3, implemented, public)

| Path | Description |
|---|---|
| GET `/health/live` | Process is up (200). |
| GET `/health/ready` | Postgres, Redis, storage reachable; 503 otherwise. |

## Uploads (P4)

| Method & path | Description |
|---|---|
| POST `/uploads` | `{kind, filename, mimeType, sizeBytes, sha256?, batchId?, folderId?}` -> `{uploadId, mode: "single"\|"multipart", url?, headers?, partSizeBytes?, expiresAt}`. Files >= 64 MiB use multipart (16 MiB parts). Returns 409 `DUPLICATE` if sha256 already exists for the user. 413 / 422 for size or format limits; quota enforced. |
| POST `/uploads/:id/parts` | `{partNumbers:[1..n]}` -> presigned URL per part. |
| POST `/uploads/:id/complete` | `{parts?:[{partNumber, etag}]}` -> verifies object, enqueues processing. 202 `{status:"UPLOADED"}`. |
| POST `/uploads/:id/abort` | Aborts multipart, deletes object. 204. |
| GET `/uploads?batchId=&status=&cursor=` | Paginated session list for bulk-upload progress (poll or SSE later). |

## Library (P5)

All lists are paginated; sorts via `?sort=createdAt|title|artist|year|lastPlayedAt&order=asc|desc`.

| Method & path | Description |
|---|---|
| GET `/songs` | Filters: `artistId, albumId, genreId, folderId, year, status, favorite`. |
| GET `/songs/:id` | Song with artist/album/genre refs. |
| PATCH `/songs/:id` | Edit metadata (title, artist, album, genre, track, year). |
| DELETE `/songs/:id` | Deletes song and its files; updates storage usage. |
| GET `/albums`, `/albums/:id`, `/albums/:id/songs` | Album list/detail/tracks. |
| PATCH `/albums/:id` | Title, year, artist. |
| GET `/artists`, `/artists/:id`, `/artists/:id/songs`, `/artists/:id/albums` | Artist views. |
| GET `/genres`, `/genres/:id/songs` | Genre views. |
| GET `/search?q=&type=song,album,artist,video,playlist&limit=` | pg_trgm search; grouped results `{songs, albums, artists, videos}`; q min 2 chars. |
| GET `/stream/songs/:id` | `{url, expiresAt, mimeType}`; short-lived (5-15 min) signed URL to the AAC stream or original if natively streamable; supports HTTP Range. 409 if not READY. |
| GET `/stream/videos/:id/hls` | `{url, expiresAt, renditions}` signed HLS master URL. |
| GET `/storage/usage` | `{usedBytes, quotaBytes, audioCount, videoCount}` (P5; sync in P7). |

## Playlists, favorites, playback state (P6)

| Method & path | Description |
|---|---|
| GET/POST `/playlists` | List / create. |
| GET/PATCH/DELETE `/playlists/:id` | Detail / edit / delete. |
| GET `/playlists/:id/songs` | Ordered, paginated. |
| POST `/playlists/:id/songs` | `{songIds[], beforeId?}` add. |
| DELETE `/playlists/:id/songs/:entryId` | Remove entry. |
| PUT `/playlists/:id/songs/:entryId/position` | `{afterId?, beforeId?}` reorder (fractional position, one-row write). |
| GET `/favorites?type=song\|video` | Paginated. |
| PUT/DELETE `/favorites/songs/:id` , `/favorites/videos/:id` | Idempotent add/remove. |
| GET `/history` , POST `/history` | Recently played; POST `{songId\|videoId, playedMs, completed}`. |
| GET `/progress/:type/:id`, PUT `/progress/:type/:id` | Resume position `{positionMs, durationMs}`. |
| GET `/queue` | `{items, currentIndex, positionMs, shuffle, repeat, version}`. |
| PUT `/queue` | Replace queue; body includes `version`; 409 `VERSION_CONFLICT` with the latest queue if stale. |
| GET `/videos`, `/videos/:id`; PATCH, DELETE | Video library (P5 list/detail, P6 categories/edit). |
| GET `/videos/categories`, POST/PATCH/DELETE | Categories (P6). |
| GET/POST/PATCH/DELETE `/folders` | Media vault (P6). |

## Devices, downloads, sync (P7)

| Method & path | Description |
|---|---|
| GET/POST `/devices`, DELETE `/devices/:id` | Register / list / revoke clients. |
| GET/POST `/downloads`, DELETE `/downloads/:id` | Offline download metadata per device. |
| GET `/sync/changes?since=` | Incremental change feed (planned). |

## Status codes
200 OK, 201 created, 202 accepted (async work), 204 no content, 400 validation, 401 unauthenticated/expired, 403 forbidden, 404 not found (also returned for other users' resources, to avoid leaking existence), 409 conflict, 429 rate limited.
