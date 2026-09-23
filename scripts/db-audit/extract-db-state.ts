/**
 * db-audit: extract-db-state.ts  —  STRICTLY READ-ONLY
 *
 * Extracts the live PostgreSQL catalog state for the database-schema-code
 * cross-reference audit. Never writes application data; only SELECTs against
 * system catalogs. Credentials come from .env via dotenv at runtime
 * (this file never reads or prints .env contents).
 *
 * Usage: bun scripts/db-audit/extract-db-state.ts
 * Output: scripts/db-audit/out/db-state.json
 */
import 'dotenv/config'
import { Prisma } from '@/lib/generated/prisma/client'
import { createRawPrismaClient } from '@/lib/prisma-client'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

// Run from project root: bun scripts/db-audit/extract-db-state.ts
const OUT = join(process.cwd(), 'scripts', 'db-audit', 'out', 'db-state.json')

const db = createRawPrismaClient()

// literal IN-lists (Prisma.raw avoids parameterization, which breaks NOT IN)
const NOT_IN_SYS = Prisma.raw(`('pg_catalog','information_schema')`)
const NOT_IN_SYS_TOAST = Prisma.raw(`('pg_catalog','pg_toast','information_schema')`)

type Col = {
  table_schema: string; table_name: string; column_name: string
  data_type: string; is_nullable: string; column_default: string | null
  ordinal_position: number; udt_name: string
}
type Fk = {
  fk_name: string; from_table: string; from_column: string
  to_table: string; to_column: string
  on_delete: string; on_update: string
  from_schema: string; to_schema: string
}
type Obj = { name: string; schema: string; def: string }

async function main() {
  console.log('→ extracting live DB state (read-only)...')

  // 0. connection sanity + identity
  const identity = await db.$queryRaw<{ db: string; user: string; ver: string }[]>`
    SELECT current_database() AS db, current_user AS user, version() AS ver`
  console.log(`  connected: ${identity[0].db} as ${identity[0].user}`)

  console.log("  step: schemas")
  // 1. schemas
  const schemas = await db.$queryRaw<{ schema_name: string }[]>`
    SELECT schema_name FROM information_schema.schemata
    WHERE schema_name NOT IN ${NOT_IN_SYS}
      AND schema_name NOT LIKE 'pg_%'
    ORDER BY schema_name`
  const schemaList = schemas.map((s) => s.schema_name)

  console.log("  step: tables")
  // 2. tables (base tables only)
  const tables = await db.$queryRaw<{ table_schema: string; table_name: string }[]>`
    SELECT table_schema, table_name FROM information_schema.tables
    WHERE table_type = 'BASE TABLE'
      AND table_schema NOT IN ${NOT_IN_SYS}
    ORDER BY table_schema, table_name`

  console.log("  step: columns")
  // 3. columns
  const cols = await db.$queryRaw<Col[]>`
    SELECT table_schema, table_name, column_name, data_type, udt_name,
           is_nullable, column_default, ordinal_position
    FROM information_schema.columns
    WHERE table_schema NOT IN ${NOT_IN_SYS}
    ORDER BY table_schema, table_name, ordinal_position`

  console.log("  step: fks")
  // 4. foreign keys with actions
  // confdeltype/confupdtype: a=NO ACTION, r=RESTRICT, c=CASCADE, n=SET NULL, d=SET DEFAULT
  const codeToAction: Record<string, string> = { a: 'NO_ACTION', r: 'RESTRICT', c: 'CASCADE', n: 'SET_NULL', d: 'SET_DEFAULT' }
  const fks = await db.$queryRaw<{
    fk_name: string; from_schema: string; from_table: string; from_column: string
    to_schema: string; to_table: string; to_column: string
    confdeltype: string; confupdtype: string
  }[]>`
    SELECT con.conname AS fk_name,
           ns.nspname AS from_schema, con.conrelid::regclass::text AS from_table,
           a.attname AS from_column,
           nt.nspname AS to_schema, con.confrelid::regclass::text AS to_table,
           af.attname AS to_column,
           con.confdeltype::text AS confdeltype, con.confupdtype::text AS confupdtype
    FROM pg_constraint con
    JOIN pg_class cr ON cr.oid = con.conrelid
    JOIN pg_namespace ns ON ns.oid = cr.relnamespace
    JOIN pg_class ct ON ct.oid = con.confrelid
    JOIN pg_namespace nt ON nt.oid = ct.relnamespace
    JOIN pg_attribute a ON a.attrelid = con.conrelid AND a.attnum = ANY (con.conkey)
    JOIN pg_attribute af ON af.attrelid = con.confrelid AND af.attnum = ANY (con.confkey)
    WHERE con.contype = 'f'
    ORDER BY from_table, fk_name`
  const foreignKeys: Fk[] = fks.map((f) => ({
    fk_name: f.fk_name,
    from_schema: f.from_schema,
    from_table: f.from_table.replace(/^[^.]+\./, ''),
    from_column: f.from_column,
    to_schema: f.to_schema,
    to_table: f.to_table.replace(/^[^.]+\./, ''),
    to_column: f.to_column,
    on_delete: codeToAction[f.confdeltype] ?? f.confdeltype,
    on_update: codeToAction[f.confupdtype] ?? f.confupdtype,
  }))

  console.log("  step: checks")
  // 5. CHECK constraints
  const checks = await db.$queryRaw<{ name: string; schema: string; tbl: string; def: string }[]>`
    SELECT con.conname AS name, ns.nspname AS schema, con.conrelid::regclass::text AS tbl,
           pg_get_constraintdef(con.oid) AS def
    FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace ns ON ns.oid = c.relnamespace
    WHERE con.contype = 'c' AND ns.nspname NOT IN ${NOT_IN_SYS}
    ORDER BY tbl, name`
  const checkConstraints: Obj[] = checks.map((c) => ({ name: c.name, schema: c.schema, def: `${c.tbl} ${c.def}` }))

  console.log("  step: indexes")
  // 6. indexes (unique + all)
  const idx = await db.$queryRaw<{ schema: string; table_name: string; indexname: string; indexdef: string }[]>`
    SELECT schemaname AS schema, tablename AS table_name, indexname, indexdef
    FROM pg_indexes
    WHERE schemaname NOT IN ${NOT_IN_SYS_TOAST}
    ORDER BY schema, table_name, indexname`
  const uniqueIndexes = idx.filter((i) => /UNIQUE/i.test(i.indexdef))

  console.log("  step: triggers")
  // 7. triggers
  const trig = await db.$queryRaw<{ trigger_name: string; schema: string; event_object_table: string; event_manipulation: string; statement: string }[]>`
    SELECT trigger_name, trigger_schema AS schema, event_object_table,
           event_manipulation, action_statement AS statement
    FROM information_schema.triggers
    WHERE trigger_schema NOT IN ${NOT_IN_SYS}
    ORDER BY event_object_table, trigger_name`

  console.log("  step: views")
  // 8. views + definitions
  const vw = await db.$queryRaw<{ viewname: string; schema: string; definition: string }[]>`
    SELECT viewname, schemaname AS schema, definition FROM pg_views
    WHERE schemaname NOT IN ${NOT_IN_SYS}
    ORDER BY schema, viewname`
  const views: Obj[] = vw.map((v) => ({ name: v.viewname, schema: v.schema, def: v.definition.trim() }))

  console.log("  step: functions")
  // 9. functions/procedures (with source for drop-safety checks)
  const rts = await db.$queryRaw<{ schema: string; name: string; src: string | null }[]>`
    SELECT routine_schema AS schema, routine_name AS name, MAX(prosrc) AS src
    FROM information_schema.routines r
    JOIN pg_proc p ON p.proname = r.routine_name
    WHERE r.routine_schema NOT IN ${NOT_IN_SYS}
    GROUP BY routine_schema, routine_name
    ORDER BY schema, name`
  const functions: Obj[] = rts.map((r) => ({ name: r.name, schema: r.schema, def: r.src ?? '' }))

  console.log("  step: rowcounts")
  // 10. row counts (estimated)
  const rows = await db.$queryRaw<{ schema: string; table_name: string; n_live_tup: bigint; last_autovacuum: Date | null }[]>`
    SELECT schemaname AS schema, relname AS table_name, n_live_tup, last_autovacuum
    FROM pg_stat_user_tables
    ORDER BY n_live_tup DESC`
  const rowCounts = rows.map((r) => ({ schema: r.schema, table: r.table_name, n_live_tup: Number(r.n_live_tup) }))

  console.log("  step: migrations")
  // 11. applied prisma migrations (if table exists)
  const migTable = tables.find((t) => t.table_name === '_prisma_migrations')
  let appliedMigrations: { migration_name: string; finished_at: Date | null; applied_steps_count: number }[] = []
  if (migTable) {
    appliedMigrations = await db.$queryRaw<{ migration_name: string; finished_at: Date | null; applied_steps_count: number }[]>`
      SELECT migration_name, finished_at, applied_steps_count FROM _prisma_migrations ORDER BY started_at`
  }

  console.log("  step: fkparents")
  // 12. FK-parent census (how many FKs reference each table) — drop-safety evidence
  const fkParents = new Map<string, number>()
  for (const f of foreignKeys) {
    const k = `${f.to_schema}.${f.to_table}`
    fkParents.set(k, (fkParents.get(k) ?? 0) + 1)
  }

  const state = {
    extracted_at: new Date().toISOString(),
    connection: { database: identity[0].db, user: identity[0].user },
    schemas: schemaList,
    tables: tables.map((t) => `${t.table_schema}.${t.table_name}`),
    columns: cols,
    foreignKeys,
    checkConstraints,
    indexes: idx.map((i) => ({ schema: i.schema, table: i.table_name, indexname: i.indexname, indexdef: i.indexdef })),
    uniqueIndexes: uniqueIndexes.map((i) => ({ schema: i.schema, table: i.table_name, indexname: i.indexname })),
    triggers: trig,
    views,
    functions,
    rowCounts,
    appliedMigrations,
    fkParentCounts: Object.fromEntries(fkParents),
  }

  mkdirSync(dirname(OUT), { recursive: true })
  writeFileSync(OUT, JSON.stringify(state, (_k, v) => (typeof v === 'bigint' ? Number(v) : v), 2))
  console.log(`✔ wrote ${OUT}`)
  console.log(`  schemas=${schemaList.length} tables=${state.tables.length} fks=${foreignKeys.length} views=${views.length} functions=${functions.length} triggers=${trig.length}`)
  await db.$disconnect()
}

main().catch((e) => {
  console.error('extract-db-state FAILED:', e.message)
  process.exit(1)
})
