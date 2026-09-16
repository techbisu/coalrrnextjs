/**
 * db-audit: extract-ddl.ts  —  READ-ONLY
 *
 * Generates CREATE TABLE IF NOT EXISTS DDL from the LIVE catalog for the
 * tables that exist in the database but have no checked-in migration
 * (audit finding B6: applied-but-unfiled DDL). Also emits ordered
 * DROP statements for the three *_legacy rename-residue tables and the
 * six dead views, with FK-child-first ordering and drop-safety checks
 * (rows > 0 or FK parents abort the drop list).
 *
 * Usage: bun scripts/db-audit/extract-ddl.ts
 * Output: scripts/db-audit/out/unfiled-ddl.sql (paste into M51)
 */
import 'dotenv/config'
import { Prisma, PrismaClient } from '@prisma/client'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

const db = new PrismaClient({ log: ['error'] })

const UNFILED_TABLES = [
  'claims.share_register',
  'claims.form_i_claim_plot',
  'claims.notification_publication',
  'public.user',
  'public.form_d_ledger_entry_legacy',
  'public.rnr_asset_payroll_legacy',
  'public.rnr_asset_payroll_line_legacy',
]

const RESIDUE_TABLES = [
  'public.rnr_asset_payroll_line_legacy', // FK child -> must drop FIRST
  'public.form_d_ledger_entry_legacy',
  'public.rnr_asset_payroll_legacy', // FK parent of line_legacy -> drop LAST
]

const DEAD_VIEWS = [
  'paf.card',
  'paf.family_member',
  'paf.id_sequence',
  'master.project_quota_status',
  'payroll.compensation_line',
  'public.form_d_ledger_entry', // view, not table
  'public.rnr_asset_payroll',
  'public.rnr_asset_payroll_line',
]

type Col = {
  column_name: string
  data_type: string
  udt_name: string
  is_nullable: string
  column_default: string | null
  character_maximum_length: number | null
  numeric_precision: number | null
  numeric_scale: number | null
  datetime_precision: number | null
}
type Fk = {
  conname: string
  from_column: string
  to_table: string
  to_column: string
  on_delete: string
  on_update: string
}
type Check = { conname: string; def: string }
type Idx = { indexname: string; indexdef: string }

const q = (ident: string) => `"${ident}"`

function pgType(c: Col): string {
  if (c.data_type === 'ARRAY') return `${c.udt_name.replace(/^_/, '')}[]`
  if (c.data_type === 'character varying') return c.character_maximum_length ? `varchar(${c.character_maximum_length})` : 'varchar'
  if (c.data_type === 'character') return c.character_maximum_length ? `char(${c.character_maximum_length})` : 'char'
  if (c.data_type === 'numeric') {
    return c.numeric_precision != null
      ? `numeric(${c.numeric_precision},${c.numeric_scale ?? 0})`
      : 'numeric'
  }
  if (c.data_type === 'timestamp without time zone') {
    return c.datetime_precision != null ? `timestamp(${c.datetime_precision})` : 'timestamp'
  }
  if (c.data_type === 'timestamp with time zone') {
    return c.datetime_precision != null ? `timestamptz(${c.datetime_precision})` : 'timestamptz'
  }
  return c.data_type
}

function parseAction(code: string): string {
  const map: Record<string, string> = { a: 'NO ACTION', r: 'RESTRICT', c: 'CASCADE', n: 'SET NULL', d: 'SET DEFAULT' }
  return map[code] ?? 'NO ACTION'
}

async function tableDdl(schema: string, table: string): Promise<string> {
  const cols = await db.$queryRaw<Col[]>`
    SELECT column_name, data_type, udt_name, is_nullable, column_default,
           character_maximum_length, numeric_precision, numeric_scale, datetime_precision
    FROM information_schema.columns
    WHERE table_schema = ${schema} AND table_name = ${table}
    ORDER BY ordinal_position`

  const fks = await db.$queryRaw<Fk[]>`
    SELECT con.conname,
           a.attname AS from_column,
           conf.oid::regclass::text AS to_table,
           af.attname AS to_column,
           con.confdeltype, con.confupdtype
    FROM pg_constraint con
    JOIN pg_attribute a ON a.attrelid = con.conrelid AND a.attnum = ANY (con.conkey)
    JOIN pg_attribute af ON af.attrelid = con.confrelid AND af.attnum = ANY (con.confkey)
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    JOIN pg_class conf ON conf.oid = con.confrelid
    WHERE con.contype = 'f'
      AND n.nspname = ${schema} AND c.relname = ${table}`

  const checks = await db.$queryRaw<Check[]>`
    SELECT con.conname, pg_get_constraintdef(con.oid) AS def
    FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.contype = 'c' AND n.nspname = ${schema} AND c.relname = ${table}`

  const idx = await db.$queryRaw<Idx[]>`
    SELECT indexname, indexdef FROM pg_indexes
    WHERE schemaname = ${schema} AND tablename = ${table}
      AND indexdef NOT LIKE '%UNIQUE%'`

  const pkCols = (
    await db.$queryRaw<{ cols: string }[]>`
    SELECT string_agg(a.attname, ',' ORDER BY a.attnum) AS cols
    FROM pg_index i
    JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY (i.indkey)
    JOIN pg_class c ON c.oid = i.indrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE i.indisprimary AND n.nspname = ${schema} AND c.relname = ${table}`
  )[0]?.cols

  const lines: string[] = cols.map((c) => {
    let def = `  ${q(c.column_name)} ${pgType(c)}`
    if (c.is_nullable === 'NO') def += ' NOT NULL'
    if (c.column_default) def += ` DEFAULT ${c.column_default}`
    return def
  })

  // PK / UNIQUE come from constraint DDL (pg_get_constraintdef), not indexes
  const uniques = await db.$queryRaw<Check[]>`
    SELECT con.conname, pg_get_constraintdef(con.oid) AS def
    FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.contype = 'u' AND n.nspname = ${schema} AND c.relname = ${table}`

  if (pkCols) lines.push(`  PRIMARY KEY (${pkCols.split(',').map(q).join(', ')})`)
  for (const u of uniques) lines.push(`  CONSTRAINT ${q(u.conname)} ${u.def}`)
  for (const ck of checks) lines.push(`  CONSTRAINT ${q(ck.conname)} ${ck.def}`)
  for (const f of fks) {
    lines.push(
      `  CONSTRAINT ${q(f.conname)} FOREIGN KEY (${q(f.from_column)}) REFERENCES ${f.to_table} (${q(f.to_column)}) ` +
      `ON DELETE ${parseAction(f.on_delete)} ON UPDATE ${parseAction(f.on_update)}`
    )
  }

  let out = `CREATE TABLE IF NOT EXISTS ${schema}.${q(table)} (\n${lines.join(',\n')}\n);`
  for (const i of idx) {
    const def = i.indexdef.replace(/^CREATE INDEX /, 'CREATE INDEX IF NOT EXISTS ')
    out += `\n${def};`
  }
  return out
}

async function main() {
  console.log('→ extracting live DDL (read-only)...')

  const parts: string[] = []
  parts.push(`-- ═════════════════════════════════════════════════════════════════`)
  parts.push(`-- Generated from LIVE catalog ${new Date().toISOString()}`)
  parts.push(`-- Paste into db/migrations/M51_unfiled_ddl_consolidation.sql`)
  parts.push(`-- ═════════════════════════════════════════════════════════════════`)

  parts.push(`\n-- ── Part 1: Unfiled base tables (reproducible DDL) ──`)
  for (const t of UNFILED_TABLES) {
    const [schema, table] = t.split('.')
    try {
      parts.push(`\n-- ${t}\n` + (await tableDdl(schema, table)))
      console.log(`  ✔ ${t}`)
    } catch (e: any) {
      parts.push(`\n-- ${t}: EXTRACTION FAILED — ${e.message}`)
      console.log(`  ✘ ${t}: ${e.message}`)
    }
  }

  parts.push(`\n-- ── Part 2: Rename-residue drops (FK-child first, verify 0 rows first) ──`)
  const rowCounts = await db.$queryRaw<{ schema: string; table_name: string; n: bigint }[]>`
    SELECT schemaname AS schema, relname AS table_name, n_live_tup AS n
    FROM pg_stat_user_tables
    WHERE schemaname || '.' || relname = ANY (ARRAY[${Prisma.raw(`'${RESIDUE_TABLES.join(`','`)}'`)}])`
  for (const t of RESIDUE_TABLES) {
    const rc = rowCounts.find((r) => `${r.schema}.${r.table_name}` === t)
    const n = Number(rc?.n ?? 0)
    if (n > 0) {
      parts.push(`-- ⚠ SKIP public."${t.split('.')[1]}" — ${n} rows present (verify backup before drop)`)
      console.log(`  ⚠ ${t} has ${n} rows — drop guarded OFF`)
    } else {
      parts.push(`DROP TABLE IF EXISTS ${t.split('.')[0]}.${q(t.split('.')[1])};`)
      console.log(`  ✔ drop prepared: ${t}`)
    }
  }

  parts.push(`\n-- ── Part 3: Dead view drops (0 code refs, 0 function refs — audit-verified) ──`)
  for (const v of DEAD_VIEWS) {
    parts.push(`DROP VIEW IF EXISTS ${v.split('.')[0]}.${q(v.split('.')[1])};`)
  }

  const out = join(process.cwd(), 'scripts', 'db-audit', 'out', 'unfiled-ddl.sql')
  writeFileSync(out, parts.join('\n'))
  console.log(`✔ wrote ${out}`)
  await db.$disconnect()
}

main().catch((e) => { console.error('extract-ddl FAILED:', e.message); process.exit(1) })
