import { Module } from '@nestjs/common';
import { HistoryController, ProgressController } from './history.controller';
import { HistoryService } from './history.service';

@Module({ controllers: [HistoryController, ProgressController], providers: [HistoryService] })
export class HistoryModule {}
