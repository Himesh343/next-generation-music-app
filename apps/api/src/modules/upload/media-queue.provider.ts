import { Inject, Injectable, OnModuleDestroy } from '@nestjs/common';
import { Queue } from 'bullmq';
import { ENV } from '../../config/config.module';
import type { Env } from '../../config/env';
import { MEDIA_QUEUE, type ProcessMediaJob } from '../media-processing/media-jobs';

/** Producer side of the media-processing queue. The worker process consumes it. */
@Injectable()
export class MediaQueue implements OnModuleDestroy {
  private queue: Queue<ProcessMediaJob> | null = null;

  constructor(@Inject(ENV) private readonly env: Env) {}

  private get q(): Queue<ProcessMediaJob> {
    this.queue ??= new Queue<ProcessMediaJob>(MEDIA_QUEUE, {
      connection: { url: this.env.REDIS_URL, maxRetriesPerRequest: null },
    });
    return this.queue;
  }

  async enqueue(job: ProcessMediaJob): Promise<void> {
    await this.q.add('process', job, {
      jobId: `${job.kind}-${job.mediaId}`, // idempotent: completing twice does not double-process
      attempts: 3,
      backoff: { type: 'exponential', delay: 10_000 },
      removeOnComplete: 1000,
      removeOnFail: 5000,
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.queue?.close();
  }
}
