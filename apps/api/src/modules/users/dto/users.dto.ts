import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class UpdateProfileDto {
  @IsOptional() @Transform(trim) @IsString() @MinLength(1) @MaxLength(80) displayName?: string;
  @IsOptional() @IsString() @MaxLength(500) bio?: string;
  @IsOptional() @IsIn(['PRIVATE', 'PUBLIC']) visibility?: 'PRIVATE' | 'PUBLIC';
}

export class UpdateSettingsDto {
  @IsOptional() @IsIn(['DARK', 'LIGHT', 'SYSTEM']) theme?: 'DARK' | 'LIGHT' | 'SYSTEM';
  @IsOptional() @IsIn(['low', 'normal', 'high', 'lossless']) audioQuality?: string;
  @IsOptional() @IsBoolean() autoplay?: boolean;
  @IsOptional() @IsInt() @Min(0) @Max(12) crossfadeSeconds?: number;
  @IsOptional() @IsBoolean() showRecentlyPlayed?: boolean;
  @IsOptional() @IsBoolean() shareListeningHistory?: boolean;
}
