import 'dotenv/config'
import { defineConfig, env } from 'prisma/config'

export default defineConfig({
  // Schema path is auto-discovered; keep this file minimal.
  // NOTE (Prisma 6.19): the config file does not yet support a `seed` key —
  // the seed command lives in package.json under "prisma".seed, executed via
  // scripts/run-seed.cjs (jiti-based TS runner that also loads .env, because
  // Prisma skips .env auto-loading once this config file exists).
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed/index.ts',
  },
  // Only wire the datasource when DATABASE_URL is present. `env()` throws when
  // unset, and `prisma generate` (postinstall / CI builds without secrets) must
  // not require a database connection. Commands that do talk to the database
  // still fail fast with Prisma's own "datasource url is not set" error.
  ...(process.env.DATABASE_URL
    ? { datasource: { url: env('DATABASE_URL') } }
    : {}),
})
