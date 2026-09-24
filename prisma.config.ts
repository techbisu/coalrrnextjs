import 'dotenv/config'
import { defineConfig, env } from 'prisma/config'

export default defineConfig({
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
