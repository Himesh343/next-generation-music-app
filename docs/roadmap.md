# Roadmap

| Phase | Scope | Status |
|---|---|---|
| 1 | Architecture, DB schema, API contract, design system docs | **Done** |
| 2 | Foundation: monorepo, Docker Compose (Postgres/Redis/MinIO), NestJS skeleton, Prisma schema, shared package, CI | **Done** |
| 3 | Auth + users | Backend **done in this PR** (register/login/refresh/logout/reset, users/settings, health); web and mobile auth screens scaffolded, wiring/polish remaining |
| 4 | Upload and media processing | Planned |
| 5 | Library, search, streaming | Planned |
| 6 | Playlists, favorites, history, queue, video | Planned |
| 7 | Sync, devices, offline downloads, storage mgmt | Planned |
| 8 | Hardening, observability, deployment | Planned |

## Phase 3 remaining
- Connect web and mobile auth screens to the API; token storage (httpOnly cookie or memory + refresh on web, SecureStore on mobile); automatic refresh on 401.
- Email delivery for password reset (SMTP/dev mailcatcher); optional email verification.
- E2E tests for refresh reuse detection.

## Phase 4 - Upload and media pipeline
- Upload module: init, parts, complete, abort, list by batch; quota and format validation.
- Storage abstraction (S3 driver, presign, HEAD, multipart).
- BullMQ worker entrypoint, process-media job, retry/backoff, cleanup of stale sessions.
- ffprobe + music-metadata extraction, artwork, AAC transcode, thumbnails, HLS ladder.
- sha256 verification and duplicate handling; storage_usage accounting.
- Web: drag-drop/folder bulk upload tray with resumable parts; mobile picker.

## Phase 5 - Library, search, streaming
- Songs/albums/artists/genres endpoints with keyset pagination and filters.
- pg_trgm migration and `/search`.
- Signed stream URLs, range playback, HLS endpoint, storage usage.
- Web: library views, persistent player, virtualized lists; mobile library and background audio.

## Phase 6 - Playlists, playback state, video
- Playlists with fractional ordering, favorites, history, progress, queue with versioning.
- Video library, categories, folders (vault), HLS player (hls.js / native).
- Smart queue (shuffle, repeat), recently played, continue watching.

## Phase 7 - Sync and offline
- Devices registry, cross-device queue/progress sync (polling then WebSocket/SSE).
- Offline downloads (mobile and PWA), download metadata API.
- Storage management UI, quotas, deletion/cleanup tools, lyrics/metadata editing.

## Phase 8 - Hardening and launch
- Rate limiting tuning, security review (headers, CORS, upload abuse), dependency audit.
- Observability: structured logs, request ids, metrics, tracing, BullMQ dashboard, alerts.
- Backup automation and restore drills, load tests at 10k+ items/user.
- Production deployment (container images, `migrate deploy`, CDN in front of storage), release pipeline for mobile.
