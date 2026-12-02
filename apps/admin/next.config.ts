import type { NextConfig } from 'next';

const config: NextConfig = {
  basePath: '/admin',
  reactStrictMode: true,
  transpilePackages: ['@audacity/ui', '@audacity/shared'],
};

export default config;
