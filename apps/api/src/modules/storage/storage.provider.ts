/**
 * Provider-agnostic object storage contract. Business logic depends only on this
 * interface, so MinIO can be swapped for S3, R2 or any S3-compatible service.
 */
export interface StorageProvider {
  /** Short-lived URL a client can PUT an object to directly. */
  presignPut(key: string, contentType: string, expiresInSeconds: number): Promise<string>;
  /** Short-lived URL a client can GET (with Range support) an object from. */
  presignGet(key: string, expiresInSeconds: number, downloadName?: string): Promise<string>;
  head(key: string): Promise<{ sizeBytes: number; contentType?: string } | null>;
  delete(key: string): Promise<void>;
  /** Streams an object to a local file (used by the media worker). */
  downloadToFile(key: string, filePath: string): Promise<void>;
  /** Uploads a local file (worker outputs: artwork, transcodes, HLS segments). */
  uploadFile(key: string, filePath: string, contentType: string): Promise<{ sizeBytes: number }>;
  /** Readiness check used by /health/ready. */
  ping(): Promise<boolean>;
  readonly bucket: string;
}

export const STORAGE_PROVIDER = Symbol('STORAGE_PROVIDER');
