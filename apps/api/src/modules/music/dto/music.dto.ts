import { Transform } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min, MinLength } from 'class-validator';
import { PageQuery } from '../../../common/pagination/cursor';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export const SONG_SORTS = ['recent', 'title', 'played'] as const;
export type SongSort = (typeof SONG_SORTS)[number];

export class ListSongsQuery extends PageQuery {
  @IsOptional() @IsIn(SONG_SORTS) sort: SongSort = 'recent';
  @IsOptional() @IsUUID() artistId?: string;
  @IsOptional() @IsUUID() albumId?: string;
  @IsOptional() @IsUUID() genreId?: string;
  @IsOptional() @Transform(({ value }) => Number(value)) @IsInt() @Min(1000) @Max(3000) year?: number;
  @IsOptional() @IsIn(['PENDING', 'UPLOADED', 'PROCESSING', 'READY', 'FAILED']) status?: 'PENDING' | 'UPLOADED' | 'PROCESSING' | 'READY' | 'FAILED';
}

/** Manual metadata corrections. Names are resolved to (or create) the owner's artist/album/genre. */
export class UpdateSongDto {
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(255) title?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(255) artist?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(255) album?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(100) genre?: string;
  @IsOptional() @IsInt() @Min(1000) @Max(3000) year?: number;
  @IsOptional() @IsInt() @Min(1) @Max(999) trackNumber?: number;
}

export class SearchQuery {
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(100) q: string;
  @IsOptional() @IsIn(['all', 'songs', 'artists', 'albums', 'genres', 'videos']) type: 'all' | 'songs' | 'artists' | 'albums' | 'genres' | 'videos' = 'all';
  @IsOptional() @Transform(({ value }) => Number(value)) @IsInt() @Min(1) @Max(50) limit: number = 20;
}
