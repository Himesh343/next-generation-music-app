import { IsInt, IsOptional, IsString, IsUUID, Matches, MaxLength, Min, MinLength } from 'class-validator';

export class CreateUploadDto {
  @IsString() @MinLength(1) @MaxLength(255) fileName: string;
  @IsString() @MaxLength(127) mimeType: string;
  @IsInt() @Min(1) sizeBytes: number;
  /** Optional client-computed SHA-256 (hex). Enables instant duplicate detection; verified by the worker. */
  @IsOptional() @Matches(/^[a-f0-9]{64}$/) sha256?: string;
  /** Groups files of one bulk upload. */
  @IsOptional() @IsUUID() batchId?: string;
  @IsOptional() @IsUUID() folderId?: string;
}

export class ListUploadsQuery {
  @IsOptional() @IsUUID() batchId?: string;
}
