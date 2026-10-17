# Prisma 6 → 7 Upgrade

**Status:** ✅ Migrated and verified (prisma / @prisma/client / @prisma/adapter-pg @ 7.10.0)

## What changed

| Area | Prisma 6 (before) | Prisma 7 (after) |
| --- | --- | --- |
| Client generator | `prisma-client-js`, output to `node_modules/.prisma/client` | `prisma-client` generator, output committed at `src/lib/generated/prisma/` |
| Client imports | `from '@prisma/client'` / `.prisma/client` | `from '@/lib/generated/prisma'` (codemod applied across src/prisma/scripts) |
| Query engine | Rust query engine binary | No Rust engine — JS runtime + driver adapter (`@prisma/adapter-pg`) |
| Client construction | `new PrismaClient()` reads URL from schema | `new PrismaClient({ adapter: new PrismaPg({ connectionString, ...pool }) })` |
| Config file | `.env`-only datasource, no `prisma.config.ts` | `prisma.config.ts` (`defineConfig`) owns schema path, migrations, seed command, datasource URL |
| DMMF | `Prisma.dmmf` static object | Removed in v7 — runtime data model read from generated client (`src/lib/prisma-client.ts → readRuntimeDataModel`) for the audit extension |

## Files touched

- `prisma/schema.prisma` — generator block switched to `prisma-client` (output: `src/lib/generated/prisma`)
- `prisma.config.ts` — new defineConfig (schema, migrations path, seed via tsx, datasource url from env, guarded so `prisma generate` works without a DB)
- `package.json` — `prisma`, `@prisma/client`, `@prisma/adapter-pg` @ ^7.10.0; `tsx` added as dev dep for seed scripts
- `src/lib/prisma-client.ts` — **new**: raw client factory + runtime data-model reader (driver adapter, pool config)
- `src/core/config/database.config.ts` — **new**: env-driven pool/debug config (no hardcoded values)
- `src/core/config/env.ts` — added `DATABASE_POOL_MAX`, `DATABASE_CONNECT_TIMEOUT_MS`, `DATABASE_IDLE_TIMEOUT_MS`, `DEBUG_PRISMA`
- `src/lib/db.ts` — singleton wires adapter client + audit extension (runtime data model injection)
- `src/core/audit/extensions/*` — audit extension updated for v7 internals; `AuditFieldResolver.ts` **new**
- `prisma/seed/**`, `scripts/db-audit/*`, `scripts/e2e-baseline.ts` — imports moved to generated client path; `seed-proposal-flags.js` → `.ts`
- `tsconfig.json`, `eslint.config.mjs` — generated-client path allowances
- `.gitignore` — generated client directory tracked intentionally
- `.env.example` — new pool/debug vars documented

## Verification

- `npx prisma generate` ✅ (142 generated files)
- `npx tsc --noEmit` — **error count identical to pre-migration baseline (16)**; all 16 are pre-existing schema-drift errors (`nominee_pool`/`employment_application` vs `_legacy`), none introduced by v7
- Unit tests: test suite runs under v7; tests requiring a live DB report DB auth failure (environment credentials, not the upgrade) — same behavior as v6 without credentials

## No DB schema change

Only the generator/client changed — the data model, enums, and `@map` names are untouched, so **no SQL migration and no `prisma db pull` is required** for this upgrade.

## Notes

- `src/lib/generated/prisma` is committed (v7 recommends generated code in source control or generated at build time via `postinstall: prisma generate`, which is wired in `package.json`).
- `pg` pool defaults differ from the old Rust engine pool (no connect timeout / 10s idle), so pool values are pinned explicitly in `database.config.ts`.
