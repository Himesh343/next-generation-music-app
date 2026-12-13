import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Query } from '@nestjs/common';
import { CurrentUser, type AuthUser } from '../../common/decorators/auth.decorators';
import { PageQuery } from '../../common/pagination/cursor';
import { ListSongsQuery, UpdateSongDto } from './dto/music.dto';
import { MusicService } from './music.service';

@Controller({ version: '1' })
export class MusicController {
  constructor(private readonly music: MusicService) {}

  @Get('songs')
  songs(@CurrentUser() u: AuthUser, @Query() q: ListSongsQuery) {
    return this.music.listSongs(u.id, q);
  }

  @Get('songs/:id')
  song(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.music.getSong(u.id, id);
  }

  @Get('songs/:id/artwork')
  artwork(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.music.artworkUrl(u.id, id);
  }

  @Patch('songs/:id')
  update(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateSongDto) {
    return this.music.updateSong(u.id, id, dto);
  }

  @Delete('songs/:id')
  @HttpCode(204)
  async remove(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.music.deleteSong(u.id, id);
  }

  @Get('artists')
  artists(@CurrentUser() u: AuthUser, @Query() q: PageQuery) {
    return this.music.listArtists(u.id, q.cursor, q.limit);
  }

  @Get('artists/:id')
  artist(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.music.getArtist(u.id, id);
  }

  @Get('albums')
  albums(@CurrentUser() u: AuthUser, @Query() q: PageQuery) {
    return this.music.listAlbums(u.id, q.cursor, q.limit);
  }

  @Get('albums/:id')
  album(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.music.getAlbum(u.id, id);
  }

  @Get('genres')
  genres(@CurrentUser() u: AuthUser) {
    return this.music.listGenres(u.id);
  }
}
