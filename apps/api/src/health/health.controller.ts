import { Controller, Get, Inject, ServiceUnavailableException } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { Public } from '../common/decorators/auth.decorators';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from './redis.service';
import { STORAGE_PROVIDER, type StorageProvider } from '../modules/storage/storage.provider';

@Public()
@SkipThrottle()
@Controller({ path: 'health', version: '1' })
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    @Inject(STORAGE_PROVIDER) private readonly storage: StorageProvider,
  ) {}

  /** Liveness: the process is up. */
  @Get('live')
  live(): { status: 'ok' } {
    return { status: 'ok' };
  }

  /** Readiness: dependencies are reachable. 503 if any is down. */
  @Get('ready')
  async ready(): Promise<{ status: 'ok'; checks: Record<string, boolean> }> {
    const [database, redis, storage] = await Promise.all([
      this.prisma.$queryRaw`SELECT 1`.then(() => true).catch(() => false),
      this.redis.ping(),
      this.storage.ping(),
    ]);
    const checks = { database, redis, storage };
    if (!database || !redis || !storage) {
      throw new ServiceUnavailableException({ code: 'NOT_READY', message: 'Dependencies unavailable', checks });
    }
    return { status: 'ok', checks };
  }
}
