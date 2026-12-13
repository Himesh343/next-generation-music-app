import { Body, Controller, Get, HttpCode, Post, Put, Query } from '@nestjs/common';
import { CurrentUser, type AuthUser } from '../../common/decorators/auth.decorators';
import type { Paginated } from '../../common/interceptors/envelope.interceptor';
import { PageQuery } from '../../common/pagination/cursor';
import { RecordPlayDto, SaveProgressDto } from './dto/history.dto';
import { HistoryService, type HistoryEntryDto, type MediaRef, type ProgressDto } from './history.service';

@Controller({ path: 'history', version: '1' })
export class HistoryController {
  constructor(private readonly history: HistoryService) {}

  @Post()
  record(@CurrentUser() u: AuthUser, @Body() dto: RecordPlayDto): Promise<{ id: string }> { return this.history.record(u.id, dto); }

  @Get()
  list(@CurrentUser() u: AuthUser, @Query() q: PageQuery): Promise<Paginated<HistoryEntryDto>> { return this.history.list(u.id, q); }

  @Get('recent-songs')
  recent(@CurrentUser() u: AuthUser): Promise<(MediaRef & { lastPlayedAt: string })[]> { return this.history.recentSongs(u.id); }
}

@Controller({ path: 'progress', version: '1' })
export class ProgressController {
  constructor(private readonly history: HistoryService) {}

  @Put() @HttpCode(204)
  async save(@CurrentUser() u: AuthUser, @Body() dto: SaveProgressDto): Promise<void> { await this.history.saveProgress(u.id, dto); }

  @Get('continue')
  continue(@CurrentUser() u: AuthUser): Promise<ProgressDto[]> { return this.history.continueWatching(u.id); }
}
