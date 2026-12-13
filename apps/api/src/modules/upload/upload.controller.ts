import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { CurrentUser, type AuthUser } from '../../common/decorators/auth.decorators';
import { CreateUploadDto, ListUploadsQuery } from './dto/upload.dto';
import { UploadService, type UploadSessionDto, type UploadTicket } from './upload.service';

@Controller({ path: 'uploads', version: '1' })
export class UploadController {
  constructor(private readonly uploads: UploadService) {}

  /** Start an upload: returns a presigned URL to PUT the file to directly. Call once per file for bulk uploads. */
  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateUploadDto): Promise<UploadTicket> {
    return this.uploads.create(user.id, dto);
  }

  @Get()
  list(@CurrentUser() user: AuthUser, @Query() q: ListUploadsQuery): Promise<UploadSessionDto[]> {
    return this.uploads.list(user.id, q.batchId);
  }

  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<UploadSessionDto> {
    return this.uploads.get(user.id, id);
  }

  @Post(':id/complete')
  @HttpCode(200)
  complete(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<UploadSessionDto> {
    return this.uploads.complete(user.id, id);
  }

  @Post(':id/retry')
  @HttpCode(200)
  retry(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<UploadTicket> {
    return this.uploads.retry(user.id, id);
  }

  @Post(':id/abort')
  @HttpCode(204)
  async abort(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.uploads.abort(user.id, id);
  }
}
