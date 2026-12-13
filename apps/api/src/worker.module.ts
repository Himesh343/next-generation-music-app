import { Module } from '@nestjs/common';
import { ConfigModule } from './config/config.module';
import { MediaProcessingModule } from './modules/media-processing/media-processing.module';
import { StorageModule } from './modules/storage/storage.module';
import { PrismaModule } from './prisma/prisma.module';

/** Root module of the media worker process (no HTTP server). */
@Module({ imports: [ConfigModule, PrismaModule, StorageModule, MediaProcessingModule] })
export class WorkerModule {}
