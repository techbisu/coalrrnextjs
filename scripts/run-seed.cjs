// Seed runner: executes prisma/seed/index.ts through jiti (TS + path-alias aware).
// Wired as the prisma.config.ts `seed` command so `npx prisma db seed` works.
//
// jiti.import() returns as soon as the module evaluates; the orchestrator's
// main() is awaited explicitly here so the process does not exit mid-seed.
const path = require('path')
require('dotenv').config() // Prisma skips .env auto-load when a config file exists
const { createJiti } = require('jiti')

const jiti = createJiti(__filename, { interopDefault: true })

;(async () => {
  // Suppress the module's own auto-run so main() executes exactly once — here, awaited.
  process.env.SEED_SKIP_AUTO_RUN = '1'
  const mod = await jiti.import(path.join(__dirname, '..', 'prisma', 'seed', 'index.ts'))
  const main = mod && (mod.seedMain || mod.main || mod.default)
  if (typeof main !== 'function') {
    console.error('SEED_RUNNER_FAILED: seed module did not export seedMain/main')
    process.exit(1)
  }
  try {
    await main()
    console.log('SEED_RUNNER_OK')
    process.exit(0)
  } catch (err) {
    console.error('SEED_RUNNER_FAILED:', err)
    process.exit(1)
  }
})().catch((err) => {
  console.error('SEED_RUNNER_FAILED:', err)
  process.exit(1)
})
