import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/bootstrap';
import { loadEnv } from '../src/config/env';
import { PrismaService } from '../src/prisma/prisma.service';
import { AuthService } from '../src/modules/auth/auth.service';

/**
 * Integration tests against a real PostgreSQL (DATABASE_URL). Each run uses a
 * unique email domain and cleans up after itself.
 */
describe('Auth & users (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const domain = `e2e-${Date.now()}.test`;
  const email = `listener@${domain}`;
  const password = 'Sup3rSecretPass';

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app, loadEnv());
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { email: { endsWith: `@${domain}` } } });
    await app.close();
  });

  const http = () => request(app.getHttpServer());

  it('GET /api/v1/health/live is public', async () => {
    const res = await http().get('/api/v1/health/live').expect(200);
    expect(res.body).toEqual({ data: { status: 'ok' } });
  });

  it('rejects weak passwords with a validation envelope', async () => {
    const res = await http().post('/api/v1/auth/register').send({ email, password: 'short', displayName: 'X' }).expect(400);
    expect(res.body.error.code).toBe('BAD_REQUEST');
    expect(Array.isArray(res.body.error.details)).toBe(true);
  });

  let refreshToken = '';
  let accessToken = '';

  it('registers, then rejects a duplicate email', async () => {
    const res = await http().post('/api/v1/auth/register').send({ email: email.toUpperCase(), password, displayName: 'Listener' }).expect(201);
    expect(res.body.data.user.email).toBe(email);
    expect(res.body.data.user.displayName).toBe('Listener');
    expect(res.body.data.tokens.accessToken).toBeTruthy();
    expect(res.body.data.user).not.toHaveProperty('passwordHash');

    const dup = await http().post('/api/v1/auth/register').send({ email, password, displayName: 'Again' }).expect(409);
    expect(dup.body.error.code).toBe('EMAIL_TAKEN');
  });

  it('logs in and rejects wrong passwords without revealing which field was wrong', async () => {
    const bad = await http().post('/api/v1/auth/login').send({ email, password: 'Wrong-password1' }).expect(401);
    expect(bad.body.error.code).toBe('INVALID_CREDENTIALS');
    const unknown = await http().post('/api/v1/auth/login').send({ email: `nobody@${domain}`, password }).expect(401);
    expect(unknown.body.error.code).toBe('INVALID_CREDENTIALS');

    const res = await http().post('/api/v1/auth/login').send({ email, password }).expect(200);
    accessToken = res.body.data.tokens.accessToken;
    refreshToken = res.body.data.tokens.refreshToken;
  });

  it('protects /users/me and returns the profile with a token', async () => {
    await http().get('/api/v1/users/me').expect(401);
    const res = await http().get('/api/v1/users/me').set('Authorization', `Bearer ${accessToken}`).expect(200);
    expect(res.body.data).toMatchObject({ email, displayName: 'Listener', visibility: 'PRIVATE' });
    expect(res.body.data.storage.usedBytes).toBe('0');
  });

  it('updates profile and settings, rejecting unknown fields', async () => {
    const auth = { Authorization: `Bearer ${accessToken}` };
    const p = await http().patch('/api/v1/users/me').set(auth).send({ displayName: 'DJ Test', bio: 'hi' }).expect(200);
    expect(p.body.data.displayName).toBe('DJ Test');
    await http().patch('/api/v1/users/me').set(auth).send({ role: 'ADMIN' }).expect(400);
    const s = await http().patch('/api/v1/users/me/settings').set(auth).send({ crossfadeSeconds: 4 }).expect(200);
    expect(s.body.data.crossfadeSeconds).toBe(4);
  });

  it('rotates refresh tokens and revokes the family on reuse', async () => {
    const first = await http().post('/api/v1/auth/refresh').send({ refreshToken }).expect(200);
    const rotated: string = first.body.data.refreshToken;
    expect(rotated).not.toBe(refreshToken);

    // Replaying the old token is treated as theft...
    await http().post('/api/v1/auth/refresh').send({ refreshToken }).expect(401);
    // ...and kills the rotated token too.
    const reuse = await http().post('/api/v1/auth/refresh').send({ refreshToken: rotated }).expect(401);
    expect(reuse.body.error.code).toBe('INVALID_REFRESH_TOKEN');
  });

  it('resets the password with a one-time token and signs out all sessions', async () => {
    const login = await http().post('/api/v1/auth/login').send({ email, password }).expect(200);
    const sessionToken: string = login.body.data.tokens.refreshToken;

    await http().post('/api/v1/auth/forgot-password').send({ email: `nobody@${domain}` }).expect(202);
    // No mailer yet: read the token from the service, as the email would contain it.
    const service = app.get(AuthService);
    const token = await service.forgotPassword(email);
    expect(token).toBeTruthy();

    const newPassword = 'An0therStrongPass';
    await http().post('/api/v1/auth/reset-password').send({ token, password: newPassword }).expect(204);
    await http().post('/api/v1/auth/reset-password').send({ token, password: newPassword }).expect(401);
    await http().post('/api/v1/auth/refresh').send({ refreshToken: sessionToken }).expect(401);
    await http().post('/api/v1/auth/login').send({ email, password }).expect(401);
    await http().post('/api/v1/auth/login').send({ email, password: newPassword }).expect(200);
  });
});
