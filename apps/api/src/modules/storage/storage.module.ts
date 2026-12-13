import { Global, Module } from '@nestjs/common';
import { ENV } from '../../config/config.module';
import type { Env } from '../../config/env';
import { S3StorageProvider } from './s3-storage.provider';
import { STORAGE_PROVIDER } from './storage.provider';

@Global()
@Module({
  providers: [{ provide: STORAGE_PROVIDER, inject: [ENV], useFactory: (env: Env) => new S3StorageProvider(env) }],
  exports: [STORAGE_PROVIDER],
})
export class StorageModule {}
