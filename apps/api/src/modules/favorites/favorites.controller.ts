import { Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Put, Query } from '@nestjs/common';
import { CurrentUser, type AuthUser } from '../../common/decorators/auth.decorators';
import type { Paginated } from '../../common/interceptors/envelope.interceptor';
import { PageQuery } from '../../common/pagination/cursor';
import { FavoritesService, type FavoriteSongDto } from './favorites.service';

@Controller({ path: 'favorites', version: '1' })
export class FavoritesController {
  constructor(private readonly favorites: FavoritesService) {}

  @Get('songs')
  songs(@CurrentUser() u: AuthUser, @Query() q: PageQuery): Promise<Paginated<FavoriteSongDto>> { return this.favorites.listSongs(u.id, q); }

  @Put('songs/:songId') @HttpCode(204)
  async addSong(@CurrentUser() u: AuthUser, @Param('songId', ParseUUIDPipe) id: string): Promise<void> { await this.favorites.addSong(u.id, id); }

  @Delete('songs/:songId') @HttpCode(204)
  async removeSong(@CurrentUser() u: AuthUser, @Param('songId', ParseUUIDPipe) id: string): Promise<void> { await this.favorites.removeSong(u.id, id); }

  @Put('videos/:videoId') @HttpCode(204)
  async addVideo(@CurrentUser() u: AuthUser, @Param('videoId', ParseUUIDPipe) id: string): Promise<void> { await this.favorites.addVideo(u.id, id); }

  @Delete('videos/:videoId') @HttpCode(204)
  async removeVideo(@CurrentUser() u: AuthUser, @Param('videoId', ParseUUIDPipe) id: string): Promise<void> { await this.favorites.removeVideo(u.id, id); }
}
