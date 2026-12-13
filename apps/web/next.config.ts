import type { NextConfig } from 'next';

const config: NextConfig = {
  output: 'standalone',
  transpilePackages: ['@resonate/shared'],
  reactStrictMode: true,
  // Trace files from the monorepo root so standalone output includes workspace deps.
  outputFileTracingRoot: new URL('../../', import.meta.url).pathname,
};

export default config;
