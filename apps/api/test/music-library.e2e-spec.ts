import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/bootstrap';
import { loadEnv } from '../src/config/env';
import { uuidv7 } from '../src/common/ids';
import { STORAGE_PROVIDER } from '../src/modules/storage/storage.provider';
import { PrismaService } from '../src/prisma/prisma.service';

describe('Music library & search (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const domain = `music-${Date.now()}.test`;
  let token = '';
  let other = '';
  let ownerId = '';
  const songIds: string[] = [];

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(STORAGE_PROVIDER)
      .useValue({ bucket: 'b', delete: async () => undefined, presignGet: async () => 'signed', ping: async () => true })
      .compile();
    app = moduleRef.createNestApplication();
    configureApp(app, loadEnv());
    await app.init();
    prisma = app.get(PrismaService);
    const reg = async (n: string) =>
      (await request(app.getHttpServer()).post('/api/v1/auth/register').send({ email: `${n}@${domain}`, password: 'Sup3rSecretPass', displayName: n }).expect(201)).body.data;
    const a = await reg('a');
    token = a.tokens.accessToken;
    ownerId = a.user.id;
    other = (await reg('b')).tokens.accessToken;

    const artist = await prisma.artist.create({ data: { id: uuidv7(), ownerId, name: 'Aurora Lights', sortName: 'Aurora Lights' } });
    for (let i = 0; i < 7; i++) {
      const fileId = uuidv7();
      await prisma.mediaFile.create({ data: { id: fileId, ownerId, role: 'ORIGINAL', bucket: 'b', storageKey: `k/${fileId}`, mimeType: 'audio/mpeg', sizeBytes: 100n } });
      const id = uuidv7(Date.now() + i);
      songIds.push(id);
      await prisma.song.create({ data: { id, ownerId, title: `Track ${String.fromCharCode(71 - i)}`, artistId: i < 3 ? artist.id : null, originalFilename: `file_${i}.mp3`, originalFileId: fileId, status: 'READY', durationMs: 1000 } });
    }
    await prisma.storageUsage.update({ where: { userId: ownerId }, data: { usedBytes: 700n, audioCount: 7 } });
  });

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { email: { endsWith: `@${domain}` } } });
    await app.close();
  });

  const http = () => request(app.getHttpServer());
  const auth = () => ({ Authorization: `Bearer ${token}` });

  it('pages through songs newest-first with cursors and no overlap', async () => {
    const p1 = await http().get('/api/v1/songs?limit=4').set(auth()).expect(200);
    expect(p1.body.data).toHaveLength(4);
    expect(p1.body.data[0].id).toBe(songIds[6]);
    const p2 = await http().get(`/api/v1/songs?limit=4&cursor=${p1.body.meta.nextCursor}`).set(auth()).expect(200);
    expect(p2.body.data).toHaveLength(3);
    expect(p2.body.meta.nextCursor).toBeNull();
    const all = [...p1.body.data, ...p2.body.data].map((s: { id: string }) => s.id);
    expect(new Set(all).size).toBe(7);
  });

  it('sorts by title across pages', async () => {
    const p1 = await http().get('/api/v1/songs?limit=3&sort=title').set(auth()).expect(200);
    expect(p1.body.data.map((s: { title: string }) => s.title)).toEqual(['Track A', 'Track B', 'Track C']);
    const p2 = await http().get(`/api/v1/songs?limit=3&sort=title&cursor=${p1.body.meta.nextCursor}`).set(auth()).expect(200);
    expect(p2.body.data[0].title).toBe('Track D');
  });

  it('isolates libraries between users', async () => {
    const res = await http().get('/api/v1/songs').set('Authorization', `Bearer ${other}`).expect(200);
    expect(res.body.data).toHaveLength(0);
    await http().get(`/api/v1/songs/${songIds[0]}`).set('Authorization', `Bearer ${other}`).expect(404);
  });

  it('searches by artist, title and filename', async () => {
    const byArtist = await http().get('/api/v1/search?q=aurora').set(auth()).expect(200);
    expect(byArtist.body.data.songs).toHaveLength(3);
    expect(byArtist.body.data.artists[0].name).toBe('Aurora Lights');
    const byFile = await http().get('/api/v1/search?q=file_4&type=songs').set(auth()).expect(200);
    expect(byFile.body.data.songs).toHaveLength(1);
    const wildcard = await http().get('/api/v1/search?q=%25').set(auth()).expect(200);
    expect(wildcard.body.data.songs).toHaveLength(0);
  });

  it('edits metadata, creating artist/album/genre as needed, and deletes', async () => {
    const id = songIds[5]!;
    const res = await http().patch(`/api/v1/songs/${id}`).set(auth()).send({ title: 'Renamed', artist: 'The Comets', album: 'Orbit', genre: 'Ambient', year: 2019 }).expect(200);
    expect(res.body.data).toMatchObject({ title: 'Renamed', artist: { name: 'The Comets' }, album: { title: 'Orbit' }, genre: 'Ambient', year: 2019 });
    const artists = await http().get('/api/v1/artists').set(auth()).expect(200);
    expect(artists.body.data.map((a: { name: string }) => a.name)).toEqual(['Aurora Lights', 'The Comets']);
    const album = await http().get(`/api/v1/albums/${res.body.data.album.id}`).set(auth()).expect(200);
    expect(album.body.data.songs).toHaveLength(1);

    await http().delete(`/api/v1/songs/${id}`).set(auth()).expect(204);
    await http().get(`/api/v1/songs/${id}`).set(auth()).expect(404);
    const usage = await prisma.storageUsage.findUniqueOrThrow({ where: { userId: ownerId } });
    expect(usage.audioCount).toBe(6);
  });
});
