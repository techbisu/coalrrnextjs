/**
 * audit: schema-drift.ts - STRICTLY READ-ONLY (DB <==> prisma/schema.prisma sync audit)
 *
 * Fresh-extracts the live PostgreSQL catalog (SELECT / information_schema /
 * pg_catalog only - never INSERT/UPDATE/DELETE/DDL, never runs migrations,
 * never regenerates the Prisma client), parses prisma/schema.prisma, and
 * produces a full-outer-join drift matrix keyed on (schema, mapped_table_name)
 * plus the K1-K10 tension-point checks. Extends the scripts/db-audit/ pattern;
 * credentials come from .env via dotenv at runtime (never read/printed here).
 *
 * Row counts are EXACT count(*) - n_live_tup is a known liar.
 *
 * Usage: bun scripts/audit/schema-drift.ts
 * Output: scripts/audit/out/schema-drift.json
 */
import 'dotenv/config'
import { createRawPrismaClient } from '@/lib/prisma-client'
import { readFileSync, writeFileSync, mkdirSync, readdirSync, statSync } from 'node:fs'
import { join, dirname, relative } from 'node:path'

const ROOT = process.cwd()
const OUT = join(ROOT, 'scripts', 'audit', 'out', 'schema-drift.json')
const SCHEMA_FILE = join(ROOT, 'prisma', 'schema.prisma')
export const db = createRawPrismaClient()

type Row = Record<string, unknown>
const q = (sql: string, args: unknown[] = []) => db.$queryRawUnsafe<Row[]>(sql, ...args)
const escRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const qi = (s: string) => `"${s.replace(/"/g, '""')}"`
const SCHEMA_EXCL = "('pg_catalog','information_schema')"

// ---------------------------------------------------------------- Prisma side

type PField = {
  name: string; type: string; optional: boolean
  column: string; has_map: boolean
  is_id: boolean; is_unique: boolean
  def: string | null; db_native: string | null; is_relation: boolean
}
type PRel = {
  owner_model: string; target_model: string
  fields: string[]; references: string[]
  on_delete: string | null; on_update: string | null; fk_map: string | null
}
type PAtt = { cols: string[]; map: string | null }
type PModel = {
  name: string; table: string; has_map: boolean; schema: string
  fields: PField[]; relations: PRel[]
  id_fields: string[]; uniques: PAtt[]; indexes: PAtt[]
}

const R_ATT_UNUSED = { rel: null as PRel | null, column: '', has_map: false, is_id: false, is_unique: false, def: null as string | null, db_native: null as string | null, is_relation: false }
function parseAttrs(attrs: string) {
  const colM = attrs.match(/@map\("([^"]+)"\)/)
  const defM = attrs.match(/@default\(([^)]*)\)/)
  const nativeM = attrs.match(/@db\.(\w+)/)
  const relBody = attrs.match(/@relation\s*\(([\s\S]*?)\)/)
  let rel: PRel | null = null
  if (relBody) {
    const body = relBody[1]
    const fm = body.match(/fields:\s*\[([^\]]*)\]/)
    const rm = body.match(/references:\s*\[([^\]]*)\]/)
    const dm = body.match(/onDelete:\s*(\w+)/)
    const um = body.match(/onUpdate:\s*(\w+)/)
    const mm = body.match(/map:\s*"([^"]+)"/)
    rel = {
      owner_model: '', target_model: '',
      fields: fm ? fm[1].split(',').map((s) => s.trim()).filter(Boolean) : [],
      references: rm ? rm[1].split(',').map((s) => s.trim()).filter(Boolean) : [],
      on_delete: dm ? dm[1] : null, on_update: um ? um[1] : null,
      fk_map: mm ? mm[1] : null,
    }
  }
  return {
    rel,
    column: colM ? colM[1] : '', has_map: !!colM,
    is_id: /(^|\s)@id(\s|\(|$)/.test(attrs),
    is_unique: /(^|\s)@unique(\s|\(|$)/.test(attrs),
    def: defM ? defM[1].trim() : null,
    db_native: nativeM ? nativeM[1] : null,
    is_relation: !!relBody,
  }
}

export type { PField, PRel, PAtt, PModel }
export function parsePrisma(): { models: PModel[]; enums: { name: string; schema: string | null }[]; datasource_schemas: string[]; models_without_map: string[] } {
  const raw = readFileSync(SCHEMA_FILE, 'utf8')
  const lines = raw.split(/\r?\n/)
  const schemasM = raw.match(/schemas\s*=\s*\[([^\]]+)\]/)
  const datasource_schemas = schemasM
    ? schemasM[1].split(',').map((s) => s.trim().replace(/["']/g, '')).filter(Boolean)
    : []
  const models: PModel[] = []
  const enums: { name: string; schema: string | null }[] = []
  const models_without_map: string[] = []
  let cur: PModel | null = null
  let curEnum: { name: string; schema: string | null } | null = null
  let pend: { kind: 'index' | 'unique' | 'id'; arg: string } | null = null
  const flush = (m: PModel) => {
    if (!pend) return
    const bm = pend.arg.match(/\[([^\]]*)\]/)
    const mm = pend.arg.match(/map:\s*"([^"]+)"/)
    const cols = bm ? bm[1].split(',').map((s) => s.trim().replace(/\(.*$/, '')).filter(Boolean) : []
    const att: PAtt = { cols, map: mm ? mm[1] : null }
    if (pend.kind === 'index') m.indexes.push(att)
    else if (pend.kind === 'unique') m.uniques.push(att)
    else m.id_fields.push(...cols)
    pend = null
  }
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (pend) { if (/^ {2}\S|^[a-z}]/.test(line)) { flush(cur!); } else { pend.arg += ' ' + line.trim(); if (line.includes(')')) flush(cur!); continue } }

    const modelM = line.match(/^model\s+(\w+)\s*\{/)
    if (modelM) { cur = { name: modelM[1], table: modelM[1], has_map: false, schema: 'public', fields: [], relations: [], id_fields: [], uniques: [], indexes: [] }; continue }
    const enumM = line.match(/^enum\s+(\w+)/)
    if (enumM) { curEnum = { name: enumM[1], schema: null }; continue }
    if (curEnum) {
      const sM = line.match(/@@schema\("([^"]+)"\)/)
      if (sM) curEnum.schema = sM[1]
      if (/^\}/.test(line)) { enums.push(curEnum); curEnum = null }
      continue
    }
    if (!cur) continue
    if (/^\}/.test(line)) { flush(cur); if (!cur.has_map) models_without_map.push(cur.name); models.push(cur); cur = null; continue }
    const mapM = line.match(/@@map\("([^"]+)"\)/)
    if (mapM) { cur.table = mapM[1]; cur.has_map = true; continue }
    const schM = line.match(/@@schema\("([^"]+)"\)/)
    if (schM) { cur.schema = schM[1]; continue }
    const idxM = line.match(/@@index\((.*)$/)
    if (idxM) { pend = { kind: 'index', arg: idxM[1] }; if (line.includes(')') && line.indexOf(']') >= 0 && line.indexOf(']') < line.indexOf(')')) flush(cur); continue }
    const unqM = line.match(/@@unique\((.*)$/)
    if (unqM) { pend = { kind: 'unique', arg: unqM[1] }; if (line.includes(')') && line.indexOf(']') >= 0 && line.indexOf(']') < line.indexOf(')')) flush(cur); continue }
    const idM = line.match(/@@id\((.*)$/)
    if (idM) { pend = { kind: 'id', arg: idM[1] }; if (line.includes(')') && line.indexOf(']') >= 0 && line.indexOf(']') < line.indexOf(')')) flush(cur); continue }
    const fieldM = line.match(/^ {2}(\w+)\s+([A-Za-z_]\w*(?:\[\])?)(\?)?\s*(.*)$/)
    if (fieldM && !line.includes('@@')) {
      let attrs = fieldM[4]
      let j = i + 1
      while (j < lines.length && /^ {5,}\S/.test(lines[j]) && !lines[j].trim().startsWith('@@')) { attrs += ' ' + lines[j].trim(); j++ }
      const parsed = parseAttrs(attrs)
      if (!parsed.has_map) parsed.column = fieldM[1]
      const f: PField = { name: fieldM[1], type: fieldM[2], optional: !!fieldM[3], column: parsed.column, has_map: parsed.has_map, is_id: parsed.is_id, is_unique: parsed.is_unique, def: parsed.def, db_native: parsed.db_native, is_relation: parsed.is_relation }
      cur.fields.push(f)
      if (parsed.rel) { parsed.rel.owner_model = cur.name; parsed.rel.target_model = fieldM[2].replace('[]', ''); cur.relations.push(parsed.rel) }
      if (parsed.is_id) cur.id_fields.push(f.name)
    }
  }
  return { models, enums, datasource_schemas, models_without_map }
}
// ---------------------------------------------------------------- DB side

export type DCol = { table_schema: string; table_name: string; column_name: string; data_type: string; udt_name: string; is_nullable: string; column_default: string | null; ordinal_position: number; is_generated: string; generation_expression: string | null; char_len: number | null; num_prec: number | null; num_scale: number | null }
export type DCon = { schema: string; table: string; name: string; kind: string; def: string }
export type DFk = { name: string; from_schema: string; from_table: string; from_column: string; to_schema: string; to_table: string; to_column: string; on_delete: string; on_update: string }
export type DIdx = { schema: string; table: string; name: string; def: string }

export async function extractDb() {
  console.log('-> extracting live DB catalog (read-only)')
  const t0 = Date.now()
  const id = await q(`SELECT current_database() AS db, version() AS ver`)
  const schemas = (await q(`SELECT schema_name AS s FROM information_schema.schemata WHERE schema_name NOT IN ${SCHEMA_EXCL} AND schema_name NOT LIKE 'pg\_%' ORDER BY 1`)).map((r) => String(r.s))
  const tables = await q(`SELECT table_schema AS s, table_name AS t FROM information_schema.tables WHERE table_type='BASE TABLE' AND table_schema NOT IN ${SCHEMA_EXCL} ORDER BY 1,2`)
  const cols = await q(`SELECT table_schema, table_name, column_name, data_type, udt_name, is_nullable, column_default, ordinal_position::int AS ordinal_position, is_generated, generation_expression, character_maximum_length::int AS char_len, numeric_precision::int AS num_prec, numeric_scale::int AS num_scale FROM information_schema.columns WHERE table_schema NOT IN ${SCHEMA_EXCL} ORDER BY table_schema, table_name, ordinal_position`) as unknown as DCol[]
  const fksRaw = await q(`SELECT con.conname AS name, ns.nspname AS from_schema, con.conrelid::regclass::text AS from_table, a.attname::text AS from_column, nt.nspname AS to_schema, con.confrelid::regclass::text AS to_table, af.attname::text AS to_column, con.confdeltype::text AS dd, con.confupdtype::text AS uu FROM pg_constraint con JOIN pg_class cr ON cr.oid=con.conrelid JOIN pg_namespace ns ON ns.oid=cr.relnamespace JOIN pg_class ct ON ct.oid=con.confrelid JOIN pg_namespace nt ON nt.oid=ct.relnamespace JOIN pg_attribute a ON a.attrelid=con.conrelid AND a.attnum=ANY(con.conkey) JOIN pg_attribute af ON af.attrelid=con.confrelid AND af.attnum=ANY(con.confkey) WHERE con.contype='f' ORDER BY 1`)
  const act: Record<string, string> = { a: 'NO_ACTION', r: 'RESTRICT', c: 'CASCADE', n: 'SET_NULL', d: 'SET_DEFAULT' }
  const fks: DFk[] = fksRaw.map((f) => ({ name: String(f.name), from_schema: String(f.from_schema), from_table: String(f.from_table).replace(/^[^.]+\./, '').replace(/^"|"$/g, ''), from_column: String(f.from_column), to_schema: String(f.to_schema), to_table: String(f.to_table).replace(/^[^.]+\./, '').replace(/^"|"$/g, ''), to_column: String(f.to_column), on_delete: act[String(f.dd)] ?? String(f.dd), on_update: act[String(f.uu)] ?? String(f.uu) }))
  const consRaw = await q(`SELECT ns.nspname::text AS schema, con.conrelid::regclass::text AS tbl, con.conname::text AS name, con.contype::text AS kind, pg_get_constraintdef(con.oid)::text AS def FROM pg_constraint con JOIN pg_class c ON c.oid=con.conrelid JOIN pg_namespace ns ON ns.oid=c.relnamespace WHERE ns.nspname NOT IN ${SCHEMA_EXCL} AND con.contype IN ('p','u','c') ORDER BY 1,2,3`)
  const cons: DCon[] = consRaw.map((r) => ({ schema: String(r.schema), table: String(r.tbl).replace(/^[^.]+\./, '').replace(/^"|"$/g, ''), name: String(r.name), kind: String(r.kind), def: String(r.def) }))
  const idx = (await q(`SELECT schemaname::text AS schema, tablename::text AS tbl, indexname::text AS name, indexdef::text AS def FROM pg_indexes WHERE schemaname NOT IN ${SCHEMA_EXCL} AND schemaname NOT LIKE 'pg\_%' ORDER BY 1,2,3`)).map((r) => ({ schema: String(r.schema), table: String(r.tbl), name: String(r.name), def: String(r.def) })) as DIdx[]
  const trig = await q(`SELECT trigger_schema::text AS schema, event_object_table::text AS tbl, trigger_name::text AS name, event_manipulation::text AS ev, action_statement::text AS stmt FROM information_schema.triggers WHERE trigger_schema NOT IN ${SCHEMA_EXCL} ORDER BY 1,2,3,4`)
  const vw = await q(`SELECT schemaname::text AS schema, viewname::text AS name, definition::text AS def FROM pg_views WHERE schemaname NOT IN ${SCHEMA_EXCL} ORDER BY 1,2`)
  const fns = await q(`SELECT r.routine_schema::text AS schema, r.routine_name::text AS name, MAX(p.prosrc)::text AS src FROM information_schema.routines r JOIN pg_proc p ON p.proname=r.routine_name AND p.pronamespace=(SELECT oid FROM pg_namespace WHERE nspname=r.routine_schema) WHERE r.routine_schema NOT IN ${SCHEMA_EXCL} GROUP BY 1,2 ORDER BY 1,2`)
  const seqs = await q(`SELECT schemaname::text AS schema, sequencename::text AS name FROM pg_sequences WHERE schemaname NOT IN ${SCHEMA_EXCL} ORDER BY 1,2`)
  const grants = await q(`SELECT grantee::text AS g, table_schema::text AS s, table_name::text AS t, privilege_type::text AS p FROM information_schema.role_table_grants WHERE table_schema NOT IN ${SCHEMA_EXCL} AND privilege_type IN ('SELECT','INSERT','UPDATE','DELETE')`)
  const exts = (await q(`SELECT extname::text AS e FROM pg_extension ORDER BY 1`)).map((r) => String(r.e))
  const enumTypes = await q(`SELECT n.nspname::text AS schema, t.typname::text AS name, string_agg(e.enumlabel, ',' ORDER BY e.enumsortorder)::text AS vals FROM pg_type t JOIN pg_namespace n ON n.oid=t.typnamespace LEFT JOIN pg_enum e ON e.enumtypid=t.oid WHERE t.typtype='e' AND n.nspname NOT IN ${SCHEMA_EXCL} GROUP BY 1,2 ORDER BY 1,2`)
  let migTable: Row[] = []
  try { migTable = await q(`SELECT migration_name::text AS name, finished_at FROM _prisma_migrations ORDER BY started_at`) } catch { migTable = [] }
  const dupeNames = await q(`SELECT table_name::text AS t, string_agg(DISTINCT table_schema, ',' ORDER BY table_schema)::text AS ss, count(DISTINCT table_schema)::int AS n FROM information_schema.tables WHERE table_type='BASE TABLE' AND table_schema NOT IN ${SCHEMA_EXCL} GROUP BY 1 HAVING count(DISTINCT table_schema) > 1 ORDER BY 1`)
  console.log(`   catalog done in ${((Date.now() - t0) / 1000).toFixed(1)}s`)
  // exact row counts (never n_live_tup)
  const rowCounts = new Map<string, number | null>()
  let nonEmpty = 0
  for (const t of tables) {
    const s = String(t.s), tn = String(t.t), key = `${s}.${tn}`
    try {
      const r = await db.$queryRawUnsafe<{ n: bigint }[]>(`SELECT count(*)::bigint AS n FROM ${qi(s)}.${qi(tn)}`)
      const n = Number(r[0].n)
      if (n > 0) nonEmpty++
      rowCounts.set(key, n)
    } catch { rowCounts.set(key, null) }
  }
  console.log(`   exact counts done: tables=${tables.length} nonEmpty=${nonEmpty}`)
  return {
    db_name: String(id[0].db), db_ver: String(id[0].ver).split(' ').slice(0, 2).join(' '),
    schemas, tables: tables.map((t) => `${String(t.s)}.${String(t.t)}`), cols, fks, cons, idx, trig, vw, fns, seqs, grants, exts, enumTypes, migTable, dupeNames, rowCounts,
  }
}
// ---------------------------------------------------------------- join + drift

function pgFam(c: DCol): string {
  const dt = c.data_type
  if (dt === 'ARRAY') {
    const u = c.udt_name.replace(/^_/, '')
    return u === 'int8' ? 'bigint[]' : u === 'int4' ? 'int[]' : u === 'text' ? 'string[]' : u === 'uuid' ? 'uuid[]' : 'array'
  }
  if (/bigint/.test(dt)) return 'bigint'
  if (/smallint|integer/.test(dt)) return 'int'
  if (dt === 'timestamp with time zone') return 'timestamptz'
  if (dt === 'timestamp without time zone') return 'timestamp'
  if (dt === 'date') return 'date'
  if (dt === 'boolean') return 'bool'
  if (dt === 'numeric' || dt === 'decimal') return 'decimal'
  if (dt === 'real' || dt === 'double precision') return 'float'
  if (dt === 'text' || dt === 'character varying') return 'string'
  if (dt === 'character') return 'char'
  if (dt === 'uuid') return 'uuid'
  if (dt === 'json' || dt === 'jsonb') return 'json'
  if (dt === 'bytea') return 'bytes'
  return dt
}
function prismaFam(t: string): string {
  const base = t.replace('[]', '')
  const arr = t.endsWith('[]') ? '[]' : ''
  const m: Record<string, string> = { BigInt: 'bigint', Int: 'int', Boolean: 'bool', DateTime: 'datetime', Float: 'float', Decimal: 'decimal', String: 'string', Json: 'json', Bytes: 'bytes' }
  return (m[base] ?? `model:${base}`) + arr
}
function typeOk(pf: PField, dc: DCol): { ok: boolean; epoch?: boolean } {
  const p = prismaFam(pf.type), g = pgFam(dc)
  if (p === g) return { ok: true }
  if (p === 'string' && (g === 'char' || g === 'uuid' || g === 'string')) return { ok: true }
  if (p === 'string[]' && g === 'string[]') return { ok: true }
  if (p === 'datetime' && (g === 'timestamptz' || g === 'timestamp' || g === 'date')) return { ok: true }
  // epoch convention: model BigInt vs DB timestamp-family (or reverse)
  if ((p === 'bigint' && (g === 'timestamptz' || g === 'timestamp' || g === 'date')) || (p === 'datetime' && g === 'bigint'))
    return { ok: false, epoch: true }
  return { ok: false }
}

type Finding = { key: string; kind: string; detail: string; epoch?: boolean; rows?: number | null; code_refs?: { src: number; files: string[]; raw_sql: number }; severity?: string }

const SCALARS = new Set(['String', 'Int', 'BigInt', 'Float', 'Decimal', 'Boolean', 'DateTime', 'Json', 'Bytes'])

function buildMatrix(P: { models: PModel[]; enums: { name: string; schema: string | null }[] }, D: Awaited<ReturnType<typeof extractDb>>) {
  const modelByKey = new Map<string, PModel>()
  for (const m of P.models) modelByKey.set(`${m.schema}.${m.table}`, m)
  const dbTableSet = new Set(D.tables)
  const viewSet = new Set(D.vw.map((v) => `${String(v.schema)}.${String(v.name)}`))
  const colsByTable = new Map<string, DCol[]>()
  for (const c of D.cols) {
    const k = `${c.table_schema}.${c.table_name}`
    if (!colsByTable.has(k)) colsByTable.set(k, [])
    colsByTable.get(k)!.push(c)
  }
  const pkByTable = new Map<string, string[]>()
  const checkByTable = new Map<string, DCon[]>()
  const uniqByTable = new Map<string, DCon[]>()
  for (const c of D.cons) {
    const k = `${c.schema}.${c.table}`
    if (c.kind === 'p') { const m = c.def.match(/\(([^)]+)\)/); pkByTable.set(k, m ? m[1].split(',').map((s) => s.trim().replace(/"/g, '')) : []) }
    else if (c.kind === 'c') { if (!checkByTable.has(k)) checkByTable.set(k, []); checkByTable.get(k)!.push(c) }
    else if (c.kind === 'u') { if (!uniqByTable.has(k)) uniqByTable.set(k, []); uniqByTable.get(k)!.push(c) }
  }
  const dbFkSet = new Set(D.fks.map((f) => `${f.from_schema}.${f.from_table}.${f.from_column} -> ${f.to_schema}.${f.to_table}.${f.to_column}`))
  const fkByPair = new Map<string, DFk>()
  for (const f of D.fks) fkByPair.set(`${f.from_schema}.${f.from_table}.${f.from_column} -> ${f.to_schema}.${f.to_table}.${f.to_column}`, f)
  const colOf = new Map<string, Map<string, string>>()
  for (const m of P.models) {
    const fm = new Map<string, string>()
    for (const f of m.fields) if (!f.is_relation) fm.set(f.name, f.column)
    colOf.set(m.name, fm)
  }
  const fieldOf = new Map<string, Map<string, PField>>()
  for (const m of P.models) {
    const fm = new Map<string, PField>()
    for (const f of m.fields) fm.set(f.column, f)
    fieldOf.set(`${m.schema}.${m.table}`, fm)
  }

  const uniqueIndexesByTable = new Map<string, DIdx[]>()
  for (const i of D.idx) {
    if (!/CREATE UNIQUE INDEX/i.test(i.def)) continue
    const k = `${i.schema}.${i.table}`
    if (!uniqueIndexesByTable.has(k)) uniqueIndexesByTable.set(k, [])
    uniqueIndexesByTable.get(k)!.push(i)
  }

  const match: string[] = []
  const drift: Finding[] = []
  const expected: Finding[] = []
  const db_only: Finding[] = []
  const prisma_only: Finding[] = []
  const model_on_view: Finding[] = []
  const epoch_mismatches: Finding[] = []
  const gen_writable: Finding[] = []
  const fk_missing_db: Finding[] = []
  const fk_missing_prisma: Finding[] = []
  const fk_name_drift: Finding[] = []

  const enumNames = new Set(P.enums.map((e) => e.name))
  const isColumnField = (m: PModel, f: PField) =>
    SCALARS.has(f.type.replace('[]', '')) || enumNames.has(f.type.replace('[]', '')) || !!f.def?.includes('@db.') || !!f.column

  for (const m of P.models) {
    const key = `${m.schema}.${m.table}`
    if (viewSet.has(key)) { model_on_view.push({ key, kind: 'MODEL_ON_VIEW', detail: `model ${m.name} maps to VIEW ${key}` }); continue }
    if (!dbTableSet.has(key)) { prisma_only.push({ key, kind: 'PRISMA_ONLY', detail: `model ${m.name} -> missing table ${key}`, rows: null }); continue }
    // matched - column diff
    const dbCols = colsByTable.get(key) ?? []
    const dbByName = new Map(dbCols.map((c) => [c.column_name, c]))
    const rows = D.rowCounts.get(key) ?? null
    let clean = true
    const colFields = m.fields.filter((f) => !f.is_relation && (SCALARS.has(f.type.replace('[]', '')) || enumNames.has(f.type.replace('[]', ''))))
    for (const f of colFields) {
      const dc = dbByName.get(f.column)
      if (!dc) { drift.push({ key, kind: 'COLUMN_MISSING_IN_DB', detail: `model field ${f.name} -> column ${f.column} absent in DB`, rows }); clean = false; continue }
      const t = typeOk(f, dc)
      if (!t.ok) {
        const enumRepresentation = enumNames.has(f.type.replace('[]', '')) && dc.data_type === 'USER-DEFINED'
        const int8RelationRepresentation = f.type === 'Int' && dc.udt_name === 'int8' && (key === 'public.process' || key === 'public.workflow_action')
        const fd: Finding = { key, kind: 'TYPE_MISMATCH', detail: `col ${dc.column_name}: prisma ${f.type}${f.db_native ? `(@db.${f.db_native})` : ''} vs db ${dc.data_type}${dc.data_type === 'ARRAY' ? `(${dc.udt_name})` : ''}`, epoch: t.epoch, rows }
        if (enumRepresentation || int8RelationRepresentation) expected.push({ ...fd, kind: enumRepresentation ? 'ENUM_REPRESENTATION' : 'INT8_RELATION_REPRESENTATION' })
        else { drift.push(fd); clean = false }
        if (t.epoch) epoch_mismatches.push(fd)
      }
      const wantNull = f.optional
      const isNull = dc.is_nullable === 'YES'
      if (wantNull !== isNull) {
        const nullableListRepresentation = f.type.endsWith('[]') && isNull && !wantNull
        const finding = { key, kind: 'NULLABILITY_MISMATCH', detail: `col ${dc.column_name}: model ${wantNull ? 'optional' : 'required'} vs db ${isNull ? 'NULLABLE' : 'NOT NULL'}`, rows }
        if (nullableListRepresentation) expected.push({ ...finding, kind: 'NULLABILITY_REPRESENTATION' })
        else { drift.push(finding); clean = false }
      }
      const hasModelDef = f.def != null
      const hasDbDef = dc.column_default != null
      if (hasModelDef !== hasDbDef) {
        const clientGeneratedDefault = !hasDbDef && /(cuid|uuid|autoincrement|dbgenerated)\(/.test(f.def ?? '')
        const nullableListRepresentation = f.type.endsWith('[]') && dc.is_nullable === 'YES' && hasModelDef
        const finding = { key, kind: 'DEFAULT_MISMATCH', detail: `col ${dc.column_name}: model default ${hasModelDef ? JSON.stringify(f.def) : 'none'} vs db default ${hasDbDef ? JSON.stringify(dc.column_default) : 'none'}`, rows }
        if (clientGeneratedDefault || nullableListRepresentation) expected.push({ ...finding, kind: clientGeneratedDefault ? 'CLIENT_GENERATED_DEFAULT' : 'DEFAULT_REPRESENTATION' })
        else { drift.push(finding); clean = false }
      }
      if (dc.is_generated === 'ALWAYS') {
        const safe = (f.def ?? '').includes('dbgenerated') || f.optional === true && false
        const writable = !(f.def ?? '').includes('dbgenerated')
        const gd: Finding = { key, kind: 'GENERATED_COLUMN', detail: `col ${dc.column_name} GENERATED ALWAYS AS (${(dc.generation_expression ?? '').slice(0, 120)}); model field ${writable ? 'WRITABLE (no @default(dbgenerated)) - INSERT-risk' : 'guarded via dbgenerated default'}`, rows }
        if (writable) { gen_writable.push(gd); clean = false } else expected.push({ ...gd, kind: 'GENERATED_COLUMN_GUARDED' })
      }
    }
    const modelCols = new Set(colFields.map((f) => f.column))
    for (const dc of dbCols) {
      if (!modelCols.has(dc.column_name)) { drift.push({ key, kind: 'COLUMN_MISSING_IN_MODEL', detail: `db column ${dc.column_name} ${dc.data_type} ${dc.is_nullable === 'YES' ? 'NULLABLE' : 'NOT NULL'} absent from model ${m.name}`, rows }); clean = false }
    }
    // PK
    const dbPk = (pkByTable.get(key) ?? []).slice().sort()
    const modelPk = m.id_fields.map((fn) => colOf.get(m.name)!.get(fn) ?? fn).slice().sort()
    if (JSON.stringify(dbPk) !== JSON.stringify(modelPk)) { drift.push({ key, kind: 'PK_MISMATCH', detail: `model PK [${modelPk.join(',')}] vs db PK [${dbPk.join(',')}]`, rows }); clean = false }
    // UNIQUE (by column sets; name where mapped)
    const dbUniqueIndexSets = (uniqueIndexesByTable.get(key) ?? [])
      .filter((i) => /CREATE UNIQUE INDEX/i.test(i.def))
      .map((i) => {
        const mm = i.def.match(/\(([^)]+)\)/)
        return mm ? mm[1].split(',').map((s) => s.trim().replace(/"/g, '')).filter((s) => /^[A-Za-z_][A-Za-z0-9_]*$/.test(s)).sort().join('|') : ''
      })
      .filter(Boolean)
    const dbUniqSets = new Set([
      ...(uniqByTable.get(key) ?? []).map((u) => { const mm = u.def.match(/\(([^)]+)\)/); return mm ? mm[1].split(',').map((s) => s.trim().replace(/"/g, '')).sort().join('|') : u.name }),
      ...dbUniqueIndexSets,
    ])
    const pUniqs: { cols: string[]; map: string | null }[] = m.uniques.map((u) => ({ cols: u.cols.map((c) => colOf.get(m.name)!.get(c) ?? c).sort(), map: u.map }))
    for (const f of colFields) if (f.is_unique) pUniqs.push({ cols: [f.column], map: null })
    for (const u of pUniqs) {
      const set = u.cols.slice().sort().join('|')
      if (!dbUniqSets.has(set)) { drift.push({ key, kind: 'UNIQUE_MISMATCH', detail: `prisma unique [${u.cols.join(',')}]${u.map ? ` (map ${u.map})` : ''} not found as DB UNIQUE constraint`, rows }); clean = false }
    }
    // CHECKs (prisma cannot model) - informational ledger entries
    for (const c of checkByTable.get(key) ?? []) expected.push({ key, kind: 'CHECK_UNMODELLED', detail: `db CHECK ${c.name} ${c.def} (prisma cannot model CHECKs - documented PostgreSQL enforcement)`, rows })
    if (clean) match.push(key)
  }

  // relations vs db fks
  const prismaFkPairs = new Map<string, { rel: PRel; owner: PModel }>()
  for (const m of P.models) {
    for (const rel of m.relations) {
      if (!rel.fields.length) continue
      const target = P.models.find((x) => x.name === rel.target_model)
      if (!target) continue
      rel.fields.forEach((fld, i) => {
        const fromCol = colOf.get(m.name)!.get(fld) ?? fld
        const toFld = rel.references[i] ?? rel.references[0]
        const toCol = colOf.get(target.name)!.get(toFld) ?? toFld
        const k = `${m.schema}.${m.table}.${fromCol} -> ${target.schema}.${target.table}.${toCol}`
        prismaFkPairs.set(k, { rel, owner: m })
        if (!dbFkSet.has(k)) { fk_missing_db.push({ key: k, kind: 'PRISMA_RELATION_WITHOUT_DB_FK', detail: `relation ${m.name}.${fld} (map ${rel.fk_map ?? 'none'}, onDelete ${rel.on_delete ?? 'default'}) has NO db FK` }); drift.push({ key: `${m.schema}.${m.table}`, kind: 'PRISMA_RELATION_WITHOUT_DB_FK', detail: `relation ${m.name} -> ${target.name} on ${fromCol}: no DB FK` }) }
        else {
          const dbf = fkByPair.get(k)!
          if (rel.fk_map && rel.fk_map !== dbf.name) { fk_name_drift.push({ key: k, kind: 'FK_NAME_MISMATCH', detail: `prisma map ${rel.fk_map} vs db constraint ${dbf.name}` }); drift.push({ key: `${m.schema}.${m.table}`, kind: 'FK_NAME_MISMATCH', detail: `${fromCol}: prisma map ${rel.fk_map} vs db ${dbf.name}` }) }
        }
      })
    }
  }
  for (const f of D.fks) {
    const k = `${f.from_schema}.${f.from_table}.${f.from_column} -> ${f.to_schema}.${f.to_table}.${f.to_column}`
    if (!prismaFkPairs.has(k)) { fk_missing_prisma.push({ key: k, kind: 'DB_FK_WITHOUT_PRISMA_RELATION', detail: `db FK ${f.name} onDelete ${f.on_delete} has NO prisma @relation` }); drift.push({ key: `${f.from_schema}.${f.from_table}`, kind: 'DB_FK_WITHOUT_PRISMA_RELATION', detail: `db FK ${f.name} (${f.from_column} -> ${f.to_table}.${f.to_column}) not modelled` }) }
  }

  // indexes
  const idxByTable = new Map<string, DIdx[]>()
  for (const i of D.idx) { const k = `${i.schema}.${i.table}`; if (!idxByTable.has(k)) idxByTable.set(k, []); idxByTable.get(k)!.push(i) }
  const simpleCols = (def: string): string[] | null => {
    const mm = def.match(/\(([^)]+)\)/)
    if (!mm) return null
    const parts = mm[1].split(',').map((s) => s.trim().replace(/^"|"$/g, ''))
    if (parts.some((p) => /[\s():]/.test(p))) return null
    return parts
  }
  for (const m of P.models) {
    const key = `${m.schema}.${m.table}`
    const dbIdx = idxByTable.get(key) ?? []
    const plainIdx = dbIdx.filter((i) => !/UNIQUE/i.test(i.def))
    for (const pi of m.indexes) {
      const mappedCols = pi.cols.map((c) => colOf.get(m.name)!.get(c) ?? c)
      let hit = false
      if (pi.map) hit = plainIdx.some((i) => i.name === pi.map) || dbIdx.some((i) => i.name === pi.map)
      if (!hit) {
        const set = mappedCols.slice().sort().join('|')
        hit = plainIdx.some((i) => { const sc = simpleCols(i.def); return sc && sc.slice().sort().join('|') === set })
      }
      if (!hit) drift.push({ key, kind: 'INDEX_MISMATCH', detail: `prisma @@index [${mappedCols.join(',')}]${pi.map ? ` (map ${pi.map})` : ''} not found in DB indexes` })
    }
  }

  // db-only tables (+ legacy/view/machinery classification)
  const LEGACY_TWINS: Record<string, string> = { form_i_claim: 'claims.form_i_claim', grievance: 'claims.grievance' }
  for (const t of D.tables) {
    if (modelByKey.has(t)) continue
    const name = t.split('.')[1]
    let cls = 'orphan'
    if (t === 'public._prisma_migrations') cls = 'migration-registry'
    else if (/_legacy$/.test(name)) cls = 'legacy-residue'
    else if (LEGACY_TWINS[name] && t.startsWith('public.')) cls = 'legacy-twin'
    db_only.push({ key: t, kind: 'DB_ONLY', detail: `table ${t} has no prisma model [${cls}]`, rows: D.rowCounts.get(t) ?? null })
  }
  for (const v of D.vw) {
    const key = `${String(v.schema)}.${String(v.name)}`
    if (modelByKey.has(key)) continue
    db_only.push({ key, kind: 'VIEW_UNMODELLED', detail: `view ${key} has no prisma model`, rows: null })
  }
  return { match, drift, expected, db_only, prisma_only, model_on_view, epoch_mismatches, gen_writable, fk_missing_db, fk_missing_prisma, fk_name_drift, colsByTable, pkByTable, checkByTable, viewSet, dbTableSet }
}
// ---------------------------------------------------------------- code scan

const SKIP_DIRS = new Set(['node_modules', '.next', '.git', '.kilo', '.freebuff', '.v3code', '.context-bridge', 'dist', 'build', 'out', 'uploads', '.vscode', '.agents', 'coverage', 'design-system', 'public', 'scratch', 'examples', 'generated'])
type FRec = { path: string; content: string; lines: string[] }
function walk(dir: string, acc: FRec[] = []): FRec[] {
  let entries: string[]
  try { entries = readdirSync(dir) } catch { return acc }
  for (const e of entries) {
    if (SKIP_DIRS.has(e)) continue
    const p = join(dir, e)
    let st: ReturnType<typeof statSync>
    try { st = statSync(p) } catch { continue }
    if (st.isDirectory()) { walk(p, acc); continue }
    if (!/\.(ts|tsx|sql)$/.test(e)) continue
    const rel = relative(ROOT, p).replace(/\\/g, '/')
    if (rel.startsWith('db/dump')) continue
    if (rel.includes('src/lib/generated')) continue
    try { const content = readFileSync(p, 'utf8'); acc.push({ path: rel, content, lines: content.split(/\r?\n/) }) } catch { /* skip */ }
  }
  return acc
}

type ObjRefs = { src_files: number; src_hits: number; samples: string[]; raw_sql_sites: { file: string; line: number; kind: string }[] }
function scanObject(files: FRec[], name: string, schema?: string): ObjRefs {
  const bare = new RegExp(`\\b${escRe(name)}\\b`, 'g')
  const qual = schema ? new RegExp(`${escRe(schema)}\\s*\\.\\s*"?${escRe(name)}"?`, 'g') : null
  const srcFiles = files.filter((f) => f.path.startsWith('src/'))
  let src_hits = 0
  const fileSet = new Set<string>()
  const samples: string[] = []
  const raw_sql_sites: ObjRefs['raw_sql_sites'] = []
  for (const f of srcFiles) {
    const hits = f.content.match(bare)
    if (hits) { src_hits += hits.length; fileSet.add(f.path); if (samples.length < 3) { const ix = f.content.search(bare); samples.push(`${f.path}:${f.content.slice(0, ix).split('\n').length}`) } }
    f.lines.forEach((ln, i) => {
      if (!bare.test(ln)) return
      bare.lastIndex = 0
      const kind = ln.includes('$queryRawUnsafe') || ln.includes('$executeRawUnsafe') ? 'unsafe' : ln.includes('$queryRaw') ? 'queryRaw' : ln.includes('$executeRaw') ? 'executeRaw' : null
      if (kind) raw_sql_sites.push({ file: f.path, line: i + 1, kind })
    })
  }
  let qual_hits = 0
  if (qual) { for (const f of files) { const h = f.content.match(qual); if (h) qual_hits += h.length } }
  return { src_files: fileSet.size, src_hits, samples, raw_sql_sites }
}

// ---------------------------------------------------------------- K checks + main

async function main() {
  const snap = new Date().toISOString()
  const P = parsePrisma()
  const D = await extractDb()
  const M = buildMatrix(P, D)
  const files = walk(ROOT)
  const srcFiles = files.filter((f) => f.path.startsWith('src/'))
  console.log(`indexed ${files.length} hand-written files (src: ${srcFiles.length})`)

  // enrich top findings with code refs
  const enrich = (f: Finding) => { const [s, t] = f.key.includes(' -> ') ? [f.key.split(' -> ')[0].split('.').slice(0, 2).join('.'), ''] : [f.key.split('.')[0], f.key.split('.')[1]]; const tbl = t?.split('.')[0] ?? ''; if (tbl) f.code_refs = scanObject(files, tbl, s.split('.')[0] === s ? undefined : undefined) }
  // note: code refs keyed by table name; schema-qualified counts captured in K9
  const refTargets = [...M.drift, ...M.db_only, ...M.prisma_only].slice(0, 400)
  const seen = new Set<string>()
  for (const f of refTargets) {
    const tbl = (f.key.split(' ')[0].split('->')[0].trim().split('.').pop() ?? '').split('.')[0]
    if (!tbl || seen.has(tbl)) continue
    seen.add(tbl)
  }
  const refsByTable = new Map<string, ObjRefs>()
  for (const t of seen) refsByTable.set(t, scanObject(files, t))
  for (const f of [...M.drift, ...M.db_only, ...M.prisma_only]) {
    const tbl = (f.key.split(' ')[0].split('->')[0].trim().split('.').pop() ?? '')
    const r = refsByTable.get(tbl)
    if (r) f.code_refs = r
  }

  // K1: views
  const k1 = D.vw.map((v) => {
    const key = `${String(v.schema)}.${String(v.name)}`
    const def = String(v.def)
    const fromM = def.match(/FROM\s+([\w]+\.)?"?([\w]+)"?/i)
    const base = fromM ? `${fromM[1] ? fromM[1].replace('.', '') : String(v.schema)}.${fromM[2]}` : null
    const model = P.models.find((m) => `${m.schema}.${m.table}` === key)?.name ?? null
    const refs = scanObject(files, String(v.name), String(v.schema))
    const hidden = base ? { pk: (M.pkByTable.get(base) ?? []), checks: (M.checkByTable.get(base) ?? []).map((c) => c.name), uniques: (D.cons.filter((c) => c.kind === 'u' && `${c.schema}.${c.table}` === base)).map((c) => c.name) } : null
    return { view: key, base, model, src_refs: refs.src_hits, src_files: refs.src_files, samples: refs.samples.slice(0, 3), raw_sql_sites: refs.raw_sql_sites.slice(0, 5), hidden_base_constraints: hidden }
  })

  // K2: legacy tables
  const k2 = D.tables.filter((t) => /_legacy$/.test(t)).map((t) => {
    const name = t.split('.')[1]
    return { table: t, rows: D.rowCounts.get(t) ?? null, model: P.models.find((m) => `${m.schema}.${m.table}` === t)?.name ?? null, refs: scanObject(files, name) }
  })

  // K5: generated columns
  const k5 = D.cols.filter((c) => c.is_generated === 'ALWAYS').map((c) => {
    const key = `${c.table_schema}.${c.table_name}`
    const fld = P.models.find((m) => `${m.schema}.${m.table}` === key)?.fields.find((f) => f.column === c.column_name)
    return { key, column: c.column_name, expr: (c.generation_expression ?? '').slice(0, 160), model_field: fld?.name ?? null, model_default: fld?.def ?? null, writable: fld ? !(fld.def ?? '').includes('dbgenerated') : null }
  })

  // K6: duplicate function names
  const fnByName = new Map<string, string[]>()
  for (const f of D.fns) { const n = String(f.name); if (!fnByName.has(n)) fnByName.set(n, []); fnByName.get(n)!.push(String(f.schema)) }
  const dupFns = [...fnByName.entries()].filter(([, ss]) => new Set(ss).size > 1)
  const k6 = dupFns.map(([name, schemas]) => {
    const sites: { file: string; line: number; qualified: boolean; snippet: string }[] = []
    const re = new RegExp(`\\b${escRe(name)}\\b`)
    for (const f of files) {
      f.lines.forEach((ln, i) => {
        if (!re.test(ln)) return
        re.lastIndex = 0
        if (!/CALL|SELECT|PERFORM|\$queryRaw|\$executeRaw|=>|function |\.sql|migration/i.test(ln)) return
        const qualified = schemas.some((s) => new RegExp(`${escRe(s)}\\s*\\.\\s*"?${escRe(name)}`).test(ln))
        sites.push({ file: f.path, line: i + 1, qualified, snippet: ln.trim().slice(0, 140) })
      })
    }
    return { name, schemas: [...new Set(schemas)], public_vs_payroll: schemas.includes('public') && schemas.includes('payroll'), sites: sites.slice(0, 15) }
  })

  // K7: client staleness (report-only)
  const genRoot = join(ROOT, 'src', 'lib', 'generated', 'prisma')
  let genNewest: string | null = null, genOldest: string | null = null
  const genModels: string[] = []
  try {
    const stack = [genRoot]
    while (stack.length) {
      const d = stack.pop()!
      for (const e of readdirSync(d)) {
        const p = join(d, e)
        const st = statSync(p)
        if (st.isDirectory()) { stack.push(p); continue }
        const mt = st.mtime.toISOString()
        if (!genNewest || mt > genNewest) genNewest = mt
        if (!genOldest || mt < genOldest) genOldest = mt
      }
    }
    for (const e of readdirSync(join(genRoot, 'models'))) if (e.endsWith('.ts')) genModels.push(e.replace(/\.ts$/, ''))
  } catch { /* generated client absent */ }
  const schemaNames = new Set(P.models.map((m) => m.name))
  const k7 = { schema_mtime: statSync(SCHEMA_FILE).mtime.toISOString(), gen_oldest: genOldest, gen_newest: genNewest, generated_model_files: genModels.length, models_without_generated_file: P.models.map((m) => m.name).filter((n) => !genModels.includes(n)), generated_files_without_model: genModels.filter((n) => !schemaNames.has(n)) }

  // K8: permission-diff vs live permission rows
  let k8: unknown = null
  try {
    const pd = JSON.parse(readFileSync(join(ROOT, 'scripts', 'audit', 'out', 'permission-diff.json'), 'utf8'))
    const uiRe = /^(audit|dashboard)\.(desc|title|loading|metadata_desc|metadata_title|active_roles(_desc)?|total_users(_delta)?)$/
    const shaped = (pd.enforced_but_undefined as { permission: string }[]).map((x) => x.permission).filter((p) => !uiRe.test(p))
    const livePerms = new Set((await q(`SELECT name::text AS n FROM public.permission`)).map((r) => String(r.n)))
    k8 = { shaped_enforced_but_undefined: shaped, still_missing_live: shaped.filter((p) => !livePerms.has(p)), landed_since: shaped.filter((p) => livePerms.has(p)) }
  } catch (e) { k8 = { error: String(e) } }

  // K9: duplicate table names across schemas
  const k9 = await Promise.all(D.dupeNames.map(async (d) => {
    const name = String(d.t), schemas = String(d.ss).split(',')
    const models = P.models.filter((m) => m.table === name).map((m) => ({ model: m.name, schema: m.schema }))
    const struct: Record<string, { cols: number; names: string[] }> = {}
    for (const s of schemas) {
      const cols = D.cols.filter((c) => c.table_schema === s && c.table_name === name).map((c) => `${c.column_name}:${c.data_type}:${c.is_nullable}`)
      struct[s] = { cols: cols.length, names: cols }
    }
    const qual: Record<string, number> = {}
    for (const s of schemas) { let n = 0; const re = new RegExp(`${escRe(s)}\\s*\\.\\s*"?${escRe(name)}"?`, 'g'); for (const f of files) { const h = f.content.match(re); if (h) n += h.length } qual[s] = n }
    let bare = 0
    { const re = new RegExp(`\\b${escRe(name)}\\b`, 'g'); for (const f of srcFiles) { const h = f.content.match(re); if (h) bare += h.length } }
    const rows: Record<string, number | null> = {}
    for (const s of schemas) rows[s] = D.rowCounts.get(`${s}.${name}`) ?? null
    const colSets = Object.values(struct).map((v) => v.names.slice().sort().join('|'))
    return { name, schemas, prisma_models: models, rows, identical_structure: new Set(colSets).size === 1, struct, qualified_refs: qual, bare_src_refs: bare }
  }))

  // K10: registries + M38/M50/M51/M52/M53 evidence probes
  const prismaMigDirs = readdirSync(join(ROOT, 'prisma', 'migrations')).filter((e) => { try { return statSync(join(ROOT, 'prisma', 'migrations', e)).isDirectory() } catch { return false } })
  const dbMigFiles = readdirSync(join(ROOT, 'db', 'migrations')).filter((e) => e.endsWith('.sql'))
  const appliedNames = new Set(D.migTable.map((r) => String(r.name)))
  const readme = readFileSync(join(ROOT, 'db', 'migrations', 'README.md'), 'utf8')
  const awaiting = readme.split(/\r?\n/).filter((l) => /awaiting|ready for execution/i.test(l)).map((l) => l.trim().slice(0, 220))
  const unexecPrismaSql: Record<string, string[]> = {}
  for (const dir of prismaMigDirs) {
    if (appliedNames.has(dir)) continue
    if (dir === 'manual_sql') { unexecPrismaSql[dir] = ['(utility dir, not a migration)']; continue }
    try {
      const sql = readFileSync(join(ROOT, 'prisma', 'migrations', dir, 'migration.sql'), 'utf8')
      const creates = [...sql.matchAll(/CREATE TABLE (?:IF NOT EXISTS )?"?(\w+)"?\."?(\w+)"?/gi)].map((m) => `${m[1]}.${m[2]}`)
      unexecPrismaSql[dir] = creates.length ? [`creates: ${creates.join(', ')}`] : [sql.split('\n').slice(0, 5).join(' ').slice(0, 160)]
    } catch { unexecPrismaSql[dir] = ['(no migration.sql)'] }
  }
  const hasCon = (n: string) => D.cons.some((c) => c.name === n)
  const hasFk = (n: string) => D.fks.some((f) => f.name === n)
  const hasCol = (s: string, t: string, c: string) => D.cols.some((x) => x.table_schema === s && x.table_name === t && x.column_name === c)
  const hasTrig = (s: string, t: string, n: string) => D.trig.some((r) => String(r.schema) === s && String(r.tbl) === t && String(r.name) === n)
  // M38 / D14: live grants on ledger tables + objects
  const ledgerGrants = await q(`SELECT grantee::text AS g, table_name::text AS t, privilege_type::text AS p FROM information_schema.role_table_grants WHERE table_schema='disbursement' AND table_name IN ('form_d_ledger','entitlement_ledger') ORDER BY 1,2,3`)
  const evidence = {
    m38: { trg_ledger_hash_on_form_d_ledger: hasTrig('disbursement', 'form_d_ledger', 'trg_ledger_hash'), compute_ledger_hash_fn: D.fns.some((f) => String(f.name) === 'compute_ledger_hash'), ledger_grants: ledgerGrants },
    m50: { fk_nominee_pool_owner: hasFk('fk_nominee_pool_owner'), fk_order_line_share_reg: hasFk('fk_order_line_share_reg') },
    m62: {
      fk_paf_family_proposal: hasFk('fk_paf_family_proposal'),
      fk_paf_family_project: hasFk('fk_paf_family_project'),
      idx_paf_family_proj_cd: D.idx.some((i) => String((i as Row).indexname ?? (i as Row).name ?? '') === 'idx_paf_family_proj_cd'),
    },
    m63: {
      paf_id_sequence_proj_cd_pk: D.cons.some((c) => c.schema === 'paf' && c.table === 'paf_id_sequence' && c.kind === 'p' && String(c.name).includes('paf_id_sequence')),
      fk_paf_id_sequence_project: hasFk('fk_paf_id_sequence_project'),
      id_sequence_view_present: D.vw.some((v) => String(v.schema) === 'paf' && String(v.name) === 'id_sequence'),
      legacy_shape_gone: !hasCol('paf', 'paf_id_sequence', 'proposal_id'),
      pk_name_canonical: D.cons.some((c) => c.schema === 'paf' && c.table === 'paf_id_sequence' && c.kind === 'p' && String(c.name) === 'paf_id_sequence_pkey'),
    },
    m51: { share_register_pk: (M.pkByTable.get('claims.share_register') ?? []).length > 0, legacy_tables_present: D.tables.filter((t) => /_legacy$/.test(t)), dead_views_present: D.vw.filter((v) => ['paf.card', 'paf.family_member', 'paf.id_sequence', 'payroll.compensation_line', 'public.form_d_ledger_entry', 'public.rnr_asset_payroll', 'public.rnr_asset_payroll_line'].includes(`${String(v.schema)}.${String(v.name)}`)).map((v) => `${String(v.schema)}.${String(v.name)}`), project_quota_status_present: D.vw.some((v) => String(v.schema) === 'master' && String(v.name) === 'project_quota_status') },
    m53: {
      khatian_tables: D.tables.filter((t) => /khatian|mutation/.test(t)),
      previously_purchased_area: hasCol('acquisition', 'plot_schedule', 'previously_purchased_area'),
      available_area_generated: D.cols.some((c) => c.table_schema === 'acquisition' && c.table_name === 'plot_schedule' && c.column_name === 'available_area' && c.is_generated === 'ALWAYS'),
      annexure_state_generated: D.cols.some((c) => c.table_schema === 'acquisition' && c.table_name === 'plot_schedule' && c.column_name === 'annexure_state' && c.is_generated === 'ALWAYS'),
      trg_annexure_b_gone: !hasTrig('acquisition', 'plot_schedule', 'trg_annexure_b'),
      trg_annexure_c_gone: !hasTrig('acquisition', 'plot_schedule', 'trg_annexure_c'),
      chk_range: hasCon('chk_previously_purchased_area_range'),
      annexure_result_gone: !hasCol('acquisition', 'plot_schedule', 'annexure_result'),
    },
    share_reg_unique: D.cons.filter((c) => c.schema === 'claims' && c.table === 'share_register' && c.kind === 'u'),
    share_reg_pk: M.pkByTable.get('claims.share_register') ?? [],
  }
  // M53 re-run safety: static guard scan
  let m53safety: { risky: { section: string; line: number; text: string }[]; guarded: number } | null = null
  try {
    const m53 = readFileSync(join(ROOT, 'db', 'migrations', 'M53_annexure_abc_correction.sql'), 'utf8').split(/\r?\n/)
    const risky: { section: string; line: number; text: string }[] = []
    let guarded = 0, section = 'header'
    m53.forEach((ln, i) => {
      const sec = ln.match(/^--\s*(\d+)\.\s*(.+)$/)
      if (sec) section = `${sec[1]}. ${sec[2].slice(0, 60)}`
      const t = ln.trim()
      if (/IF NOT EXISTS|IF EXISTS|OR REPLACE|DO \$\$|WHERE NOT EXISTS|ON CONFLICT/i.test(ln)) guarded++
      if (/^CREATE TABLE (?!IF NOT EXISTS)/i.test(t) || /^ALTER TABLE .* ADD COLUMN (?!IF NOT EXISTS)/i.test(t) || /^DROP (TABLE|VIEW|TRIGGER|FUNCTION|INDEX) (?!IF EXISTS)/i.test(t) || /^CREATE (UNIQUE )?INDEX (?!IF NOT EXISTS)/i.test(t) || /^CREATE TRIGGER/i.test(t))
        risky.push({ section, line: i + 1, text: t.slice(0, 120) })
    })
    m53safety = { risky, guarded }
  } catch { m53safety = null }
  // unexecuted prisma migration SQL vs the 4 nullability columns
  const nullCols = ['adjacent_mine_ids', 'valuation_cert_file_ids', 'reminder_days']
  const unexecMentions: Record<string, string[]> = {}
  for (const dir of Object.keys(unexecPrismaSql)) {
    if (dir === 'manual_sql') continue
    try {
      const sql = readFileSync(join(ROOT, 'prisma', 'migrations', dir, 'migration.sql'), 'utf8')
      unexecMentions[dir] = nullCols.filter((c) => sql.includes(c))
    } catch { unexecMentions[dir] = [] }
  }
  const k10 = { prisma_migration_dirs: prismaMigDirs.length, applied_rows: D.migTable.length, unapplied_dirs: prismaMigDirs.filter((d) => !appliedNames.has(d)), db_migration_files: dbMigFiles, readme_awaiting_lines: awaiting, unexecuted_creates: unexecPrismaSql, unexecuted_mentions_nullcols: unexecMentions }

  // grants summary (E1)
  const grantees = new Map<string, { tables: number; privs: Set<string> }>()
  const publicGrants: { table: string; priv: string }[] = []
  for (const g of D.grants) {
    const gr = String(g.g)
    if (!grantees.has(gr)) grantees.set(gr, { tables: 0, privs: new Set() })
    grantees.get(gr)!.tables++
    grantees.get(gr)!.privs.add(String(g.p))
    if (gr === 'PUBLIC') publicGrants.push({ table: `${String(g.s)}.${String(g.t)}`, priv: String(g.p) })
  }
  const grantsSummary = { roles: [...grantees.entries()].map(([r, v]) => ({ role: r, grant_rows: v.tables, privs: [...v.privs] })), public_grant_count: publicGrants.length, public_grants: publicGrants.slice(0, 40) }

  // models without @@map + enums usage
  const scopeUsers = P.models.filter((m) => m.fields.some((f) => f.type === 'ScopeLevel')).map((m) => m.name)

  const out = {
    snapshot_at: snap,
    connection: { database: D.db_name, version: D.db_ver },
    counts: {
      schemas: D.schemas.length, db_tables: D.tables.length, views: D.vw.length, columns: D.cols.length,
      fks: D.fks.length, constraints: D.cons.length, indexes: D.idx.length, triggers: D.trig.length,
      functions: D.fns.length, sequences: D.seqs.length, extensions: D.exts,
      prisma_models: P.models.length, prisma_enums: P.enums.length, models_without_map: P.models_without_map,
      datasource_schemas: P.datasource_schemas,
      exact_row_nonempty: [...D.rowCounts.values()].filter((n) => (n ?? 0) > 0).length,
    },
    buckets: { match_count: M.match.length, match: M.match, drift: M.drift, expected: M.expected, db_only: M.db_only, prisma_only: M.prisma_only, model_on_view: M.model_on_view },
    tension: {
      k1_views: k1, k2_legacy: k2, k3_epoch: M.epoch_mismatches, k4_fk_gaps: { missing_in_db: M.fk_missing_db, missing_in_prisma: M.fk_missing_prisma, name_drift: M.fk_name_drift },
      k5_generated: k5, k6_dup_functions: k6, k7_client: k7, k8_permissions: k8, k9_dupnames: k9, k10_registry: k10,
    },
    evidence, m53_rerun_safety: m53safety,
    grants: grantsSummary,
    sequences: D.seqs,
    enum_types: D.enumTypes,
    scopelevel_users: scopeUsers,
    datasource_vs_db_schemas: { in_datasource_not_db: P.datasource_schemas.filter((s) => !D.schemas.includes(s)), in_db_not_datasource: D.schemas.filter((s) => !P.datasource_schemas.includes(s)) },
  }
  mkdirSync(dirname(OUT), { recursive: true })
  writeFileSync(OUT, JSON.stringify(out, (_k, v) => (typeof v === 'bigint' ? Number(v) : v), 2))
  console.log(`wrote ${OUT}`)
  console.log(`MATCH=${M.match.length} DRIFT=${M.drift.length} DB_ONLY=${M.db_only.length} PRISMA_ONLY=${M.prisma_only.length} MODEL_ON_VIEW=${M.model_on_view.length}`)
  console.log(`K3 epoch=${M.epoch_mismatches.length} K4(no-db-fk=${M.fk_missing_db.length},no-prisma=${M.fk_missing_prisma.length},name=${M.fk_name_drift.length}) K5 gen-cols=${k5.length} K6 dupe-fns=${k6.length} K9 dupnames=${k9.length}`)
  console.log(`EVIDENCE m53-generated: avail=${evidence.m53.available_area_generated} annex=${evidence.m53.annexure_state_generated} prev_purch=${evidence.m53.previously_purchased_area} trgB_gone=${evidence.m53.trg_annexure_b_gone} trgC_gone=${evidence.m53.trg_annexure_c_gone} chk=${evidence.m53.chk_range} anxres_gone=${evidence.m53.annexure_result_gone}`)
  console.log(`K8: ${JSON.stringify((k8 as { still_missing_live?: string[] })?.still_missing_live ?? k8)}`)
}
export { main }

const isDirectRun = process.argv[1]?.endsWith('schema-drift.ts') || process.argv[1]?.endsWith('schema-drift.js')
if (isDirectRun) {
  main().catch(async (e) => { console.error('schema-drift FAILED:', e); try { await db.$disconnect() } catch { /* noop */ } process.exit(1) })
}
