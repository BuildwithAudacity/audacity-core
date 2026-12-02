import type { NextConfig } from 'next';

const config: NextConfig = {
  reactStrictMode: true,
  async rewrites() {
    return {
      beforeFiles: [
        { source: '/', destination: '/site/Homepage.dc.html' },
        { source: '/products', destination: '/site/Products.dc.html' },
      ],
    };
  },
};

export default config;
