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
  reactStrictMode: false,
};

export default withNextIntl(nextConfig);

// trigger restart