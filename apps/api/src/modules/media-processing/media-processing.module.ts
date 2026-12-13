import { Module } from '@nestjs/common';
import { MediaProcessorService } from './media-processor.service';

@Module({ providers: [MediaProcessorService], exports: [MediaProcessorService] })
export class MediaProcessingModule {}
