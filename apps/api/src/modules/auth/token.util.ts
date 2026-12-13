import { createHash, randomBytes } from 'node:crypto';

/** 256-bit opaque token, URL-safe. */
export const generateOpaqueToken = (): string => randomBytes(32).toString('base64url');
/** Tokens are only ever stored hashed. */
export const hashToken = (token: string): string => createHash('sha256').update(token).digest('hex');
