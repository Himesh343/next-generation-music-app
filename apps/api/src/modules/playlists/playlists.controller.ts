import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { CurrentUser, type AuthUser } from '../../common/decorators/auth.decorators';
import type { Paginated } from '../../common/interceptors/envelope.interceptor';
import { PageQuery } from '../../common/pagination/cursor';
import { AddSongsDto, CreatePlaylistDto, MoveEntryDto, UpdatePlaylistDto } from './dto/playlist.dto';
import { PlaylistsService, type PlaylistDto, type PlaylistEntryDto } from './playlists.service';

@Controller({ path: 'playlists', version: '1' })
export class PlaylistsController {
  constructor(private readonly playlists: PlaylistsService) {}

  @Get()
  list(@CurrentUser() u: AuthUser, @Query() q: PageQuery): Promise<Paginated<PlaylistDto>> { return this.playlists.list(u.id, q); }

  @Post()
  create(@CurrentUser() u: AuthUser, @Body() dto: CreatePlaylistDto): Promise<PlaylistDto> { return this.playlists.create(u.id, dto); }

  @Get(':id')
  get(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<PlaylistDto> { return this.playlists.get(u.id, id); }

  @Patch(':id')
  update(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdatePlaylistDto): Promise<PlaylistDto> {
    return this.playlists.update(u.id, id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> { await this.playlists.remove(u.id, id); }

  @Get(':id/songs')
  songs(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Query() q: PageQuery): Promise<Paginated<PlaylistEntryDto>> {
    return this.playlists.listSongs(u.id, id, q);
  }

  @Post(':id/songs')
  add(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AddSongsDto): Promise<PlaylistDto> {
    return this.playlists.addSongs(u.id, id, dto);
  }

  @Delete(':id/songs/:entryId')
  @HttpCode(204)
  async removeEntry(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('entryId', ParseUUIDPipe) entryId: string): Promise<void> {
    await this.playlists.removeEntry(u.id, id, entryId);
  }

  @Patch(':id/songs/:entryId')
  move(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('entryId', ParseUUIDPipe) entryId: string, @Body() dto: MoveEntryDto): Promise<{ id: string; position: number }> {
    return this.playlists.moveEntry(u.id, id, entryId, dto);
  }
}
