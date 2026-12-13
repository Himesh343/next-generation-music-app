import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { RolesGuard } from './common/guards/roles.guard';
import { EnvelopeInterceptor } from './common/interceptors/envelope.interceptor';
import { ConfigModule } from './config/config.module';
import { HealthModule } from './health/health.module';
import { AuthModule } from './modules/auth/auth.module';
import { StorageModule } from './modules/storage/storage.module';
import { FavoritesModule } from './modules/favorites/favorites.module';
import { HistoryModule } from './modules/history/history.module';
import { MusicModule } from './modules/music/music.module';
import { PlaylistsModule } from './modules/playlists/playlists.module';
import { SearchModule } from './modules/search/search.module';
import { StreamingModule } from './modules/streaming/streaming.module';
import { UploadModule } from './modules/upload/upload.module';
import { UsersModule } from './modules/users/users.module';
import { PrismaModule } from './prisma/prisma.module';

@Module({
  imports: [
    ConfigModule,
    PrismaModule,
    // Default: 120 requests / minute / IP. Redis-backed storage arrives with multi-instance deploys.
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 120 }]),
    StorageModule,
    HealthModule,
    AuthModule,
    UsersModule,
    UploadModule,
    StreamingModule,
    MusicModule,
    SearchModule,
    PlaylistsModule,
    FavoritesModule,
    HistoryModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_INTERCEPTOR, useClass: EnvelopeInterceptor },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
})
export class AppModule {}
