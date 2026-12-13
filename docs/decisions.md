# Architecture Decision Records

Format: context, decision, consequences. All decisions are Accepted unless noted.

## ADR-001 Modular monolith
**Context**: single small team, personal-scale product, many related domains. **Decision**: one NestJS application with strict module boundaries and no cross-module table access. **Consequences**: simple deploys, transactions, and debugging; modules can be extracted later if load requires; discipline needed to keep boundaries.

## ADR-002 pnpm monorepo
**Context**: web, mobile, API, and shared contracts evolve together. **Decision**: pnpm workspaces (`apps/*`, `packages/*`), with `packages/shared` holding zod schemas and constants. **Consequences**: one source of truth for types and validation, atomic cross-app changes, fast installs; mobile (Metro) needs workspace configuration.

## ADR-003 Direct-to-storage uploads
**Context**: large audio/video files (up to 10 GiB) would saturate the API. **Decision**: clients PUT to presigned URLs (multipart for large files); the API only authorizes, then verifies (HEAD size, worker-computed sha256). **Consequences**: API stays light and scalable; resumable parts; requires CORS on the bucket and a completion step plus cleanup of abandoned sessions.

## ADR-004 Per-user catalog
**Context**: this is a personal library, not a shared catalog. **Decision**: artists, albums, genres, songs, and videos are scoped to `owner_id`, with uniqueness per owner. **Consequences**: isolated metadata edits, trivial authorization (owner filter), owner-first indexes; duplicates across users are not deduplicated (acceptable; storage dedupe can be added later by sha256).

## ADR-005 Opaque rotating refresh tokens with family reuse detection
**Context**: need revocable long-lived sessions across web and mobile. **Decision**: short-lived JWT access tokens; random opaque refresh tokens stored only as SHA-256 hashes; each refresh rotates the token within a `family_id`; presenting an already-rotated token revokes the entire family. **Consequences**: stolen-token replay is detected, logout and logout-all are real revocations; requires a DB read per refresh and careful handling of concurrent refreshes (short grace handling by clients).

## ADR-006 pg_trgm instead of a separate search engine (initially)
**Context**: search is per-user over titles, names, and filenames, at most tens of thousands of rows per user. **Decision**: PostgreSQL `pg_trgm` GIN indexes filtered by `owner_id`. **Consequences**: no extra infrastructure or sync; typo-tolerant substring search; revisit (Meilisearch/OpenSearch) if full-text, lyrics search, or cross-user search arrive.

## ADR-007 Fractional positions for playlist and queue ordering
**Context**: drag-reorder must be cheap with large playlists. **Decision**: `position` is a float rank; moving an item sets the midpoint of its neighbors (one row write); a rebalance routine renumbers when gaps become too small. **Consequences**: O(1) reorders, simple concurrent edits; occasional rebalance; the queue additionally uses a `version` for optimistic concurrency.

## ADR-008 Worker shares the codebase
**Context**: media processing needs the same models, config, and storage abstraction as the API. **Decision**: the worker is a second entrypoint (`main.worker.ts`) of the same NestJS app/image, consuming BullMQ queues. **Consequences**: no duplicated logic or Prisma client; API and workers scale independently via process count; the worker image must include FFmpeg.
