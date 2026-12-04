import type { NextConfig } from 'next';

const config: NextConfig = {
  reactStrictMode: true,
  transpilePackages: ['@audacity/ui', '@audacity/shared'],
  async rewrites() {
    return {
      beforeFiles: [
        { source: '/', destination: '/site/Homepage.dc.html' },
        { source: '/products', destination: '/site/Products.dc.html' },
        { source: '/truck-pools', destination: '/site/TruckPools.dc.html' },
      ],
    };
  },
};

export default config;
