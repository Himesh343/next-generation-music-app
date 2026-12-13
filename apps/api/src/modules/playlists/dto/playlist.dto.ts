import { ArrayMaxSize, ArrayMinSize, IsArray, IsEnum, IsOptional, IsString, IsUUID, MaxLength, MinLength, ValidateIf } from 'class-validator';
import { PlaylistVisibility } from '@prisma/client';

export class CreatePlaylistDto {
  @IsString() @MinLength(1) @MaxLength(255) name!: string;
  @IsOptional() @IsString() @MaxLength(1000) description?: string;
  @IsOptional() @IsEnum(PlaylistVisibility) visibility?: PlaylistVisibility;
}

export class UpdatePlaylistDto {
  @IsOptional() @IsString() @MinLength(1) @MaxLength(255) name?: string;
  @IsOptional() @IsString() @MaxLength(1000) description?: string;
  @IsOptional() @IsEnum(PlaylistVisibility) visibility?: PlaylistVisibility;
}

export class AddSongsDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(500) @IsUUID('all', { each: true }) songIds!: string[];
}

export class MoveEntryDto {
  @IsOptional() @ValidateIf((_o, v) => v !== null) @IsUUID() afterEntryId?: string | null;
}
