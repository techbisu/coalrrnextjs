/**
 * scripts/audit/generate-schema-memory.ts
 *
 * STRICTLY READ-ONLY (SELECT / information_schema / pg_catalog queries only).
 * REUSES catalog extraction and Prisma parsing from ./schema-drift.ts.
 *
 * Generates `.agent-memory/schema-map.md`:
 * - Header: snapshot timestamp, DB name, migration count + highest applied + unexecuted files count.
 * - Schema overview: all 13 schemas with table counts.
 * - Per-schema sections: per table one entry:
 *     schema.table | PK: <columns> | FKs: <col -> schema.target.col, ...> | model: <PrismaModel | NO-MODEL> | rows: <class: empty/config/business> | view/generated-cols/triggers/notable UNIQUE+CHECK names where present
 * - Compact FK map appendix: every FK as source.column -> target.column, FLAGGING violations of naming rule.
 * - Anomaly appendix: dual-schema name collisions, tables without models, models without tables, epoch-vs-timestamptz mismatches, pan_hash columns (never FK'd).
 *
 * Usage: npx tsx scripts/audit/generate-schema-memory.ts
 */
import 'dotenv/config'
import { writeFileSync, mkdirSync, readdirSync, statSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { createHash } from 'node:crypto'
import { parsePrisma, extractDb, db, type DCol, type DCon, type DFk, type PModel } from './schema-drift'

const ROOT = process.cwd()
const OUT_FILE = join(ROOT, '.agent-memory', 'schema-map.md')

const APPROVED_ACTOR_COLS = new Set([
  'entry_by',
  'updt_by',
  'attached_by',
  'assigned_user_id',
  'completed_by',
  'created_by',
  'updated_by',
  'deleted_by',
  'verified_by',
  'approved_by',
  'rejected_by',
  'signed_by',
  'uploaded_by',
  'actor',
])

function isConfigTable(schema: string, table: string): boolean {
  if (schema === 'master') return true
  const lower = table.toLowerCase()
  if (
    lower.endsWith('_config') ||
    lower.endsWith('_type') ||
    lower.endsWith('_master') ||
    lower.endsWith('_template') ||
    lower.endsWith('_field') ||
    lower.endsWith('_signature') ||
    lower.endsWith('_rule') ||
    lower.endsWith('_definition') ||
    lower.endsWith('_group') ||
    lower.endsWith('_rate') ||
    lower.startsWith('captcha_') ||
    lower.startsWith('notification_template') ||
    lower.startsWith('notification_rule')
  ) {
    return true
  }
  const configNames = new Set([
    'sys_config',
    'language',
    'translation',
    'role',
    'permission',
    'role_has_permission',
    'model_has_role',
    'model_has_permission',
    'workflow_states',
    'workflow_transitions',
    'app_modules',
    'external_exchange_type',
    'asset_type',
    'comp_rate_config',
    'sor_rate',
    'vulnerability_rate',
  ])
  return configNames.has(lower)
}

function classifyRows(schema: string, table: string, count: number | null): string {
  const n = count ?? 0
  if (n === 0) return `empty (0)`
  if (isConfigTable(schema, table)) return `config (${n})`
  return `business (${n})`
}

export async function generateSchemaMemory(): Promise<string> {
  console.log('-> Parsing prisma/schema.prisma...')
  const P = parsePrisma()

  console.log('-> Extracting PostgreSQL database catalog (read-only)...')
  const D = await extractDb()

  const snapshotTimestamp = new Date().toISOString()

  // 1. Process Migrations
  const appliedMigrationNames = new Set<string>(D.migTable.map((r) => String(r.name)))
  const migrationsDir = join(ROOT, 'prisma', 'migrations')
  let allPrismaMigrationDirs: string[] = []
  try {
    allPrismaMigrationDirs = readdirSync(migrationsDir).filter((d) => {
      if (d === 'manual_sql') return false
      try {
        return statSync(join(migrationsDir, d)).isDirectory()
      } catch {
        return false
      }
    })
  } catch {
    allPrismaMigrationDirs = []
  }

  const unexecutedDirs = allPrismaMigrationDirs.filter((d) => !appliedMigrationNames.has(d)).sort()
  const highestAppliedMigration =
    D.migTable.length > 0
      ? [...D.migTable].map((r) => String(r.name)).sort().reverse()[0]
      : 'none'

  // Model maps
  const modelByTableKey = new Map<string, PModel>()
  for (const m of P.models) {
    modelByTableKey.set(`${m.schema}.${m.table}`, m)
  }

  // Column maps
  const colsByTable = new Map<string, DCol[]>()
  for (const c of D.cols) {
    const k = `${c.table_schema}.${c.table_name}`
    if (!colsByTable.has(k)) colsByTable.set(k, [])
    colsByTable.get(k)!.push(c)
  }

  // Constraints: PK, Unique, Check
  const pkByTable = new Map<string, string[]>()
  const uniqByTable = new Map<string, string[]>()
  const checkByTable = new Map<string, string[]>()
  for (const c of D.cons) {
    const k = `${c.schema}.${c.table}`
    if (c.kind === 'p') {
      const m = c.def.match(/\(([^)]+)\)/)
      if (m) {
        pkByTable.set(k, m[1].split(',').map((s) => s.trim().replace(/"/g, '')))
      }
    } else if (c.kind === 'u') {
      if (!uniqByTable.has(k)) uniqByTable.set(k, [])
      uniqByTable.get(k)!.push(c.name)
    } else if (c.kind === 'c') {
      if (!checkByTable.has(k)) checkByTable.set(k, [])
      checkByTable.get(k)!.push(c.name)
    }
  }

  // Foreign keys
  const fksByTable = new Map<string, DFk[]>()
  for (const f of D.fks) {
    const k = `${f.from_schema}.${f.from_table}`
    if (!fksByTable.has(k)) fksByTable.set(k, [])
    fksByTable.get(k)!.push(f)
  }

  // Triggers
  const triggersByTable = new Map<string, string[]>()
  for (const t of D.trig) {
    const k = `${String(t.schema)}.${String(t.tbl)}`
    if (!triggersByTable.has(k)) triggersByTable.set(k, [])
    const name = String(t.name)
    if (!triggersByTable.get(k)!.includes(name)) {
      triggersByTable.get(k)!.push(name)
    }
  }

  // Views
  const viewsBySchema = new Map<string, string[]>()
  for (const v of D.vw) {
    const s = String(v.schema)
    if (!viewsBySchema.has(s)) viewsBySchema.set(s, [])
    viewsBySchema.get(s)!.push(String(v.name))
  }

  // Tables grouped by schema
  const tablesBySchema = new Map<string, string[]>()
  for (const s of D.schemas) {
    tablesBySchema.set(s, [])
  }
  for (const t of D.tables) {
    const [s, n] = t.split('.')
    if (!tablesBySchema.has(s)) tablesBySchema.set(s, [])
    tablesBySchema.get(s)!.push(n)
  }
  for (const s of tablesBySchema.keys()) {
    tablesBySchema.get(s)!.sort()
  }

  // Format schema map markdown
  const lines: string[] = []

  // Header
  lines.push('# COALRR Database Schema Map')
  lines.push('')
  lines.push(`> Authoritative Single Source of Truth (SSoT) for database topology, constraints, models, and invariants.`)
  lines.push(`> Generated automatically by \`scripts/audit/generate-schema-memory.ts\`. Strictly read-only catalog extraction.`)
  lines.push('')
  lines.push('## Snapshot Metadata')
  lines.push('')
  lines.push(`- **Snapshot Timestamp**: \`${snapshotTimestamp}\``)
  lines.push(`- **Database Name**: \`${D.db_name}\``)
  lines.push(`- **Database Version**: \`${D.db_ver}\``)
  lines.push(`- **Applied Migrations Count**: \`${D.migTable.length}\``)
  lines.push(`- **Highest Applied Migration**: \`${highestAppliedMigration}\``)
  lines.push(`- **Unexecuted Migration Files Count**: \`${unexecutedDirs.length}\` (${unexecutedDirs.join(', ') || 'none'})`)
  lines.push(`- **Total Schemas**: \`${D.schemas.length}\``)
  lines.push(`- **Total Base Tables**: \`${D.tables.length}\``)
  lines.push(`- **Total Views**: \`${D.vw.length}\``)
  lines.push(`- **Total Foreign Keys**: \`${D.fks.length}\``)
  lines.push('')

  // Schema Overview Table
  lines.push('## Schema Overview')
  lines.push('')
  lines.push('| Schema | Base Tables | Views | Total Objects | Description / Domain |')
  lines.push('|---|---|---|---|---|')
  for (const s of D.schemas.sort()) {
    const tbls = tablesBySchema.get(s) || []
    const vws = viewsBySchema.get(s) || []
    const total = tbls.length + vws.length
    lines.push(`| \`${s}\` | ${tbls.length} | ${vws.length} | ${total} | ${getSchemaDescription(s)} |`)
  }
  lines.push(`| **Total (13 Schemas)** | **${D.tables.length}** | **${D.vw.length}** | **${D.tables.length + D.vw.length}** | Complete Database Topology |`)
  lines.push('')

  // Per-Schema Sections
  lines.push('## Per-Schema Table Registry')
  lines.push('')

  for (const s of D.schemas.sort()) {
    const tbls = tablesBySchema.get(s) || []
    const vws = viewsBySchema.get(s) || []
    lines.push(`### Schema: \`${s}\` (${tbls.length} tables, ${vws.length} views)`)
    lines.push('')

    if (tbls.length === 0) {
      lines.push('_No base tables in this schema._')
      lines.push('')
    } else {
      for (const t of tbls) {
        const fullKey = `${s}.${t}`
        const pkCols = pkByTable.get(fullKey) || []
        const pkStr = pkCols.length > 0 ? pkCols.join(', ') : 'none'

        const tableFks = fksByTable.get(fullKey) || []
        const fkParts = tableFks.map((f) => `${f.from_column} -> ${f.to_schema}.${f.to_table}.${f.to_column}`)
        const fkStr = fkParts.length > 0 ? fkParts.join(', ') : 'none'

        const model = modelByTableKey.get(fullKey)
        const modelStr = model ? model.name : 'NO-MODEL'

        const count = D.rowCounts.get(fullKey) ?? null
        const rowClassStr = classifyRows(s, t, count)

        // Details: generated cols, triggers, notable constraints
        const tableCols = colsByTable.get(fullKey) || []
        const genCols = tableCols.filter((c) => c.is_generated === 'ALWAYS').map((c) => c.column_name)
        const trigs = triggersByTable.get(fullKey) || []
        const unqs = uniqByTable.get(fullKey) || []
        const chks = checkByTable.get(fullKey) || []

        const detailParts: string[] = []
        if (genCols.length > 0) detailParts.push(`generated: [${genCols.join(', ')}]`)
        if (trigs.length > 0) detailParts.push(`triggers: [${trigs.join(', ')}]`)
        if (unqs.length > 0) detailParts.push(`unique: [${unqs.slice(0, 3).join(', ')}${unqs.length > 3 ? '...' : ''}]`)
        if (chks.length > 0) detailParts.push(`check: [${chks.slice(0, 3).join(', ')}${chks.length > 3 ? '...' : ''}]`)

        const detailStr = detailParts.length > 0 ? detailParts.join('; ') : '-'

        lines.push(`- \`${fullKey}\` | PK: ${pkStr} | FKs: ${fkStr} | model: ${modelStr} | rows: ${rowClassStr} | ${detailStr}`)
      }
      lines.push('')
    }

    if (vws.length > 0) {
      lines.push(`**Views in \`${s}\`**:`)
      for (const v of vws.sort()) {
        lines.push(`- \`${s}.${v}\` [VIEW] | model: NO-MODEL | read-only database view`)
      }
      lines.push('')
    }
  }

  // Appendix A: Compact FK Map
  lines.push('## Appendix A: Compact Foreign Key Map')
  lines.push('')
  lines.push(`> Verification of the core database convention: \`Column Name (FK) == Column Name (Target PK)\`.`)
  lines.push('')
  lines.push('| Source Column | Target Column | Constraint Name | Status |')
  lines.push('|---|---|---|---|')

  let fkViolationsCount = 0
  let fkCompliantCount = 0
  let fkExceptionsCount = 0

  for (const f of D.fks.sort((a, b) => `${a.from_schema}.${a.from_table}.${a.from_column}`.localeCompare(`${b.from_schema}.${b.from_table}.${b.from_column}`))) {
    const src = `${f.from_schema}.${f.from_table}.${f.from_column}`
    const tgt = `${f.to_schema}.${f.to_table}.${f.to_column}`
    const con = f.name

    let status = 'COMPLIANT'
    if (f.from_column === f.to_column) {
      status = 'COMPLIANT'
      fkCompliantCount++
    } else if (f.to_table === 'user' && APPROVED_ACTOR_COLS.has(f.from_column)) {
      status = 'APPROVED_EXCEPTION (actor/audit column)'
      fkExceptionsCount++
    } else if (
      f.from_column === 'parent_id' ||
      (f.from_table === f.to_table && (f.from_column === 'superseded_by' || f.from_column === 'supersedes_id' || f.from_column === 'parent_return_id'))
    ) {
      status = 'APPROVED_EXCEPTION (self-referential hierarchy / versioning chain)'
      fkExceptionsCount++
    } else if (
      (f.from_column.endsWith('_state_cd') && f.to_column === 'state_cd') ||
      (f.from_table === 'plot_schedule_land_type' && f.from_column === 'sub_landt_id' && f.to_column === 'landt_id') ||
      (f.from_table === 'mutation' && f.from_column === 'ecl_owner_id' && f.to_column === 'owner_id') ||
      (f.from_table === 'mutation_share' && f.from_column === 'original_owner_id' && f.to_column === 'owner_id') ||
      (f.from_table === 'document_instance' && f.from_column === 'pdf_file_id' && f.to_column === 'file_id')
    ) {
      status = 'APPROVED_EXCEPTION (multi-role reference)'
      fkExceptionsCount++
    } else {
      status = `VIOLATION: FK column '${f.from_column}' does not match target PK '${f.to_column}'`
      fkViolationsCount++
    }

    lines.push(`| \`${src}\` | \`${tgt}\` | \`${con}\` | ${status} |`)
  }
  lines.push('')
  lines.push(`- **FK Audit Summary**: ${D.fks.length} total FKs | ${fkCompliantCount} Compliant | ${fkExceptionsCount} Approved Whitelist Exceptions | ${fkViolationsCount} Violations`)
  lines.push('')

  // Appendix B: Anomaly Appendix
  lines.push('## Appendix B: Anomaly Appendix')
  lines.push('')

  // 1. Dual-schema name collisions
  lines.push('### 1. Dual-Schema Table Name Collisions')
  const nameToSchemas = new Map<string, string[]>()
  for (const t of D.tables) {
    const [s, n] = t.split('.')
    if (!nameToSchemas.has(n)) nameToSchemas.set(n, [])
    nameToSchemas.get(n)!.push(s)
  }
  const collisions = [...nameToSchemas.entries()].filter(([, ss]) => ss.length > 1)
  if (collisions.length === 0) {
    lines.push('None detected. Zero table name collisions exist across all 13 schemas.')
  } else {
    for (const [name, ss] of collisions) {
      lines.push(`- \`${name}\` exists in multiple schemas: \`${ss.join(', ')}\``)
    }
  }
  lines.push('')

  // 2. Tables without models
  lines.push('### 2. Tables Without Prisma Models (DB-Only)')
  const tablesWithoutModels = D.tables.filter((t) => !modelByTableKey.has(t)).sort()
  if (tablesWithoutModels.length === 0) {
    lines.push('None detected. Every base table has an associated Prisma model.')
  } else {
    for (const t of tablesWithoutModels) {
      const rows = D.rowCounts.get(t) ?? 0
      lines.push(`- \`${t}\` (rows: ${rows}) — unmapped base table (e.g. migration registry, internal sequence, or manual migration)`)
    }
  }
  lines.push('')

  // 3. Models without tables
  lines.push('### 3. Models Without Tables (Prisma-Only Phantoms)')
  const dbTableSet = new Set(D.tables)
  const modelsWithoutTables = P.models.filter((m) => !dbTableSet.has(`${m.schema}.${m.table}`)).map((m) => `${m.schema}.${m.table} (model: ${m.name})`).sort()
  if (modelsWithoutTables.length === 0) {
    lines.push('None detected. Zero phantom Prisma models exist (100% of models map to physical tables).')
  } else {
    for (const m of modelsWithoutTables) {
      lines.push(`- \`${m}\` — phantom model without physical table`)
    }
  }
  lines.push('')

  // 4. Epoch vs. Timestamptz mismatches
  lines.push('### 4. Epoch vs. Timestamptz Mismatches')
  // Scan all columns in models vs db
  const epochMismatches: string[] = []
  for (const m of P.models) {
    const tableCols = colsByTable.get(`${m.schema}.${m.table}`) || []
    const colMap = new Map(tableCols.map((c) => [c.column_name, c]))
    for (const f of m.fields) {
      if (f.is_relation) continue
      const dbCol = colMap.get(f.column)
      if (!dbCol) continue
      const isPrismaBigInt = f.type === 'BigInt'
      const isPrismaDateTime = f.type === 'DateTime'
      const isDbTimestamp = dbCol.data_type.includes('timestamp') || dbCol.data_type === 'date'
      const isDbBigInt = dbCol.data_type.includes('bigint')

      if (isPrismaBigInt && isDbTimestamp) {
        epochMismatches.push(`${m.schema}.${m.table}.${f.column}: Prisma BigInt vs DB ${dbCol.data_type}`)
      } else if (isPrismaDateTime && isDbBigInt) {
        epochMismatches.push(`${m.schema}.${m.table}.${f.column}: Prisma DateTime vs DB BigInt`)
      }
    }
  }
  if (epochMismatches.length === 0) {
    lines.push('None detected. Zero cross-family mismatches between Prisma BigInt and DB timestamptz across all columns.')
  } else {
    for (const em of epochMismatches) {
      lines.push(`- \`${em}\``)
    }
  }
  lines.push('')

  // 5. PAN Hash columns
  lines.push('### 5. PAN Hash Columns (Canonical Identity — Never FK\'d)')
  lines.push('In accordance with PRD §19.2 and the Justified Complexity Register (J8), citizen PAN identities are cryptographically protected via deterministic HMAC-SHA256 derivation (`sha256(\'PAN:\' + upper(trim(pan)))`).')
  lines.push('These columns are NEVER foreign-keyed in the database catalog; identity verification and cross-project anti-duplication are enforced via indexed query lookups and application-layer cryptographic guards.')
  lines.push('')
  const panHashCols = D.cols.filter((c) => c.column_name.toLowerCase().includes('pan_hash')).sort((a, b) => `${a.table_schema}.${a.table_name}`.localeCompare(`${b.table_schema}.${b.table_name}`))
  for (const ph of panHashCols) {
    lines.push(`- \`${ph.table_schema}.${ph.table_name}.${ph.column_name}\` (${ph.data_type}) — unconstrained hashed identity column`)
  }
  lines.push('')

  // Snapshot Hash footer
  const content = lines.join('\n')
  const sha256 = createHash('sha256').update(content, 'utf8').digest('hex')
  const finalContent = `${content}\n<!-- SNAPSHOT_DESCRIPTOR_SHA256: ${sha256} -->\n`

  mkdirSync(dirname(OUT_FILE), { recursive: true })
  writeFileSync(OUT_FILE, finalContent, 'utf8')
  console.log(`-> Wrote schema memory map to: ${OUT_FILE}`)
  console.log(`-> Descriptor SHA256: ${sha256}`)

  return OUT_FILE
}

function getSchemaDescription(schema: string): string {
  const descriptions: Record<string, string> = {
    acquisition: 'Land acquisition proposals, plot schedules, land classifications, and boundary geofences',
    audit: 'Comprehensive immutable system audit trails, application logs, and activity events',
    citizen: 'Citizen public portal authentication, accounts, sessions, and digital consent records',
    claims: 'Citizen Form-I land claims, plot holdings, grievances, and statutory notifications',
    disbursement: 'Payment orders, lines, permanent Form-D ledger, and workflow freezes',
    edx: 'External data exchange with state revenue, forest departments, and lawyers',
    employment: 'Nominee pooling, statutory employment applications, and atomic appointment sequences',
    master: 'Enterprise master data, mining hierarchies, geography, rates, and checklist rules',
    paf: 'Project Affected Family (PAF) census, family structures, asset records, and cards',
    payroll: 'M4 Land compensation payrolls, payee calculation lines, and statutory awards',
    possession: 'M5 Physical land possession, Form-IV certificates, surveyor field tracking',
    public: 'Core enterprise users, roles, permissions, workflow state machines, and document engine',
    rnr: 'M7 Rehabilitation & Resettlement (R&R) payrolls, benefits, and statutory allowances',
  }
  return descriptions[schema] || 'Enterprise domain module'
}

if (process.argv[1]?.endsWith('generate-schema-memory.ts') || process.argv[1]?.endsWith('generate-schema-memory.js')) {
  generateSchemaMemory()
    .then(async () => {
      await db.$disconnect()
      process.exit(0)
    })
    .catch(async (e) => {
      console.error('generate-schema-memory FAILED:', e)
      try {
        await db.$disconnect()
      } catch {
        /* noop */
      }
      process.exit(1)
    })
}
