# System Architecture

Working product name: **Resonate** (placeholder; easy to rename, it only appears in UI copy and package names).

## 1. Overview

Resonate is a personal-first music and video streaming platform. Users upload their own media (10,000+ items per user is a first-class requirement), the platform processes it in the background, and streams it to web and mobile clients with a persistent player.

The backend is a **modular monolith** (NestJS). It is a single deployable unit with strict internal module boundaries, so modules can be split into services later if load demands it, without paying the operational cost of microservices today.

## 2. Architecture diagram

```mermaid
flowchart LR
    subgraph Clients
        WEB["Web app<br/>Next.js (App Router)"]
        MOB["Mobile app<br/>Expo / React Native"]
    end

    subgraph API["API (NestJS modular monolith) /api/v1"]
        AUTH[Auth / Users]
        LIB[Music / Albums / Artists / Genres]
        PL[Playlists / Favorites / History / Queue]
        VID[Videos]
        UP[Upload]
        STR[Streaming]
        SRCH[Search]
        STORE[[Storage abstraction<br/>S3-compatible driver]]
    end

    subgraph Workers["Worker process (same codebase)"]
        MP[MediaProcessing<br/>BullMQ consumers + FFmpeg]
    end

    PG[(PostgreSQL<br/>Prisma)]
    RD[(Redis<br/>cache + BullMQ)]
    S3[(MinIO / S3 / R2)]

    WEB -- REST + JWT --> API
    MOB -- REST + JWT --> API
    WEB -- presigned PUT --> S3
    MOB -- presigned PUT --> S3
    WEB -- range GET / HLS via signed URL --> S3
    MOB -- range GET / HLS via signed URL --> S3

    API --> PG
    API --> RD
    STORE --> S3
    UP -- enqueue job --> RD
    RD -- job --> MP
    MP --> S3
    MP --> PG
```

Key properties:

- **Media bytes never pass through the API.** Clients upload directly to object storage with short-lived presigned URLs and stream via short-lived signed URLs. The API only authorizes and issues URLs.
- **The worker is the same codebase** started with a different entrypoint (`main.worker.ts`), so business logic and Prisma models are shared with no duplication.
- **All infrastructure is addressed via environment variables.** Swapping MinIO for S3 or R2 is a config change (`STORAGE_*`).

## 3. Technology justification

| Concern | Choice | Why |
|---|---|---|
| Monorepo | pnpm workspaces | Fast, disk-efficient, first-class workspace protocol; shared contracts package consumed by all apps. |
| Backend | NestJS + TypeScript | Mandated. DI + modules map cleanly to the modular-monolith boundaries. |
| DB | PostgreSQL + Prisma | Mandated. Strong relational model, `pg_trgm` for fast fuzzy search, Prisma migrations for schema evolution. |
| Search | PostgreSQL `pg_trgm` GIN indexes | Fast substring/fuzzy search across 10k+ rows per user with zero extra infrastructure. Can move to Meilisearch/OpenSearch later behind `SearchModule`. |
| Cache + jobs | Redis + BullMQ | Mandated. BullMQ gives retries, backoff, concurrency limits, and job progress. |
| Object storage | MinIO (dev) via AWS SDK v3 | S3 API is the de-facto standard; the same driver talks to S3, R2, Backblaze B2, Wasabi. |
| Media | FFmpeg / ffprobe | Industry standard for metadata extraction, thumbnailing, transcoding and HLS packaging. |
| Validation / contracts | Zod (shared package) + class-validator (API DTOs) | Zod schemas are shared by web and mobile for form validation and response typing; Nest DTOs give request validation at the edge. |
| Auth | JWT access (15 min) + opaque rotating refresh tokens (30 days) | Short-lived access tokens; refresh tokens are stored hashed, rotated on every use, with reuse detection that revokes the whole token family. |
| Web | Next.js App Router | Mandated. Server components for marketing/static shell, client components for the player and library (interactive, authenticated). |
| Mobile | Expo (React Native) + expo-router | Mandated. `expo-audio`/`react-native-track-player` for background playback & lock-screen controls (needs a dev build, not Expo Go). |
| Lists | `@tanstack/react-virtual` (web), `FlashList`/`FlatList` (mobile) | Virtualization so 10k-item libraries render only what is visible. |
| Data fetching | TanStack Query (web + mobile) | Cache, pagination (`useInfiniteQuery`), background refetch, request de-duplication. |
| Client state | Zustand | Tiny store for player/queue state; selectors avoid re-rendering the whole tree on every progress tick. |

## 4. Repository layout

```
.
├── apps/
│   ├── api/          NestJS API + worker (modular monolith)
│   ├── web/          Next.js web application
│   └── mobile/       Expo React Native application
├── packages/
│   └── shared/       API contracts: Zod schemas, TS types, constants (formats, limits)
├── docker/           Dockerfiles and infra config
├── docs/             Architecture, ER diagram, API, media pipeline, roadmap, ADRs
├── docker-compose.yml        Dev infrastructure (Postgres, Redis, MinIO)
└── docker-compose.prod.yml   Production-style stack (api, worker, web + infra)
```

## 5. Backend module structure

```
apps/api/src/
├── main.ts                    HTTP entrypoint
├── main.worker.ts             BullMQ worker entrypoint (Phase 4)
├── app.module.ts
├── config/                    Typed, validated env config (Zod)
├── common/                    Cross-cutting: filters, interceptors, guards, decorators, pagination
├── prisma/                    PrismaService (global)
├── health/                    /health/live, /health/ready (DB, Redis, storage)
└── modules/
    ├── auth/                  register, login, refresh rotation, logout, forgot/reset password
    ├── users/                 profile, settings, privacy
    ├── storage/               StorageProvider interface + S3 implementation
    ├── upload/                upload sessions, presigned URLs, completion, dedupe     (Phase 4)
    ├── media-processing/      BullMQ processors, ffprobe/ffmpeg wrappers              (Phase 4)
    ├── music/ albums/ artists/ genres/                                                (Phase 5)
    ├── playlists/ favorites/ history/ queue/ player/                                  (Phase 5)
    ├── search/                                                                        (Phase 5)
    ├── videos/                                                                        (Phase 6)
    └── analytics/                                                                     (Phase 8)
```

Layering inside each module:

- **Controller**: HTTP only (routing, DTO validation, auth decorators). No business logic.
- **Service**: business rules and orchestration.
- **Repository**: Prisma access for that aggregate; services never build raw queries across module boundaries.
- **DTOs**: `class-validator` classes at the edge; response shapes mirror `@resonate/shared` types.

Cross-cutting conventions:

- URI versioning: every route is under `/api/v1`.
- Consistent envelope: `{ data, meta? }` for success, `{ error: { code, message, details?, requestId } }` for failures (global exception filter).
- Cursor pagination everywhere a list can grow large: `?cursor=<id>&limit=50` → `meta.nextCursor`.
- Structured JSON logging with a per-request id (`x-request-id`).
- Rate limiting via `@nestjs/throttler` (stricter on auth routes).
- Role-based authorization (`USER`, `ADMIN`) via a `@Roles()` decorator and guard.

## 6. Web application structure

```
apps/web/src/
├── app/
│   ├── (auth)/login, register, forgot-password, reset-password
│   └── (app)/                 Authenticated shell: sidebar + main + persistent player bar
│       ├── page.tsx           Home
│       ├── search/  library/  videos/  upload/  playlists/[id]/  albums/[id]/  artists/[id]/  settings/
├── components/                ui/ (design-system primitives), layout/, player/, media/
├── lib/                       api client, auth session, query client
├── stores/                    player store (Zustand)
└── styles/                    design tokens (CSS variables)
```

The player lives in the `(app)` layout, which never unmounts during client-side navigation, so playback is never interrupted by route changes.

## 7. Mobile application structure

```
apps/mobile/
├── app/                       expo-router
│   ├── (auth)/                login, register
│   └── (tabs)/                home, search, library, videos, profile  (+ mini player above tab bar)
│       └── player.tsx         full-screen player (modal)
├── src/
│   ├── components/  theme/  lib/ (api client, secure token storage)  stores/
```

Tokens are stored in `expo-secure-store`. Background audio and lock-screen controls use `react-native-track-player` in a development build (Phase 7).

## 8. Environments and configuration

All runtime config is read from environment variables and validated at boot (the API refuses to start with invalid config). See `.env.example` files in each app. No hostnames, paths or credentials are hard-coded.

## 9. Deployment shape (future)

- `api` and `worker` containers from one image (different command), horizontally scalable.
- `web` as a standalone Next.js container (or any Node host).
- Managed Postgres / Redis / S3-compatible storage can replace the compose services by changing env vars only.
- Health checks: `GET /api/v1/health/live` (process up) and `GET /api/v1/health/ready` (DB + Redis + storage reachable).
