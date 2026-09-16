/**
 * db-audit: analyze.ts  —  READ-ONLY
 *
 * Consumes out/db-state.json, out/prisma-state.json, out/code-refs.json and
 * produces out/analysis.json with four finding categories:
 *   A schema mismatches (tables/models/columns/schema-assignment/client)
 *   B deprecated objects (twins, views, dead seeds, unfiled DDL, stale models)
 *   C type-check bypasses ((db as any), ts-ignore, as-any-on-prisma, raw SQL)
 *   D FK validation (prisma-vs-db FKs, nullable gaps, cross-schema gaps)
 *
 * Usage: bun scripts/db-audit/analyze.ts
 */
import { readFileSync, writeFileSync, mkdirSync, readdirSync, statSync, existsSync } from 'node:fs'
import { join, dirname, relative } from 'node:path'

// Run from project root: bun scripts/db-audit/analyze.ts
const OUT_DIR = join(process.cwd(), 'scripts', 'db-audit', 'out')
const ROOT = process.cwd()

const dbState = JSON.parse(readFileSync(join(OUT_DIR, 'db-state.json'), 'utf8'))
const prismaState = JSON.parse(readFileSync(join(OUT_DIR, 'prisma-state.json'), 'utf8'))
const codeRefs = JSON.parse(readFileSync(join(OUT_DIR, 'code-refs.json'), 'utf8'))

// ---------- shared indexes ----------
const dbTables = new Set<string>(dbState.tables) // "schema.table"
const modelByTable = new Map<string, any>() // "schema.table" -> model
for (const m of prismaState.models) modelByTable.set(`${m.schema}.${m.table}`, m)
const columnsByTable = new Map<string, any[]>()
for (const c of dbState.columns) {
  const k = `${c.table_schema}.${c.table_name}`
  if (!columnsByTable.has(k)) columnsByTable.set(k, [])
  columnsByTable.get(k)!.push(c)
}
const rowCountOf = new Map<string, number>()
for (const r of dbState.rowCounts) rowCountOf.set(`${r.schema}.${r.table}`, r.n_live_tup)
const fkParentCountOf = new Map<string, number>()
for (const [k, v] of Object.entries(dbState.fkParentCounts)) fkParentCountOf.set(k, v as number)

const SCALARS = new Set(['String', 'Int', 'BigInt', 'Float', 'Decimal', 'Boolean', 'DateTime', 'Json', 'Bytes'])
const modelNames = new Set(prismaState.models.map((m: any) => m.name))
function isColumnField(f: any): boolean {
  if (SCALARS.has(f.type.replace('[]', ''))) return true
  if (prismaState.enums.some((e: any) => e.name === f.type.replace('[]', ''))) return true
  if (/@map\(|@db\./.test(f.default ?? '')) return true
  return false
}

const findings = {
  A_mismatches: [] as any[],
  B_deprecated: [] as any[],
  C_bypasses: [] as any[],
  D_fk_gaps: [] as any[],
}

// =====================================================================
// CATEGORY A — schema mismatches
// =====================================================================

// A1: tables with no prisma model (invisible to app)
for (const t of dbState.tables) {
  if (!modelByTable.has(t)) {
    findings.A_mismatches.push({
      kind: 'TABLE_WITHOUT_MODEL', target: t,
      rows: rowCountOf.get(t) ?? 0, fk_parents: fkParentCountOf.get(t) ?? 0,
      severity: 'HIGH',
    })
  }
}
// A2: models with no db table (P2021)
for (const m of prismaState.models) {
  const t = `${m.schema}.${m.table}`
  if (!dbTables.has(t)) {
    findings.A_mismatches.push({ kind: 'MODEL_WITHOUT_TABLE', target: `${m.name} -> ${t}`, severity: 'CRITICAL' })
  }
}
// A3: datasource schemas vs actual schemas
const dsSchemas = new Set(prismaState.datasource_schemas)
for (const s of dbState.schemas) {
  if (!dsSchemas.has(s) && s !== 'public') {
    findings.A_mismatches.push({ kind: 'SCHEMA_NOT_IN_DATASOURCE', target: s, severity: 'MEDIUM' })
  }
}
for (const s of prismaState.datasource_schemas) {
  if (!dbState.schemas.includes(s)) {
    findings.A_mismatches.push({ kind: 'DATASOURCE_SCHEMA_MISSING_IN_DB', target: s, severity: 'CRITICAL' })
  }
}

// A4: column-level diff per matched table
const TYPE_MAP: Record<string, string[]> = {
  String: ['text', 'character varying', 'varchar', 'character', 'uuid', 'citext', 'date'],
  Int: ['integer', 'int', 'smallint', 'bigint'],
  BigInt: ['bigint', 'integer'],
  Float: ['double precision', 'real', 'numeric'],
  Decimal: ['numeric', 'double precision'],
  Boolean: ['boolean'],
  DateTime: ['timestamp without time zone', 'timestamp with time zone', 'date'],
  Json: ['json', 'jsonb'],
  Bytes: ['bytea'],
}
let colDiffCount = 0
for (const [t, m] of modelByTable) {
  const dbCols = columnsByTable.get(t) ?? []
  const dbColNames = new Map(dbCols.map((c: any) => [c.column_name, c]))
  const modelCols = m.fields.filter(isColumnField)
  const modelColNames = new Set(modelCols.map((f: any) => f.column))

  for (const c of dbCols) {
    if (!modelColNames.has(c.column_name)) {
      findings.A_mismatches.push({
        kind: 'COLUMN_IN_DB_NOT_MODEL', target: `${t}.${c.column_name}`,
        data_type: c.data_type, is_nullable: c.is_nullable,
        rows: rowCountOf.get(t) ?? 0, severity: 'HIGH',
      })
      colDiffCount++
    }
  }
  for (const f of modelCols) {
    const c: any = dbColNames.get(f.column)
    if (!c) {
      findings.A_mismatches.push({
        kind: 'COLUMN_IN_MODEL_NOT_DB', target: `${t}.${f.column}`,
        model_field: `${f.name}: ${f.type}${f.optional ? '?' : ''}`, severity: 'CRITICAL',
      })
      colDiffCount++
      continue
    }
    // nullability mismatch
    const modelNullable = !!f.optional
    const dbNullable = c.is_nullable === 'YES'
    if (modelNullable !== dbNullable) {
      findings.A_mismatches.push({
        kind: 'NULLABILITY_MISMATCH', target: `${t}.${f.column}`,
        model: `${f.name}${modelNullable ? '?' : ''} (nullable=${modelNullable})`,
        db: `is_nullable=${c.is_nullable}`,
        severity: 'MEDIUM',
      })
      colDiffCount++
    }
    // type family mismatch (informational)
    if (f.type.endsWith('[]')) {
      // Prisma scalar list <-> Postgres ARRAY
      if (c.data_type !== 'ARRAY') {
        findings.A_mismatches.push({
          kind: 'TYPE_FAMILY_MISMATCH', target: `${t}.${f.column}`,
          model: `${f.name}: ${f.type}`, db: c.data_type, severity: 'LOW',
        })
        colDiffCount++
      }
    } else {
      const expected = TYPE_MAP[f.type.replace('[]', '')]
      if (expected && !expected.includes(c.data_type)) {
        findings.A_mismatches.push({
          kind: 'TYPE_FAMILY_MISMATCH', target: `${t}.${f.column}`,
          model: `${f.name}: ${f.type}`, db: c.data_type, severity: 'LOW',
        })
        colDiffCount++
      }
    }
  }
}
console.log(`A: ${findings.A_mismatches.length} findings (col diffs: ${colDiffCount})`)

// =====================================================================
// CATEGORY B — deprecated objects
// =====================================================================

// B1: legacy twins (public.X vs module.X)
const TWINS = [
  'form_i_claim', 'grievance', 'compensation_payroll', 'compensation_payroll_line',
  'nominee_pool', 'nominee_pool_contribution', 'employment_application',
]
const modSchemas = new Set(dbState.schemas.filter((s: string) => s !== 'public'))
for (const name of TWINS) {
  const legacy = `public.${name}`
  const modern = dbState.tables.find((t: string) => t !== legacy && t.endsWith(`.${name}`))
  if (!dbTables.has(legacy)) continue
  if (!modern) {
    findings.B_deprecated.push({ kind: 'LEGACY_WITHOUT_TWIN', target: legacy, note: 'module twin missing in DB' })
    continue
  }
  const refsOf = (tbl: string) => codeRefs.perModel.find((x: any) => `${x.schema}.${x.table}` === tbl)
  const lr = refsOf(legacy) ?? {}
  const mr = refsOf(modern) ?? {}
  findings.B_deprecated.push({
    kind: 'LEGACY_TWIN_PAIR', target: `${legacy} <-> ${modern}`,
    legacy: { rows: rowCountOf.get(legacy) ?? 0, code_refs: (lr.typed_refs ?? 0) + (lr.tx_refs ?? 0) + (lr.cast_refs ?? 0), seeds: (lr.seed_files ?? []).length },
    modern: { rows: rowCountOf.get(modern) ?? 0, code_refs: (mr.typed_refs ?? 0) + (mr.tx_refs ?? 0) + (mr.cast_refs ?? 0), seeds: (mr.seed_files ?? []).length },
    fk_parents_legacy: fkParentCountOf.get(legacy) ?? 0,
    fk_parents_modern: fkParentCountOf.get(modern) ?? 0,
  })
}

// B2: views with zero code references
const allCodeText: { path: string; content: string }[] = []
function walk(dir: string, acc: { path: string; content: string }[] = []): { path: string; content: string }[] {
  let entries: string[] = []
  try { entries = readdirSync(dir) } catch { return acc }
  for (const e of entries) {
    if (['node_modules', '.next', '.git', '.kilo', '.freebuff', '.v3code', '.context-bridge', 'dist', 'coverage'].includes(e)) continue
    const p = join(dir, e)
    let st: import('node:fs').Stats
    try { st = statSync(p) } catch { continue }
    if (st.isDirectory()) walk(p, acc)
    else if (/\.(ts|tsx|sql)$/.test(e)) {
      try { acc.push({ path: relative(ROOT, p).replace(/\\/g, '/'), content: readFileSync(p, 'utf8') }) } catch {}
    }
  }
  return acc
}
walk(join(ROOT, 'src'), allCodeText)
walk(join(ROOT, 'prisma'), allCodeText)
walk(join(ROOT, 'db'), allCodeText)
walk(join(ROOT, 'scripts'), allCodeText)
walk(join(ROOT, 'tests'), allCodeText)

for (const v of dbState.views) {
  const re = new RegExp(`\\b${v.name}\\b`)
  const referenced = allCodeText.filter((f) => re.test(f.content)).map((f) => f.path)
  // referenced by a function? (drop-safety)
  const usedByFn = dbState.functions.some((fn: any) => fn.def && re.test(fn.def))
  if (referenced.length === 0 && !usedByFn) {
    findings.B_deprecated.push({ kind: 'DEAD_VIEW', target: `${v.schema}.${v.name}`, rows: rowCountOf.get(`${v.schema}.${v.name}`) ?? 0 })
  } else {
    findings.B_deprecated.push({
      kind: 'VIEW_IN_USE', target: `${v.schema}.${v.name}`,
      code_refs: referenced.length, used_by_function: usedByFn, refs: referenced.slice(0, 5),
    })
  }
}

// B3: functions referencing legacy/phantom tables
for (const fn of dbState.functions) {
  for (const legacy of TWINS) {
    const re = new RegExp(`\\bpublic\\.${legacy}\\b`)
    if (fn.def && re.test(fn.def)) {
      findings.B_deprecated.push({ kind: 'FUNCTION_REFERENCES_LEGACY_TABLE', target: `${fn.schema}.${fn.name}`, legacy_table: `public.${legacy}` })
    }
  }
}

// B4: dead seeds (phantom model or target table missing)
const seedIndex = allCodeText.find((f) => f.path.replace(/\\/g, '/') === 'prisma/seed/index.ts')
for (const sf of allCodeText.filter((f) => f.path.replace(/\\/g, '/').startsWith('prisma/seed/') && /\.seed\.ts$/.test(f.path))) {
  const modelsUsed = [...sf.content.matchAll(/\bdb\.(\w+)\./g)].map((m) => m[1])
  const unknown = [...new Set(modelsUsed.filter((n) => !modelNames.has(n)))]
  const imported = seedIndex ? seedIndex.content.includes(sf.path.split('/').pop()!.replace('.ts', '')) : false
  if (unknown.length > 0 || !imported) {
    findings.B_deprecated.push({
      kind: 'SEED_ISSUE', target: sf.path,
      phantom_models: unknown, imported_in_seed_index: imported,
    })
  }
}

// B5: stale models for known dropped tables
for (const dropped of ['mst_mouza', 'download_log', 'audit_download', 'paf_census_record']) {
  const inSchema = prismaState.models.some((m: any) => m.table === dropped || m.name === dropped)
  const inDb = [...dbTables].some((t) => t.endsWith(`.${dropped}`))
  if (inSchema) findings.B_deprecated.push({ kind: 'STALE_MODEL', target: dropped, in_db: inDb })
}

// B6: tables in DB never created by any checked-in migration (applied-but-unfiled heuristic)
const createRe = /create\s+table\s+(?:if\s+not\s+exists\s+)?(?:"?(\w+)"?\.)?"?(\w+)"?/gi
const migrated = new Set<string>()
for (const f of allCodeText) {
  if (!f.path.endsWith('.sql')) continue
  let m: RegExpExecArray | null
  const re = new RegExp(createRe.source, 'gi')
  while ((m = re.exec(f.content)) !== null) migrated.add(m[2])
}
for (const t of dbState.tables) {
  const tbl = t.split('.')[1]
  if (!migrated.has(tbl)) {
    findings.B_deprecated.push({
      kind: 'TABLE_WITHOUT_MIGRATION_FILE', target: t,
      rows: rowCountOf.get(t) ?? 0,
      has_model: modelByTable.has(t),
    })
  }
}

// B7: migration number collisions in db/migrations
const migDir = join(ROOT, 'db', 'migrations')
if (existsSync(migDir)) {
  const files = readdirSync(migDir).filter((f) => f.endsWith('.sql'))
  const byPrefix: Record<string, string[]> = {}
  for (const f of files) {
    const p = f.split('_')[0]
    ;(byPrefix[p] ??= []).push(f)
  }
  for (const [p, fs] of Object.entries(byPrefix)) {
    if (fs.length > 1) findings.B_deprecated.push({ kind: 'MIGRATION_NUMBER_COLLISION', target: p, files: fs })
  }
}
console.log(`B: ${findings.B_deprecated.length} findings`)

// =====================================================================
// CATEGORY C — type-check bypasses
// =====================================================================

const srcFiles = allCodeText.filter((f) => f.path.startsWith('src/'))

// C1: (db as any) inventory
const dbColIndex = new Map<string, Set<string>>()
for (const [k, v] of columnsByTable) dbColIndex.set(k, new Set(v.map((c: any) => c.column_name)))
for (const f of srcFiles) {
  const lines = f.content.split(/\r?\n/)
  let inBlockComment = false
  lines.forEach((ln, i) => {
    // Strip comments so doc comments describing the old buggy pattern aren't false positives
    let code = ''
    let rest = ln
    while (rest.length) {
      if (inBlockComment) {
        const end = rest.indexOf('*/')
        if (end === -1) { rest = ''; break }
        inBlockComment = false
        rest = rest.slice(end + 2)
      } else {
        const bc = rest.indexOf('/*')
        const lc = rest.indexOf('//')
        if (lc !== -1 && (bc === -1 || lc < bc)) { code += rest.slice(0, lc); break }
        if (bc !== -1) { code += rest.slice(0, bc); inBlockComment = true; rest = rest.slice(bc + 2) }
        else { code += rest; break }
      }
    }
    if (!/\(db as any\)/.test(code)) return
    const staticM = ln.match(/\(db as any\)\s*(?:\.|\?)?\s*([a-zA-Z_$][\w$]*)/)
    const dynM = !staticM ? ln.match(/\(db as any\)\s*\[([^\]]+)\]/) : null
    const accessed = staticM ? staticM[1] : dynM ? `<dynamic: ${dynM[1].trim()}>` : null
    let verdict = 'unresolved-target'
    if (accessed && !accessed.startsWith('<dynamic')) {
      if (accessed.startsWith('$')) verdict = 'client-api (raw/transaction)'
      else {
        const hasModel = modelNames.has(accessed)
        const inDb = [...dbTables].some((t) => t.endsWith(`.${accessed}`))
        verdict = hasModel && inDb ? 'valid-but-untyped' : inDb ? 'table-only (no model)' : 'PHANTOM'
      }
    } else if (accessed) {
      verdict = 'dynamic-dispatch'
    }
    findings.C_bypasses.push({
      kind: 'DB_AS_ANY', file: f.path, line: i + 1,
      accessed, verdict, snippet: ln.trim().slice(0, 140),
    })
  })
}

// C2: @ts-nocheck files touching db
for (const f of srcFiles) {
  if (/@ts-nocheck/.test(f.content) && /\bdb\.|tx\.|prisma\./.test(f.content)) {
    const line = f.content.split(/\r?\n/).findIndex((l) => l.includes('@ts-nocheck')) + 1
    findings.C_bypasses.push({ kind: 'TS_NOCHECK_DB', file: f.path, line })
  }
}

// C3: @ts-ignore near db operations
srcFiles.forEach((f) => {
  const lines = f.content.split(/\r?\n/)
  lines.forEach((ln, i) => {
    if (!/@ts-ignore/.test(ln)) return
    const window = lines.slice(i, i + 4).join('\n')
    if (/\b(db|tx)\.\w+\.(find|create|update|upsert|delete|count|aggregate)/.test(window)) {
      findings.C_bypasses.push({ kind: 'TS_IGNORE_DB', file: f.path, line: i + 1, snippet: ln.trim().slice(0, 100) })
    }
  })
})

// C4: as any on prisma write operations (create/update/upsert)
srcFiles.forEach((f) => {
  const lines = f.content.split(/\r?\n/)
  lines.forEach((ln, i) => {
    const m = ln.match(/\b(db|tx)\.(\w+)\.(create|update|upsert)\b/)
    if (!m) return
    const window = lines.slice(i, i + 12).join('\n')
    const anyAt = window.indexOf('as any')
    if (anyAt >= 0) {
      const model = m[2]
      const hasModel = modelNames.has(model)
      // find casted object literal keys and validate against DB columns
      const castedKeys: string[] = []
      const seg = window.slice(Math.max(0, anyAt - 400), anyAt)
      const litM = seg.match(/\(\s*\{([\s\S]*)$/) ?? seg.match(/\.\.\.\s*\{([\s\S]*)$/)
      if (litM) {
        for (const km of litM[1].matchAll(/([a-zA-Z_]\w*)\s*:/g)) castedKeys.push(km[1])
      }
      const tableKey = modelByTable.get(
        prismaState.models.find((x: any) => x.name === model)
          ? `${prismaState.models.find((x: any) => x.name === model).schema}.${prismaState.models.find((x: any) => x.name === model).table}`
          : ''
      ) ? `${prismaState.models.find((x: any) => x.name === model).schema}.${prismaState.models.find((x: any) => x.name === model).table}` : null
      const cols = tableKey ? dbColIndex.get(tableKey) : null
      const unknownCols = cols ? castedKeys.filter((k) => !cols.has(k)) : []
      findings.C_bypasses.push({
        kind: 'AS_ANY_ON_PRISMA_WRITE', file: f.path, line: i + 1,
        model, model_exists: hasModel,
        casted_columns: castedKeys,
        phantom_columns: unknownCols.length ? unknownCols : undefined,
        snippet: ln.trim().slice(0, 140),
      })
    }
  })
})

// C5: raw SQL — unqualified table references to non-public schemas (search_path risk)
const knownQualified = new Set<string>()
for (const t of dbTables) {
  const tbl = t.split('.')[1]
  const schema = t.split('.')[0]
  if (schema !== 'public') knownQualified.add(tbl)
}
for (const f of srcFiles) {
  const lines = f.content.split(/\r?\n/)
  lines.forEach((ln, i) => {
    if (!/\$queryRaw|\$executeRaw/.test(ln)) return
    const window = lines.slice(i, i + 25).join('\n')
    const refs = [...window.matchAll(/(?:from|join|into|update)\s+([a-zA-Z_"][\w".]*)/gi)].map((m) => m[1])
    const ambiguous = refs.filter((r) => !r.includes('.') && knownQualified.has(r.replace(/"/g, '')))
    if (ambiguous.length > 0) {
      findings.C_bypasses.push({
        kind: 'RAW_SQL_UNQUALIFIED_TABLE', file: f.path, line: i + 1,
        ambiguous_tables: [...new Set(ambiguous)],
      })
    }
  })
}

// C6: wrong-case accessors from census
for (const m of codeRefs.perModel) {
  if (m.wrong_case_accessor) {
    findings.C_bypasses.push({ kind: 'WRONG_CASE_ACCESSOR', model: m.model, ...m.wrong_case_accessor })
  }
}

// C7: untyped params in persistence layer
for (const f of srcFiles) {
  if (!/persistence|repositor/i.test(f.path)) continue
  const lines = f.content.split(/\r?\n/)
  lines.forEach((ln, i) => {
    const m = ln.match(/\b(data|input|payload|result|record|row):\s*any\b/)
    if (m) findings.C_bypasses.push({ kind: 'UNTYPED_REPO_PARAM', file: f.path, line: i + 1, param: m[1], snippet: ln.trim().slice(0, 120) })
  })
}
console.log(`C: ${findings.C_bypasses.length} findings`)

// =====================================================================
// CATEGORY D — FK validation
// =====================================================================

// D1: prisma relations without DB FK
// map model FIELD names -> DB COLUMN names (via @map) before comparing
const fieldColOf = new Map<string, Map<string, string>>()
for (const m of prismaState.models) {
  const fc = new Map<string, string>()
  for (const f of m.fields) fc.set(f.name, f.column)
  fieldColOf.set(m.name, fc)
}
const stripQ = (s: string) => s.replace(/"/g, '')
const dbFkKey = new Set(dbState.foreignKeys.map((f: any) => `${f.from_schema}.${stripQ(f.from_table)}.${f.from_column} -> ${f.to_schema}.${stripQ(f.to_table)}.${f.to_column}`))
for (const m of prismaState.models) {
  const fc = fieldColOf.get(m.name)!
  for (const rel of m.relations) {
    if (!rel.fields.length) continue
    const fromT = `${m.schema}.${m.table}`
    const target: any = prismaState.models.find((x: any) => x.name === rel.target_model)
    if (!target) continue
    const toT = `${target.schema}.${target.table}`
    const targetFc = fieldColOf.get(target.name)!
    rel.fields.forEach((fld: string, idx: number) => {
      const fromCol = fc.get(fld) ?? fld
      const toCol = targetFc.get(rel.references[idx]) ?? rel.references[idx]
      const key = `${fromT}.${fromCol} -> ${toT}.${toCol}`
      if (!dbFkKey.has(key)) {
        findings.D_fk_gaps.push({
          kind: 'PRISMA_RELATION_WITHOUT_DB_FK', from: key, on_delete: rel.on_delete, on_update: rel.on_update,
        })
      }
    })
  }
}
// D2: DB FKs without prisma relation
for (const fk of dbState.foreignKeys) {
  const key = `${fk.from_schema}.${stripQ(fk.from_table)}.${fk.from_column} -> ${fk.to_schema}.${stripQ(fk.to_table)}.${fk.to_column}`
  const fromT = `${fk.from_schema}.${stripQ(fk.from_table)}`
  const fromCol = fk.from_column
  if (!prismaState.models.some((m: any) => {
    if (`${m.schema}.${m.table}` !== fromT) return false
    const fc = fieldColOf.get(m.name)!
    return m.relations.some((rel: any) => rel.fields.length && (fc.get(rel.fields[0]) ?? rel.fields[0]) === fromCol)
  })) {
    findings.D_fk_gaps.push({ kind: 'DB_FK_WITHOUT_PRISMA_RELATION', from: key, on_delete: fk.on_delete, on_update: fk.on_update })
  }
}
// D3: design-mandated NOT NULL FK gaps
const MUST_NOT_NULL: [string, string][] = [
  ['employment.nominee_pool_contribution', 'share_reg_id'],
  ['employment.nominee_pool_contribution', 'pool_id'],
  ['disbursement.order_line', 'payroll_line_id'],
  ['claims.share_register', 'schedule_id'],
  ['paf.paf_family', 'proposal_id'],
  ['public.nominee_pool_contribution', 'share_reg_id'],
  ['public.nominee_pool_contribution', 'pool_id'],
]
for (const [t, col] of MUST_NOT_NULL) {
  const c = (columnsByTable.get(t) ?? []).find((x: any) => x.column_name === col)
  if (!c) {
    findings.D_fk_gaps.push({ kind: 'DESIGN_FK_COLUMN_MISSING', table: t, column: col })
  } else if (c.is_nullable === 'YES') {
    findings.D_fk_gaps.push({ kind: 'NULLABLE_DESIGN_FK', table: t, column: col, data_type: c.data_type })
  }
}
// D4: design-mandated cross-schema FKs
const REQUIRED_FKS: [string, string, string, string][] = [
  ['employment.nominee_pool_contribution', 'share_reg_id', 'claims.share_register', 'share_reg_id'],
  ['employment.nominee_pool', 'owner_id', 'master.land_owner', 'owner_id'],
  ['disbursement.order_line', 'share_reg_id', 'claims.share_register', 'share_reg_id'],
  ['paf.paf_family', 'owner_id', 'master.land_owner', 'owner_id'],
  ['public.nominee_pool_contribution', 'share_reg_id', 'claims.share_register', 'share_reg_id'],
]
for (const [fromT, fromC, toT, toC] of REQUIRED_FKS) {
  const exists = dbFkKey.has(`${fromT}.${fromC} -> ${toT}.${toC}`)
  const colExists = (columnsByTable.get(fromT) ?? []).some((x: any) => x.column_name === fromC)
  const targetExists = dbTables.has(toT)
  findings.D_fk_gaps.push({
    kind: 'DESIGN_CROSS_SCHEMA_FK_CHECK', from: `${fromT}.${fromC}`, to: `${toT}.${toC}`,
    db_fk_exists: exists, column_exists: colExists, target_exists: targetExists,
  })
}
console.log(`D: ${findings.D_fk_gaps.length} findings`)

mkdirSync(OUT_DIR, { recursive: true })
writeFileSync(join(OUT_DIR, 'analysis.json'), JSON.stringify(findings, null, 2))
console.log(`✔ wrote ${join(OUT_DIR, 'analysis.json')}`)
