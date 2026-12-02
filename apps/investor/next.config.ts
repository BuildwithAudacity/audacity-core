import type { NextConfig } from 'next';

const config: NextConfig = {
  basePath: '/investor',
  reactStrictMode: true,
  transpilePackages: ['@audacity/ui', '@audacity/shared'],
};

export default config;
