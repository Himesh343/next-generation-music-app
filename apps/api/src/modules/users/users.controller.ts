import { Body, Controller, Get, Patch } from '@nestjs/common';
import type { UserSettings } from '@prisma/client';
import { CurrentUser, type AuthUser } from '../../common/decorators/auth.decorators';
import { UpdateProfileDto, UpdateSettingsDto } from './dto/users.dto';
import { UsersService, type ProfileDto } from './users.service';

@Controller({ path: 'users/me', version: '1' })
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  me(@CurrentUser() user: AuthUser): Promise<ProfileDto> {
    return this.users.getMe(user.id);
  }

  @Patch()
  update(@CurrentUser() user: AuthUser, @Body() dto: UpdateProfileDto): Promise<ProfileDto> {
    return this.users.updateProfile(user.id, dto);
  }

  @Get('settings')
  settings(@CurrentUser() user: AuthUser): Promise<UserSettings> {
    return this.users.getSettings(user.id);
  }

  @Patch('settings')
  updateSettings(@CurrentUser() user: AuthUser, @Body() dto: UpdateSettingsDto): Promise<UserSettings> {
    return this.users.updateSettings(user.id, dto);
  }
}
