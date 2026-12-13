import { Transform } from 'class-transformer';
import { IsEmail, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';

const lower = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toLowerCase() : value);
const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
// Mirrors passwordSchema in @resonate/shared.
const STRONG = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{10,128}$/;
const STRONG_MSG = 'Password must be 10-128 characters with upper, lower case letters and a digit';

export class RegisterDto {
  @Transform(lower) @IsEmail() @MaxLength(254) email: string;
  @IsString() @Matches(STRONG, { message: STRONG_MSG }) password: string;
  @Transform(trim) @IsString() @MinLength(1) @MaxLength(80) displayName: string;
}

export class LoginDto {
  @Transform(lower) @IsEmail() email: string;
  @IsString() @MinLength(1) @MaxLength(128) password: string;
}

export class RefreshDto {
  @IsString() @MinLength(32) @MaxLength(256) refreshToken: string;
}

export class ForgotPasswordDto {
  @Transform(lower) @IsEmail() email: string;
}

export class ResetPasswordDto {
  @IsString() @MinLength(32) @MaxLength(256) token: string;
  @IsString() @Matches(STRONG, { message: STRONG_MSG }) password: string;
}

export class ClientInfo {
  @IsOptional() @IsString() @MaxLength(255) userAgent?: string;
  @IsOptional() @IsString() @MaxLength(64) ip?: string;
}
