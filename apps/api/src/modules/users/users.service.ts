import { Injectable, NotFoundException } from '@nestjs/common';
import type { UserSettings } from '@prisma/client';
import type { UserDto } from '@resonate/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { toUserDto } from '../auth/auth.service';
import type { UpdateProfileDto, UpdateSettingsDto } from './dto/users.dto';

export interface ProfileDto extends UserDto {
  bio: string | null;
  visibility: 'PRIVATE' | 'PUBLIC';
  storage: { usedBytes: string; quotaBytes: string; audioCount: number; videoCount: number };
}

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async getMe(userId: string): Promise<ProfileDto> {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
      include: { profile: true, storageUsage: true },
    });
    if (!user) throw new NotFoundException('User not found');
    return {
      ...toUserDto(user, user.profile),
      bio: user.profile?.bio ?? null,
      visibility: user.profile?.visibility ?? 'PRIVATE',
      // BigInt is serialised as a string to stay JSON-safe.
      storage: {
        usedBytes: (user.storageUsage?.usedBytes ?? 0n).toString(),
        quotaBytes: (user.storageUsage?.quotaBytes ?? 0n).toString(),
        audioCount: user.storageUsage?.audioCount ?? 0,
        videoCount: user.storageUsage?.videoCount ?? 0,
      },
    };
  }

  async updateProfile(userId: string, dto: UpdateProfileDto): Promise<ProfileDto> {
    await this.prisma.userProfile.upsert({
      where: { userId },
      update: dto,
      create: { userId, displayName: dto.displayName ?? 'Listener', bio: dto.bio, visibility: dto.visibility },
    });
    return this.getMe(userId);
  }

  getSettings(userId: string): Promise<UserSettings> {
    return this.prisma.userSettings.upsert({ where: { userId }, update: {}, create: { userId } });
  }

  updateSettings(userId: string, dto: UpdateSettingsDto): Promise<UserSettings> {
    return this.prisma.userSettings.upsert({ where: { userId }, update: dto, create: { userId, ...dto } });
  }
}
