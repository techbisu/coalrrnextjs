import type { NextConfig } from "next";
import path from "path";

import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./src/localization/request.ts');

const nextConfig: NextConfig = {
  output: "standalone",
  outputFileTracingRoot: path.resolve(__dirname),
  outputFileTracingExcludes: {
    '*': [
      './uploads/**',
      './tests/**',
      './docs/**',
      './scripts/**',
      './.git/**',
    ],
  },
  /* config options here */
  typescript: {
    ignoreBuildErrors: false,
  },
  reactStrictMode: true,
  async headers() {
    return [
      {
        // Ensure dynamic App Router pages never get cached/served across HTML vs RSC Flight variants
        source: '/((?!api|_next/static|_next/image|favicon\\.ico|images/|locales/|.*\\..*).*)',
        headers: [
          {
            key: 'Cache-Control',
            value: 'private, no-cache, no-store, max-age=0, must-revalidate',
          },
          {
            key: 'Vary',
            value: 'RSC, Next-Router-State-Tree, Next-Router-Prefetch, Next-Router-Segment-Prefetch, Next-Url',
          },
        ],
      },
    ];
  },
};

export default withNextIntl(nextConfig);

// trigger restart