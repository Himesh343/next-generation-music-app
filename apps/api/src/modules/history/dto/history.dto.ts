import { IsBoolean, IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';

export class RecordPlayDto {
  @IsOptional() @IsUUID() songId?: string;
  @IsOptional() @IsUUID() videoId?: string;
  @IsInt() @Min(0) @Max(86_400_000) playedMs!: number;
  @IsBoolean() completed!: boolean;
}

export class SaveProgressDto {
  @IsOptional() @IsUUID() songId?: string;
  @IsOptional() @IsUUID() videoId?: string;
  @IsInt() @Min(0) @Max(86_400_000) positionMs!: number;
  @IsInt() @Min(1) @Max(86_400_000) durationMs!: number;
}
