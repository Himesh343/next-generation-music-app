import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { Worker } from 'bullmq';
import { loadEnv } from './config/env';
import { MEDIA_QUEUE, type ProcessMediaJob } from './modules/media-processing/media-jobs';
import { MediaProcessorService } from './modules/media-processing/media-processor.service';
import { WorkerModule } from './worker.module';

async function bootstrap(): Promise<void> {
  const env = loadEnv();
  const logger = new Logger('MediaWorker');
  const app = await NestFactory.createApplicationContext(WorkerModule);
  const processor = app.get(MediaProcessorService);
  const url = new URL(env.REDIS_URL);

  const worker = new Worker<ProcessMediaJob>(
    MEDIA_QUEUE,
    async (job) => {
      logger.log(`Processing ${job.data.kind} ${job.data.mediaId} (attempt ${job.attemptsMade + 1})`);
      await processor.process(job.data);
    },
    {
      concurrency: 2,
      connection: {
        host: url.hostname,
        port: url.port ? Number(url.port) : 6379,
        username: url.username ? decodeURIComponent(url.username) : undefined,
        password: url.password ? decodeURIComponent(url.password) : undefined,
        db: url.pathname.length > 1 ? Number(url.pathname.slice(1)) : undefined,
        tls: url.protocol === 'rediss:' ? {} : undefined,
        maxRetriesPerRequest: null,
      },
    },
  );
  worker.on('failed', (job, err) => logger.warn(`Job ${job?.id ?? '?'} failed: ${err.message}`));
  worker.on('error', (err) => logger.error(err.message));
  logger.log(`Worker listening on queue "${MEDIA_QUEUE}"`);

  let closing = false;
  const shutdown = async (signal: string): Promise<void> => {
    if (closing) return;
    closing = true;
    logger.log(`${signal} received, draining worker...`);
    try {
      await worker.close();
      await app.close();
    } finally {
      process.exit(0);
    }
  };
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
}

void bootstrap();
