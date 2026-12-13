# Resonate: next-generation music and video streaming

A personal-first music and video streaming platform: upload your own library (10,000+ items per user), stream it anywhere, on web, iOS and Android.

> "Resonate" is a working name. It appears only in UI copy and package names.

## Monorepo

| Path | What |
|---|---|
| `apps/api` | NestJS API (modular monolith), Prisma/PostgreSQL, S3-compatible storage |
| `apps/web` | Next.js web app (sidebar, persistent player) |
| `apps/mobile` | Expo / React Native app (tabs, mini player) |
| `packages/shared` | Shared API contracts (Zod schemas, types, media limits) |
| `docs/` | Architecture, ER diagram, API, media pipeline, design system, roadmap, ADRs |

Start with [docs/architecture.md](docs/architecture.md) and [docs/roadmap.md](docs/roadmap.md).

## Quick start (everything local, $0)

Requirements: Node 20+, pnpm 10, Docker.

```bash
pnpm install
docker compose up -d                 # Postgres, Redis, MinIO (+ creates the private bucket)
cp apps/api/.env.example apps/api/.env
pnpm --filter @resonate/shared build
pnpm --filter @resonate/api exec prisma migrate deploy
pnpm dev:api                         # http://localhost:4000/api/v1/health/live
pnpm --filter @resonate/api dev:worker   # media worker (needs ffmpeg on PATH)
pnpm dev:web                         # http://localhost:3000
pnpm dev:mobile                      # Expo
```

MinIO console: http://localhost:9001 (resonate / resonate-secret, dev only).

## Tests

```bash
pnpm --filter @resonate/api test     # unit + e2e auth tests (needs Postgres from docker compose)
pnpm --filter @resonate/web test     # player store tests
pnpm typecheck
```

## Status

- Phase 1 (architecture and planning): done, see `docs/`.
- Phase 2 (foundation): done. Monorepo, API, web, mobile, Prisma schema with migrations, Docker Compose (dev and prod).
- Phase 3 (auth): API done (register, login, refresh-token rotation with reuse detection, logout, forgot/reset password, profile, settings). Web and mobile sign-in screens are wired to it.
- Phase 4 (media infrastructure): API done. Direct-to-storage uploads (validation, quota, sha256 duplicate detection, size integrity check, retry, abort, bulk via batchId), BullMQ worker with FFmpeg (tags, artist/album/genre, artwork, AAC transcode for non-streamable audio, video thumbnail and HLS ladder), owner-only signed streaming URLs with Range seeking.
  - Not yet: S3 multipart for files over 5 GB, signed HLS playlist rewriting (video plays progressively for now), upload UI.
- Phase 5 (music features): API done. Keyset-paginated songs (recent / title / recently played, filters), albums, artists, genres, metadata editing, delete with storage accounting, trigram-backed search, playlists with fractional reordering, favorites, play history, recently played, continue listening.
- Next: wire the web and mobile library, player and upload UIs to these APIs (Phase 5/7), then video features (Phase 6). See [docs/roadmap.md](docs/roadmap.md).
