# Roadmap

| Phase | Scope | Status |
|---|---|---|
| 1 | Architecture, DB schema, API contract, design system docs | **Done** |
| 2 | Foundation: monorepo, Docker Compose (Postgres/Redis/MinIO), NestJS skeleton, Prisma schema, shared package, CI | **Done** |
| 3 | Auth + users | Backend **done** (register/login/refresh/logout/reset, users/settings, health); web and mobile auth screens scaffolded, wiring/polish remaining |
| 4 | Upload and media processing | Backend **done** (uploads, worker, signed streaming); multipart, HLS playlist signing and upload UI remaining |
| 5 | Library, search, streaming | API **done** (songs/albums/artists/genres, search, playlists, favorites, history, progress); web/mobile library UI remaining |
| 6 | Playlists, favorites, history, queue, video | Planned |
| 7 | Sync, devices, offline downloads, storage mgmt | Planned |
| 8 | Hardening, observability, deployment | Planned |

## Phase 3 remaining
- Connect web and mobile auth screens to the API; token storage (httpOnly cookie or memory + refresh on web, SecureStore on mobile); automatic refresh on 401.
- Email delivery for password reset (SMTP/dev mailcatcher); optional email verification.
- E2E tests for refresh reuse detection.

## Phase 4 - Upload and media pipeline
Done:
- Upload module: create (presigned PUT), complete (size integrity check), retry, abort, list by batch; MIME+extension+size validation; quota.
- Storage abstraction (S3 driver: presign, HEAD, download/upload for the worker).
- BullMQ worker entrypoint (`main.worker.ts`), idempotent jobs, 3 attempts with exponential backoff.
- ffprobe tag extraction, artist/album/genre upsert, artwork, AAC transcode, video thumbnail, HLS ladder.
- sha256 verification + duplicate detection (pre-upload and in the worker); storage_usage accounting.
- Owner-only signed stream URLs (`/stream/songs/:id`, `/stream/videos/:id`).

Remaining:
- S3 multipart uploads (files > 5 GB / resumable parts) and cleanup job for stale sessions.
- Signed HLS playlist rewriting endpoint (video currently streams progressively).
- Web: drag-drop/folder bulk upload tray; mobile picker.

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
