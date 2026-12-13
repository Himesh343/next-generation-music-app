import { Module } from '@nestjs/common';
import { MediaQueue } from './media-queue.provider';
import { UploadController } from './upload.controller';
import { UploadService } from './upload.service';

@Module({ controllers: [UploadController], providers: [UploadService, MediaQueue], exports: [MediaQueue] })
export class UploadModule {}
