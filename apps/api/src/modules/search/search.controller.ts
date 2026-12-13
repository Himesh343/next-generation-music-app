import { Controller, Get, Query } from '@nestjs/common';
import { CurrentUser, type AuthUser } from '../../common/decorators/auth.decorators';
import { SearchQuery } from '../music/dto/music.dto';
import { SearchService, type SearchResults } from './search.service';

@Controller({ path: 'search', version: '1' })
export class SearchController {
  constructor(private readonly search: SearchService) {}

  @Get()
  run(@CurrentUser() u: AuthUser, @Query() q: SearchQuery): Promise<SearchResults> {
    return this.search.search(u.id, q.q, q.type, q.limit);
  }
}
