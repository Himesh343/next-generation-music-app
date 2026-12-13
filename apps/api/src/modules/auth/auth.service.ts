import { ConflictException, Inject, Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Prisma, type User, type UserProfile } from '@prisma/client';
import type { AuthResult, AuthTokens, UserDto } from '@resonate/shared';
import * as argon2 from 'argon2';
import { ENV } from '../../config/config.module';
import type { Env } from '../../config/env';
import { uuidv7 } from '../../common/ids';
import { PrismaService } from '../../prisma/prisma.service';
import type { LoginDto, RegisterDto } from './dto/auth.dto';
import { generateOpaqueToken, hashToken } from './token.util';

interface ClientMeta {
  userAgent?: string;
  ip?: string;
}

const RESET_TTL_MS = 30 * 60 * 1000;
// Pre-computed hash used to keep login timing constant when the email does not exist.
const DUMMY_HASH = '$argon2id$v=19$m=19456,t=2,p=1$c29tZXNhbHRzb21lc2FsdA$GpZ3sK/oH9p7VIiV56G/64Zo/8GaUw434IimaPqxwCo';

export function toUserDto(user: User, profile: UserProfile | null): UserDto {
  return {
    id: user.id,
    email: user.email,
    role: user.role,
    displayName: profile?.displayName ?? user.email.split('@')[0] ?? '',
    avatarUrl: null, // signed avatar URLs are issued once avatar upload lands (Phase 4)
    createdAt: user.createdAt.toISOString(),
  };
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  async register(dto: RegisterDto, meta: ClientMeta): Promise<AuthResult> {
    const passwordHash = await argon2.hash(dto.password, { type: argon2.argon2id });
    const id = uuidv7();
    try {
      const user = await this.prisma.user.create({
        data: {
          id,
          email: dto.email,
          passwordHash,
          profile: { create: { displayName: dto.displayName } },
          settings: { create: {} },
          storageUsage: { create: {} },
        },
        include: { profile: true },
      });
      return { user: toUserDto(user, user.profile), tokens: await this.issueTokens(user, uuidv7(), meta) };
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new ConflictException({ code: 'EMAIL_TAKEN', message: 'An account with this email already exists' });
      }
      throw err;
    }
  }

  async login(dto: LoginDto, meta: ClientMeta): Promise<AuthResult> {
    const user = await this.prisma.user.findUnique({ where: { email: dto.email }, include: { profile: true } });
    const ok = await argon2.verify(user?.passwordHash ?? DUMMY_HASH, dto.password).catch(() => false);
    if (!user || !ok || user.deletedAt) {
      throw new UnauthorizedException({ code: 'INVALID_CREDENTIALS', message: 'Email or password is incorrect' });
    }
    return { user: toUserDto(user, user.profile), tokens: await this.issueTokens(user, uuidv7(), meta) };
  }

  /**
   * Rotates a refresh token. A token that was already rotated (or revoked) being
   * presented again signals theft: the whole family is revoked.
   */
  async refresh(rawToken: string, meta: ClientMeta): Promise<AuthTokens> {
    const existing = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: hashToken(rawToken) },
      include: { user: true },
    });
    const invalid = new UnauthorizedException({ code: 'INVALID_REFRESH_TOKEN', message: 'Session expired, please sign in again' });
    if (!existing) throw invalid;

    if (existing.revokedAt) {
      await this.revokeFamily(existing.familyId);
      this.logger.warn({ userId: existing.userId, familyId: existing.familyId }, 'Refresh token reuse detected');
      throw invalid;
    }
    if (existing.expiresAt <= new Date() || existing.user.deletedAt) throw invalid;

    // Atomically claim the token so concurrent refreshes cannot both succeed.
    const claimed = await this.prisma.refreshToken.updateMany({
      where: { id: existing.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (claimed.count !== 1) {
      await this.revokeFamily(existing.familyId);
      throw invalid;
    }
    const tokens = await this.issueTokens(existing.user, existing.familyId, meta, existing.id);
    return tokens;
  }

  async logout(rawToken: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { tokenHash: hashToken(rawToken), revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async logoutAll(userId: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
  }

  /**
   * Always resolves the same way whether or not the email exists (no account enumeration).
   * Returns the raw token only so a mailer can send it; the controller never exposes it.
   */
  async forgotPassword(email: string): Promise<string | null> {
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user || user.deletedAt) return null;
    const token = generateOpaqueToken();
    await this.prisma.passwordResetToken.create({
      data: { id: uuidv7(), userId: user.id, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + RESET_TTL_MS) },
    });
    return token;
  }

  async resetPassword(rawToken: string, password: string): Promise<void> {
    const record = await this.prisma.passwordResetToken.findUnique({ where: { tokenHash: hashToken(rawToken) } });
    if (!record || record.usedAt || record.expiresAt <= new Date()) {
      throw new UnauthorizedException({ code: 'INVALID_RESET_TOKEN', message: 'Reset link is invalid or has expired' });
    }
    const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
    await this.prisma.$transaction([
      this.prisma.passwordResetToken.update({ where: { id: record.id }, data: { usedAt: new Date() } }),
      this.prisma.user.update({ where: { id: record.userId }, data: { passwordHash } }),
      // A password reset signs the user out everywhere.
      this.prisma.refreshToken.updateMany({ where: { userId: record.userId, revokedAt: null }, data: { revokedAt: new Date() } }),
    ]);
  }

  private async revokeFamily(familyId: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({ where: { familyId, revokedAt: null }, data: { revokedAt: new Date() } });
  }

  private async issueTokens(user: User, familyId: string, meta: ClientMeta, previousId?: string): Promise<AuthTokens> {
    const accessToken = await this.jwt.signAsync({ sub: user.id, role: user.role });
    const refreshToken = generateOpaqueToken();
    const id = uuidv7();
    await this.prisma.refreshToken.create({
      data: {
        id,
        userId: user.id,
        familyId,
        tokenHash: hashToken(refreshToken),
        userAgent: meta.userAgent?.slice(0, 255),
        ip: meta.ip?.slice(0, 64),
        expiresAt: new Date(Date.now() + this.env.REFRESH_TOKEN_TTL_DAYS * 86_400_000),
      },
    });
    if (previousId) {
      await this.prisma.refreshToken.update({ where: { id: previousId }, data: { replacedById: id } });
    }
    return { accessToken, refreshToken, expiresIn: this.env.JWT_ACCESS_TTL_SECONDS };
  }
}
