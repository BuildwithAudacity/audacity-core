import type { NextConfig } from 'next';

const config: NextConfig = {
  reactStrictMode: true,
  transpilePackages: ['@audacity/ui', '@audacity/shared'],
};

export default config;
