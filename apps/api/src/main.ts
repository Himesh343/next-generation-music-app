import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { configureApp } from './bootstrap';
import { loadEnv } from './config/env';

async function bootstrap(): Promise<void> {
  const env = loadEnv();
  const app = await NestFactory.create(AppModule, { bufferLogs: false });
  configureApp(app, env);
  await app.listen(env.PORT);
  Logger.log(`API listening on http://localhost:${env.PORT}/api/v1`, 'Bootstrap');
}

void bootstrap();
