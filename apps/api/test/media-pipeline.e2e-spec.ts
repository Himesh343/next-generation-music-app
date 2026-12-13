import { execFileSync } from 'node:child_process';
import { copyFileSync, createReadStream, existsSync, mkdirSync, mkdtempSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/bootstrap';
import { loadEnv } from '../src/config/env';
import type { ProcessMediaJob } from '../src/modules/media-processing/media-jobs';
import { MediaProcessingModule } from '../src/modules/media-processing/media-processing.module';
import { MediaProcessorService } from '../src/modules/media-processing/media-processor.service';
import { STORAGE_PROVIDER, type StorageProvider } from '../src/modules/storage/storage.provider';
import { MediaQueue } from '../src/modules/upload/media-queue.provider';
import { PrismaService } from '../src/prisma/prisma.service';

/** Local-disk stand-in for S3 so the pipeline runs without MinIO. "PUT url" is a file path. */
class DiskStorage implements StorageProvider {
  readonly bucket = 'test-bucket';
  constructor(private readonly root: string) {}
  path(key: string) { return join(this.root, key); }
  async presignPut(key: string) { return `file://${this.path(key)}`; }
  async presignGet(key: string) { return `file://${this.path(key)}?signed=1`; }
  async head(key: string) { return existsSync(this.path(key)) ? { sizeBytes: statSync(this.path(key)).size } : null; }
  async delete() {}
  async downloadToFile(key: string, filePath: string) { copyFileSync(this.path(key), filePath); }
  async uploadFile(key: string, filePath: string) {
    mkdirSync(dirname(this.path(key)), { recursive: true });
    copyFileSync(filePath, this.path(key));
    return { sizeBytes: statSync(filePath).size };
  }
  async ping() { return true; }
}

const sha256 = (file: string) =>
  new Promise<string>((resolve) => {
    const h = createHash('sha256');
    createReadStream(file).on('data', (c) => h.update(c)).on('end', () => resolve(h.digest('hex')));
  });

describe('Upload → process → stream (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const jobs: ProcessMediaJob[] = [];
  const root = mkdtempSync(join(tmpdir(), 'storage-'));
  const storage = new DiskStorage(root);
  const domain = `media-${Date.now()}.test`;
  let token = '';
  let otherToken = '';
  const mp3 = join(root, 'fixture.mp3');

  beforeAll(async () => {
    execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2',
      '-metadata', 'title=Night Drive', '-metadata', 'artist=The Midnights', '-metadata', 'album=Neon',
      '-metadata', 'genre=Synthwave', '-metadata', 'date=2021', '-metadata', 'track=2/9', '-y', mp3]);
    const moduleRef = await Test.createTestingModule({ imports: [AppModule, MediaProcessingModule] })
      .overrideProvider(STORAGE_PROVIDER).useValue(storage)
      .overrideProvider(MediaQueue).useValue({ enqueue: async (j: ProcessMediaJob) => { jobs.push(j); } })
      .compile();
    app = moduleRef.createNestApplication();
    configureApp(app, loadEnv());
    await app.init();
    prisma = app.get(PrismaService);
    const reg = async (name: string) =>
      (await request(app.getHttpServer()).post('/api/v1/auth/register')
        .send({ email: `${name}@${domain}`, password: 'Sup3rSecretPass', displayName: name }).expect(201)).body.data.tokens.accessToken as string;
    token = await reg('owner');
    otherToken = await reg('intruder');
  });

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { email: { endsWith: `@${domain}` } } });
    await app.close();
  });

  const http = () => request(app.getHttpServer());

  it('rejects disguised files', async () => {
    const res = await http().post('/api/v1/uploads').set('Authorization', `Bearer ${token}`)
      .send({ fileName: 'script.php', mimeType: 'audio/mpeg', sizeBytes: 100 }).expect(400);
    expect(res.body.error.code).toBe('EXTENSION_MISMATCH');
  });

  it('uploads, verifies, processes metadata and streams only to the owner', async () => {
    const size = statSync(mp3).size;
    const hash = await sha256(mp3);
    const auth = { Authorization: `Bearer ${token}` };

    const ticket = await http().post('/api/v1/uploads').set(auth)
      .send({ fileName: '02 - night_drive.mp3', mimeType: 'audio/mpeg', sizeBytes: size, sha256: hash }).expect(201);
    const { uploadId, uploadUrl } = ticket.body.data as { uploadId: string; uploadUrl: string };

    // Completing before the bytes arrive fails cleanly.
    await http().post(`/api/v1/uploads/${uploadId}/complete`).set(auth).expect(400);

    // "Client PUTs directly to storage."
    const dest = uploadUrl.replace('file://', '');
    mkdirSync(dirname(dest), { recursive: true });
    copyFileSync(mp3, dest);

    // Another user cannot see or complete it.
    await http().post(`/api/v1/uploads/${uploadId}/complete`).set('Authorization', `Bearer ${otherToken}`).expect(404);

    const done = await http().post(`/api/v1/uploads/${uploadId}/complete`).set(auth).expect(200);
    const songId: string = done.body.data.songId;
    expect(jobs).toHaveLength(1);

    await app.get(MediaProcessorService).process(jobs[0]!);

    const song = await prisma.song.findUniqueOrThrow({ where: { id: songId }, include: { artist: true, album: true, genre: true, originalFile: true } });
    expect(song).toMatchObject({ status: 'READY', title: 'Night Drive', trackNumber: 2, year: 2021 });
    expect(song.artist?.name).toBe('The Midnights');
    expect(song.artist?.sortName).toBe('Midnights');
    expect(song.album?.title).toBe('Neon');
    expect(song.genre?.name).toBe('Synthwave');
    expect(song.durationMs).toBeGreaterThan(1500);
    expect(song.originalFile.sha256).toBe(hash);

    const usage = await prisma.storageUsage.findUniqueOrThrow({ where: { userId: song.ownerId } });
    expect(usage.audioCount).toBe(1);
    expect(usage.usedBytes).toBeGreaterThan(0n);

    const stream = await http().get(`/api/v1/stream/songs/${songId}`).set(auth).expect(200);
    expect(stream.body.data.url).toContain('signed=1');
    await http().get(`/api/v1/stream/songs/${songId}`).set('Authorization', `Bearer ${otherToken}`).expect(404);

    // Same content again is caught before upload.
    const dup = await http().post('/api/v1/uploads').set(auth)
      .send({ fileName: 'copy.mp3', mimeType: 'audio/mpeg', sizeBytes: size, sha256: hash }).expect(409);
    expect(dup.body.error.code).toBe('DUPLICATE');
    expect(dup.body.error.details.songId).toBe(songId);
  });

  it('fails integrity check when the uploaded size differs', async () => {
    const auth = { Authorization: `Bearer ${token}` };
    const ticket = await http().post('/api/v1/uploads').set(auth)
      .send({ fileName: 'partial.mp3', mimeType: 'audio/mpeg', sizeBytes: 999_999 }).expect(201);
    const dest = (ticket.body.data.uploadUrl as string).replace('file://', '');
    mkdirSync(dirname(dest), { recursive: true });
    writeFileSync(dest, Buffer.alloc(10));
    const res = await http().post(`/api/v1/uploads/${ticket.body.data.uploadId}/complete`).set(auth).expect(400);
    expect(res.body.error.code).toBe('INTEGRITY_FAILED');
  });
});
