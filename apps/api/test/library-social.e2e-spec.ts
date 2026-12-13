import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/bootstrap';
import { uuidv7 } from '../src/common/ids';
import { loadEnv } from '../src/config/env';
import { FavoritesModule } from '../src/modules/favorites/favorites.module';
import { HistoryModule } from '../src/modules/history/history.module';
import { PlaylistsModule } from '../src/modules/playlists/playlists.module';
import { PrismaService } from '../src/prisma/prisma.service';

interface Entry { id: string; position: number; song: { id: string } }

describe('Playlists / favorites / history (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const domain = `lib-${Date.now()}.test`;
  let tokenA = '';
  let tokenB = '';
  let userA = '';
  const songs: string[] = [];
  const http = () => request(app.getHttpServer());
  const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule, PlaylistsModule, FavoritesModule, HistoryModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app, loadEnv());
    await app.init();
    prisma = app.get(PrismaService);
    const reg = async (name: string) =>
      (await http().post('/api/v1/auth/register').send({ email: `${name}@${domain}`, password: 'Sup3rSecretPass', displayName: name }).expect(201)).body.data.tokens.accessToken as string;
    tokenA = await reg('alice');
    tokenB = await reg('bob');
    const a = await prisma.user.findUniqueOrThrow({ where: { email: `alice@${domain}` } });
    userA = a.id;
    for (let i = 0; i < 3; i++) {
      const fileId = uuidv7();
      await prisma.mediaFile.create({ data: { id: fileId, ownerId: userA, role: 'ORIGINAL', bucket: 'test', storageKey: `${domain}/${fileId}`, mimeType: 'audio/mpeg', sizeBytes: 100n } });
      const id = uuidv7();
      await prisma.song.create({ data: { id, ownerId: userA, title: `Song ${i}`, durationMs: 1000 * (i + 1), originalFilename: `s${i}.mp3`, originalFileId: fileId, status: 'READY' } });
      songs.push(id);
    }
  });

  afterAll(async () => {
    await prisma.song.deleteMany({ where: { ownerId: userA } });
    await prisma.user.deleteMany({ where: { email: { endsWith: `@${domain}` } } });
    await app.close();
  });

  it('manages playlists with counters, reorder and isolation', async () => {
    const pl = (await http().post('/api/v1/playlists').set(auth(tokenA)).send({ name: 'Mix' }).expect(201)).body.data as { id: string };
    const added = (await http().post(`/api/v1/playlists/${pl.id}/songs`).set(auth(tokenA)).send({ songIds: songs }).expect(201)).body.data;
    expect(added.songCount).toBe(3);
    expect(added.durationMs).toBe(6000);

    const list = async (): Promise<Entry[]> => (await http().get(`/api/v1/playlists/${pl.id}/songs`).set(auth(tokenA)).expect(200)).body.data as Entry[];
    let entries = await list();
    expect(entries.map((e) => e.song.id)).toEqual(songs);

    // move last to top, then first-original after second
    const [e0, e1, e2] = entries as [Entry, Entry, Entry];
    await http().patch(`/api/v1/playlists/${pl.id}/songs/${e2.id}`).set(auth(tokenA)).send({ afterEntryId: null }).expect(200);
    entries = await list();
    expect(entries.map((e) => e.id)).toEqual([e2.id, e0.id, e1.id]);
    await http().patch(`/api/v1/playlists/${pl.id}/songs/${e0.id}`).set(auth(tokenA)).send({ afterEntryId: e1.id }).expect(200);
    entries = await list();
    expect(entries.map((e) => e.id)).toEqual([e2.id, e1.id, e0.id]);
    await http().patch(`/api/v1/playlists/${pl.id}/songs/${e0.id}`).set(auth(tokenA)).send({ afterEntryId: e2.id }).expect(200);
    entries = await list();
    expect(entries.map((e) => e.id)).toEqual([e2.id, e0.id, e1.id]);

    await http().delete(`/api/v1/playlists/${pl.id}/songs/${e1.id}`).set(auth(tokenA)).expect(204);
    const after = (await http().get(`/api/v1/playlists/${pl.id}`).set(auth(tokenA)).expect(200)).body.data;
    expect(after.songCount).toBe(2);
    expect(after.durationMs).toBe(4000);

    // pagination
    const p1 = (await http().get('/api/v1/playlists?limit=1').set(auth(tokenA)).expect(200)).body;
    expect(p1.data).toHaveLength(1);

    // cross-user isolation
    await http().get(`/api/v1/playlists/${pl.id}`).set(auth(tokenB)).expect(404);
    await http().patch(`/api/v1/playlists/${pl.id}`).set(auth(tokenB)).send({ name: 'x' }).expect(404);
    await http().get(`/api/v1/playlists/${pl.id}/songs`).set(auth(tokenB)).expect(404);
    await http().delete(`/api/v1/playlists/${pl.id}`).set(auth(tokenB)).expect(404);
    const plB = (await http().post('/api/v1/playlists').set(auth(tokenB)).send({ name: 'B' }).expect(201)).body.data as { id: string };
    await http().post(`/api/v1/playlists/${plB.id}/songs`).set(auth(tokenB)).send({ songIds: [songs[0]] }).expect(404);

    await http().patch(`/api/v1/playlists/${pl.id}`).set(auth(tokenA)).send({ name: 'Renamed', visibility: 'PUBLIC' }).expect(200);
    await http().delete(`/api/v1/playlists/${pl.id}`).set(auth(tokenA)).expect(204);
    await http().get(`/api/v1/playlists/${pl.id}`).set(auth(tokenA)).expect(404);
  });

  it('favorites are idempotent and user-scoped', async () => {
    const s = songs[0] as string;
    await http().put(`/api/v1/favorites/songs/${s}`).set(auth(tokenA)).expect(204);
    await http().put(`/api/v1/favorites/songs/${s}`).set(auth(tokenA)).expect(204);
    let favs = (await http().get('/api/v1/favorites/songs').set(auth(tokenA)).expect(200)).body.data as { song: { id: string } }[];
    expect(favs.map((f) => f.song.id)).toEqual([s]);
    await http().put(`/api/v1/favorites/songs/${s}`).set(auth(tokenB)).expect(404);
    await http().delete(`/api/v1/favorites/songs/${s}`).set(auth(tokenA)).expect(204);
    await http().delete(`/api/v1/favorites/songs/${s}`).set(auth(tokenA)).expect(204);
    favs = (await http().get('/api/v1/favorites/songs').set(auth(tokenA)).expect(200)).body.data;
    expect(favs).toHaveLength(0);
  });

  it('records history and recent songs', async () => {
    await http().post('/api/v1/history').set(auth(tokenA)).send({ songId: songs[0], playedMs: 500, completed: false }).expect(201);
    await http().post('/api/v1/history').set(auth(tokenA)).send({ songId: songs[1], playedMs: 2000, completed: true }).expect(201);
    await http().post('/api/v1/history').set(auth(tokenA)).send({ songId: songs[0], playedMs: 1000, completed: true }).expect(201);
    await http().post('/api/v1/history').set(auth(tokenA)).send({ playedMs: 1, completed: true }).expect(400);
    await http().post('/api/v1/history').set(auth(tokenB)).send({ songId: songs[0], playedMs: 1, completed: true }).expect(404);
    const hist = (await http().get('/api/v1/history').set(auth(tokenA)).expect(200)).body.data as unknown[];
    expect(hist).toHaveLength(3);
    const recent = (await http().get('/api/v1/history/recent-songs').set(auth(tokenA)).expect(200)).body.data as { id: string }[];
    expect(recent.map((r) => r.id)).toEqual([songs[0], songs[1]]);
    const song = await prisma.song.findUniqueOrThrow({ where: { id: songs[0] as string } });
    expect(song.playCount).toBe(2);
    expect(song.lastPlayedAt).not.toBeNull();
    expect((await http().get('/api/v1/history').set(auth(tokenB)).expect(200)).body.data).toHaveLength(0);
  });

  it('upserts progress and lists continue', async () => {
    await http().put('/api/v1/progress').set(auth(tokenA)).send({ songId: songs[2], positionMs: 100, durationMs: 3000 }).expect(204);
    await http().put('/api/v1/progress').set(auth(tokenA)).send({ songId: songs[2], positionMs: 1500, durationMs: 3000 }).expect(204);
    await http().put('/api/v1/progress').set(auth(tokenA)).send({ songId: songs[1], positionMs: 1990, durationMs: 2000 }).expect(204);
    const cont = (await http().get('/api/v1/progress/continue').set(auth(tokenA)).expect(200)).body.data as { positionMs: number; song: { id: string } }[];
    expect(cont).toHaveLength(1);
    expect(cont[0]?.song.id).toBe(songs[2]);
    expect(cont[0]?.positionMs).toBe(1500);
    expect(await prisma.playbackProgress.count({ where: { userId: userA } })).toBe(2);
    await http().put('/api/v1/progress').set(auth(tokenB)).send({ songId: songs[2], positionMs: 1, durationMs: 3000 }).expect(404);
  });
});
