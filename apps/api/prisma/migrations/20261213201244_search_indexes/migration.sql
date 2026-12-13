-- Trigram GIN indexes for fast substring / fuzzy search over large personal libraries.
-- Prisma cannot express these in schema.prisma, so they live in a raw SQL migration.
CREATE INDEX IF NOT EXISTS "songs_title_trgm_idx" ON "songs" USING GIN ("title" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "songs_original_filename_trgm_idx" ON "songs" USING GIN ("original_filename" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "artists_name_trgm_idx" ON "artists" USING GIN ("name" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "albums_title_trgm_idx" ON "albums" USING GIN ("title" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "genres_name_trgm_idx" ON "genres" USING GIN ("name" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "videos_title_trgm_idx" ON "videos" USING GIN ("title" gin_trgm_ops);

-- Polymorphic rows must reference exactly one of song/video.
ALTER TABLE "favorites" ADD CONSTRAINT "favorites_one_target" CHECK (num_nonnulls("song_id", "video_id") = 1);
ALTER TABLE "user_library" ADD CONSTRAINT "user_library_one_target" CHECK (num_nonnulls("song_id", "video_id") = 1);
ALTER TABLE "playback_history" ADD CONSTRAINT "playback_history_one_target" CHECK (num_nonnulls("song_id", "video_id") = 1);
ALTER TABLE "playback_progress" ADD CONSTRAINT "playback_progress_one_target" CHECK (num_nonnulls("song_id", "video_id") = 1);
ALTER TABLE "offline_downloads" ADD CONSTRAINT "offline_downloads_one_target" CHECK (num_nonnulls("song_id", "video_id") = 1);
