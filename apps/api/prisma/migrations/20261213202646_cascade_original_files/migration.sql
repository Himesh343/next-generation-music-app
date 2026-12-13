-- DropForeignKey
ALTER TABLE "songs" DROP CONSTRAINT "songs_original_file_id_fkey";

-- DropForeignKey
ALTER TABLE "videos" DROP CONSTRAINT "videos_original_file_id_fkey";

-- DropIndex
DROP INDEX "albums_title_trgm_idx";

-- DropIndex
DROP INDEX "artists_name_trgm_idx";

-- DropIndex
DROP INDEX "genres_name_trgm_idx";

-- DropIndex
DROP INDEX "songs_original_filename_trgm_idx";

-- DropIndex
DROP INDEX "songs_title_trgm_idx";

-- DropIndex
DROP INDEX "videos_title_trgm_idx";

-- AddForeignKey
ALTER TABLE "songs" ADD CONSTRAINT "songs_original_file_id_fkey" FOREIGN KEY ("original_file_id") REFERENCES "media_files"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "videos" ADD CONSTRAINT "videos_original_file_id_fkey" FOREIGN KEY ("original_file_id") REFERENCES "media_files"("id") ON DELETE CASCADE ON UPDATE CASCADE;
