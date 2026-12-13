# Media Pipeline

Bytes go client <-> object storage directly. The API only issues URLs and records state; the worker (same codebase, BullMQ consumer) does all heavy lifting.

## Upload and processing flow

```mermaid
sequenceDiagram
    autonumber
    participant C as Client
    participant A as API
    participant DB as PostgreSQL
    participant S as MinIO / S3
    participant Q as Redis (BullMQ)
    participant W as Worker

    C->>A: POST /uploads {filename, size, mime, sha256?}
    A->>DB: quota check, duplicate check (owner_id, sha256)
    A->>DB: create upload_session INITIATED
    A->>S: presign PUT (or CreateMultipartUpload + part URLs)
    A-->>C: {uploadId, mode, url / partSize}
    C->>S: PUT bytes (direct, parts in parallel if multipart)
    C->>A: POST /uploads/:id/parts (more part URLs, optional)
    C->>A: POST /uploads/:id/complete {parts[etags]}
    A->>S: CompleteMultipartUpload, HEAD object
    A->>A: HEAD size == declared size?
    A->>DB: session COMPLETED, song/video PENDING->UPLOADED
    A->>Q: enqueue process-media {uploadId}
    A-->>C: 202
    Q->>W: job
    W->>S: stream original, compute sha256
    W->>DB: sha256 matches / duplicate? (DUPLICATE -> delete object)
    W->>W: ffprobe + music-metadata tags
    W->>W: extract embedded artwork
    alt audio, not streamable (flac, wav, ogg, opus...)
        W->>W: ffmpeg transcode AAC 256k
        W->>S: put AUDIO_STREAM
    else video
        W->>W: thumbnail frame
        W->>W: ffmpeg HLS ladder 1080p / 720p / 480p
        W->>S: put master + variant playlists + segments
    end
    W->>DB: upsert artist/album/genre, media_files, status PROCESSING -> READY
    W->>DB: update storage_usage
    C->>A: GET /uploads?batchId (poll) -> READY
```

## Steps in detail

1. **Init**: validates format/size against `packages/shared` (`AUDIO_FORMATS`, `VIDEO_FORMATS`, 500 MiB audio / 10 GiB video), checks quota. Files >= 64 MiB use multipart with 16 MiB parts; smaller use a single presigned PUT. Sessions expire (`expires_at`) and are swept by a cleanup job (aborting dangling multiparts).
2. **Integrity**: `complete` does a HEAD and compares size. The worker streams the object and computes **sha256**, comparing with the client-declared hash when given; mismatch -> `FAILED` (`errorMessage`), object deleted.
3. **Duplicate detection**: unique-per-user by `(owner_id, sha256)` on ORIGINAL files. Declared hash allows early 409 at init; worker confirms. Duplicate sessions end `DUPLICATE` and link to the existing item (`result_song_id`).
4. **Metadata**: ffprobe (duration, bitrate, codecs, dimensions) plus music-metadata (title, artist, album, track, year, genre, picture). Missing tags fall back to the filename. Artists/albums/genres are upserted per owner.
5. **Artwork**: embedded picture extracted, resized, stored as `ARTWORK`; shared by album.
6. **Audio**: MP3/AAC/M4A stream as-is; other formats get AAC 256k `AUDIO_STREAM`.
7. **Video**: poster `THUMBNAIL` plus HLS (fMP4/TS segments) ladder 1080p/720p/480p, never upscaling beyond source; `videos.renditions` records what was produced.
8. **Status**: `PENDING -> UPLOADED -> PROCESSING -> READY | FAILED`; list endpoints can show non-READY items with their state.

## Retry and backoff

BullMQ jobs: 4 attempts, exponential backoff starting at 15 s (15s, 30s, 60s, 120s), `jobId = uploadId` for idempotency, concurrency configurable (`WORKER_CONCURRENCY`; video jobs on a lower-concurrency queue). Steps are idempotent (outputs keyed by media id). Permanent errors (corrupt file, unsupported codec) skip retries and set `FAILED` with `processing_error`. Users can re-trigger failed items. Failed jobs are retained for inspection.

## Streaming

- `GET /stream/songs/:id` returns a **short-lived signed URL** (default 10 min) to the stream object; the browser/native player hits storage directly, which handles **HTTP Range** (206) for seeking. The URL is re-requested when it nears expiry.
- `GET /stream/videos/:id/hls` returns a signed master playlist URL. Variant playlists and segments are served through signed requests (a signed prefix, or the API rewriting playlist URIs to signed URLs); players adapt across renditions with hls.js (web) or native HLS (iOS/AVPlayer, ExoPlayer on Android).
- Ownership is verified by the API before any URL is issued; buckets are private; no public object URLs.
- Offline downloads fetch the audio stream object via the same signed URL and are tracked in `offline_downloads`.
