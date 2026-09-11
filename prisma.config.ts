import { defineConfig } from '@prisma/config'

export default defineConfig({
  // Schema path is auto-discovered; keep this file minimal.
  // NOTE (Prisma 6.19): the config file does not yet support a `seed` key —
  // the seed command lives in package.json under "prisma".seed, executed via
  // scripts/run-seed.cjs (jiti-based TS runner that also loads .env, because
  // Prisma skips .env auto-loading once this config file exists).
})
