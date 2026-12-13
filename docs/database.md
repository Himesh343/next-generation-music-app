# Database

PostgreSQL 16 via Prisma (`apps/api/prisma/schema.prisma`). Extensions: `pg_trgm`, `citext`. Tables are snake_case plural; ids are app-generated time-ordered UUIDs (UUIDv7-style); timestamps are `timestamptz(3)`.

## ER diagram

```mermaid
erDiagram
    users ||--o| user_profiles : has
    users ||--o| user_settings : has
    users ||--o| storage_usage : has
    users ||--o{ refresh_tokens : owns
    users ||--o{ password_reset_tokens : owns
    users ||--o{ devices : owns
    users ||--o{ media_files : owns
    users ||--o{ upload_sessions : starts
    users ||--o{ artists : owns
    users ||--o{ albums : owns
    users ||--o{ genres : owns
    users ||--o{ songs : owns
    users ||--o{ videos : owns
    users ||--o{ video_categories : owns
    users ||--o{ folders : owns
    users ||--o{ playlists : owns
    users ||--o{ favorites : has
    users ||--o{ playback_history : logs
    users ||--o{ playback_progress : tracks
    users ||--o{ user_library : saves
    users ||--o| playback_queues : has
    users ||--o{ offline_downloads : has
    artists ||--o{ albums : "SetNull"
    artists ||--o{ songs : "SetNull"
    albums ||--o{ songs : "SetNull"
    genres ||--o{ songs : "SetNull"
    folders ||--o{ folders : "parent (Cascade)"
    folders ||--o{ songs : "SetNull"
    folders ||--o{ videos : "SetNull"
    video_categories ||--o{ videos : "SetNull"
    media_files ||--o{ songs : "original (Restrict), stream, artwork"
    media_files ||--o{ albums : artwork
    media_files ||--o{ videos : "original (Restrict), hls, thumbnail"
    playlists ||--o{ playlist_songs : contains
    songs ||--o{ playlist_songs : in
    playback_queues ||--o{ queue_items : contains
    songs ||--o{ queue_items : in
    songs ||--o{ favorites : ""
    videos ||--o{ favorites : ""
    songs ||--o{ playback_history : ""
    videos ||--o{ playback_history : ""
    songs ||--o{ playback_progress : ""
    videos ||--o{ playback_progress : ""
    songs ||--o{ offline_downloads : ""
    videos ||--o{ offline_downloads : ""
    songs ||--o{ user_library : ""
    videos ||--o{ user_library : ""

    users {
        uuid id PK
        citext email UK
        string password_hash
        enum role "USER|ADMIN"
        bool email_verified
        timestamptz deleted_at "soft delete"
    }
    user_profiles { uuid user_id PK_FK
        string display_name
        string avatar_key
        enum visibility }
    user_settings { uuid user_id PK_FK
        enum theme
        string audio_quality
        bool autoplay
        int crossfade_seconds }
    refresh_tokens {
        uuid id PK
        uuid user_id FK
        uuid family_id
        char64 token_hash UK
        timestamptz expires_at
        timestamptz revoked_at
        uuid replaced_by_id
    }
    password_reset_tokens { uuid id PK
        uuid user_id FK
        char64 token_hash UK
        timestamptz used_at }
    devices { uuid id PK
        uuid user_id FK
        string name
        string platform }
    storage_usage { uuid user_id PK_FK
        bigint used_bytes
        bigint quota_bytes
        int audio_count
        int video_count }
    media_files {
        uuid id PK
        uuid owner_id FK
        enum role "ORIGINAL|AUDIO_STREAM|VIDEO_HLS_MASTER|VIDEO_HLS_VARIANT|ARTWORK|THUMBNAIL"
        string bucket
        string storage_key
        string mime_type
        bigint size_bytes
        char64 sha256
        int duration_ms
    }
    upload_sessions {
        uuid id PK
        uuid user_id FK
        enum kind "AUDIO|VIDEO"
        enum status "INITIATED..DUPLICATE"
        string original_name
        bigint size_bytes
        char64 sha256
        string storage_key
        string multipart_id
        uuid batch_id
        uuid result_song_id
        uuid result_video_id
        timestamptz expires_at
    }
    artists { uuid id PK
        uuid owner_id FK
        string name
        string sort_name }
    albums { uuid id PK
        uuid owner_id FK
        uuid artist_id FK
        string title
        int year
        uuid artwork_id FK }
    genres { uuid id PK
        uuid owner_id FK
        string name }
    songs {
        uuid id PK
        uuid owner_id FK
        string title
        uuid artist_id FK
        uuid album_id FK
        uuid genre_id FK
        uuid folder_id FK
        uuid original_file_id FK
        uuid stream_file_id FK
        uuid artwork_id FK
        string original_filename
        int duration_ms
        enum status "PENDING..READY|FAILED"
        int play_count
    }
    video_categories { uuid id PK
        uuid owner_id FK
        string name }
    videos {
        uuid id PK
        uuid owner_id FK
        string title
        uuid category_id FK
        uuid original_file_id FK
        uuid hls_master_id FK
        uuid thumbnail_id FK
        string[] renditions
        enum status
    }
    folders { uuid id PK
        uuid owner_id FK
        uuid parent_id FK
        string name }
    user_library { uuid id PK
        uuid user_id FK
        uuid song_id FK
        uuid video_id FK }
    playlists { uuid id PK
        uuid owner_id FK
        string name
        enum visibility
        int song_count
        bigint duration_ms }
    playlist_songs { uuid id PK
        uuid playlist_id FK
        uuid song_id FK
        float position }
    favorites { uuid id PK
        uuid user_id FK
        uuid song_id FK
        uuid video_id FK }
    playback_history { uuid id PK
        uuid user_id FK
        uuid song_id FK
        uuid video_id FK
        int played_ms
        timestamptz played_at }
    playback_progress { uuid id PK
        uuid user_id FK
        int position_ms
        int duration_ms }
    playback_queues { uuid user_id PK_FK
        int current_index
        bool shuffle
        enum repeat
        int version }
    queue_items { uuid id PK
        uuid queue_id FK
        uuid song_id FK
        float position }
    offline_downloads { uuid id PK
        uuid user_id FK
        uuid device_id FK
        uuid song_id FK
        uuid video_id FK }
```

Design notes:
- The catalog is **per user**; artists/albums/genres are unique per `(owner_id, name)`, so metadata edits never leak across users.
- Business tables reference `media_files`, never raw storage keys (except `avatar_key`, `cover_key`).
- Favorites, history, progress, library, downloads each point to a song **or** a video (two nullable FKs, enforced by service logic and unique `(user, song)` / `(user, video)` pairs).

## Indexing strategy

1. **Owner first.** Every query is "this user's X", so every index on a user-owned table starts with `owner_id`/`user_id`.
2. **Keyset pagination** on `(owner_id, created_at DESC, id)` for `songs` and `videos` (and `(user_id, played_at DESC)`, `(user_id, created_at DESC)` for history/favorites). No `OFFSET`; the cursor encodes the last `(created_at, id)`. Stable at 10k+ rows per user.
3. **Sort/filter indexes** on songs: `(owner, title)`, `(owner, artist_id)`, `(owner, album_id, disc_number, track_number)`, `(owner, genre_id)`, `(owner, year)`, `(owner, last_played_at DESC)`, `(owner, status)`.
4. **Fractional ordering**: `(playlist_id, position)` and `(queue_id, position)`.
5. **Search** (`pg_trgm`), added in a raw SQL migration because Prisma cannot express them:

```sql
CREATE INDEX songs_title_trgm ON songs USING gin (title gin_trgm_ops);
CREATE INDEX songs_original_filename_trgm ON songs USING gin (original_filename gin_trgm_ops);
CREATE INDEX artists_name_trgm ON artists USING gin (name gin_trgm_ops);
CREATE INDEX albums_title_trgm ON albums USING gin (title gin_trgm_ops);
CREATE INDEX videos_title_trgm ON videos USING gin (title gin_trgm_ops);
```
Queries filter `owner_id = $1` plus `ILIKE`/`%` similarity; rank by `similarity()`.
6. **Housekeeping**: `upload_sessions(status, expires_at)` for stale-session cleanup; `media_files(owner_id, sha256)` for duplicate detection; unique `refresh_tokens(token_hash)`.

## Cascade behavior

| Relation | On delete |
|---|---|
| Any `user_id`/`owner_id` -> users | Cascade (account deletion removes all data; storage objects removed by a cleanup job) |
| songs/videos -> original `media_files` | **Restrict** (cannot orphan a catalog item) |
| songs/videos/albums -> stream, artwork, HLS, thumbnail files | SetNull |
| songs -> artist/album/genre/folder | SetNull (deleting an album keeps songs) |
| albums -> artist | SetNull |
| folders -> parent folder | Cascade (subfolders); items inside become unfiled |
| playlist_songs, queue_items, favorites, history, progress, library, downloads -> song/video | Cascade |
| playlist_songs -> playlist, queue_items -> queue | Cascade |

Users use soft delete (`deleted_at`) first; hard delete is a background purge.

## Migration strategy

- Development: `pnpm --filter api prisma migrate dev --name <change>`; commit the generated `prisma/migrations/*`.
- CI and containers: `prisma migrate deploy` only (never `dev`/`db push`), run as a one-shot step before the API starts.
- Raw-SQL pieces (trigram indexes) live in the migration files themselves so every environment is identical.
- Destructive changes use expand/contract: add nullable column, backfill, switch code, drop in a later release.
- `prisma generate` runs in the build; the worker and API share one client.

## Backup & restore

- **Postgres**: nightly `pg_dump -Fc -f resonate-$(date +%F).dump "$DATABASE_URL"`; restore with `pg_restore --clean --if-exists -d "$DATABASE_URL" file.dump`. Keep 7 daily / 4 weekly; for production add WAL archiving/PITR.
- **Object storage (MinIO)**: `mc mirror --overwrite --remove local/resonate backup/resonate` to a second bucket/host. Only `ORIGINAL`, artwork and avatar objects are essential; transcodes/HLS can be regenerated from originals by re-enqueueing jobs.
- Back up DB and storage in the same window; after a restore, run a reconciliation script that flags `media_files` rows whose object is missing.
- Redis holds only cache and BullMQ jobs; it is not backed up.
- Test a restore into a scratch database monthly.
