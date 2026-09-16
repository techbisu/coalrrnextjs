/**
 * db-audit: census-code-refs.ts  —  READ-ONLY
 *
 * For every Prisma model (and its mapped table), counts application-code
 * references across src/, prisma/seed/, tests/:
 *   - typed model access      db.<model>.
 *   - cast table access       (db as any).<table>.
 *   - repositories / use-cases / api routes / tests / seeds touching the entity
 * Also runs a per-column usage census for the CRITICAL_TABLES set.
 *
 * Usage: bun scripts/db-audit/census-code-refs.ts
 * Output: scripts/db-audit/out/code-refs.json
 */
import { readFileSync, writeFileSync, mkdirSync, readdirSync, statSync } from 'node:fs'
import { join, dirname, relative } from 'node:path'

// Run from project root: bun scripts/db-audit/census-code-refs.ts
const ROOT = process.cwd()
const OUT = join(ROOT, 'scripts', 'db-audit', 'out', 'code-refs.json')

type FileRec = { path: string; content: string; lines: string[] }

const SKIP_DIRS = new Set([
  'node_modules', '.next', '.git', '.kilo', '.freebuff', '.v3code', '.context-bridge',
  'dist', 'build', 'out', 'uploads', '.vscode', '.agents', 'coverage', 'design-system', 'public',
])
const CODE_EXT = new Set(['.ts', '.tsx'])

function walk(dir: string, acc: FileRec[] = []): FileRec[] {
  let entries: string[]
  try { entries = readdirSync(dir) } catch { return acc }
  for (const e of entries) {
    if (SKIP_DIRS.has(e)) continue
    const p = join(dir, e)
    let st: import('node:fs').Stats
    try { st = statSync(p) } catch { continue }
    if (st.isDirectory()) walk(p, acc)
    else if (CODE_EXT.has(e.slice(e.lastIndexOf('.')))) {
      try {
        const content = readFileSync(p, 'utf8')
        acc.push({ path: relative(ROOT, p).replace(/\\/g, '/'), content, lines: content.split(/\r?\n/) })
      } catch { /* skip unreadable */ }
    }
  }
  return acc
}

const files = [
  ...walk(join(ROOT, 'src')),
  ...walk(join(ROOT, 'prisma', 'seed')),
  ...walk(join(ROOT, 'tests')),
]
console.log(`indexed ${files.length} code files`)

const prismaState = JSON.parse(readFileSync(join(ROOT, 'scripts', 'db-audit', 'out', 'prisma-state.json'), 'utf8'))
const dbState = JSON.parse(readFileSync(join(ROOT, 'scripts', 'db-audit', 'out', 'db-state.json'), 'utf8'))

function countMatches(re: RegExp): { count: number; files: Set<string>; samples: string[] } {
  let count = 0
  const fileSet = new Set<string>()
  const samples: string[] = []
  for (const f of files) {
    const m = f.content.match(re)
    if (m) {
      count += m.length
      fileSet.add(f.path)
      if (samples.length < 3) {
        const idx = f.content.search(re)
        const lineNo = f.content.slice(0, idx).split('\n').length
        samples.push(`${f.path}:${lineNo}`)
      }
    }
  }
  return { count, files: fileSet, samples }
}

function pathMatches(needle: string): string[] {
  const n = needle.toLowerCase()
  return files.filter((f) => f.path.toLowerCase().includes(n)).map((f) => f.path)
}

function contentMentions(needle: string, scope?: string): string[] {
  const re = new RegExp(`\\b${needle}\\b`)
  return files.filter((f) => (!scope || f.path.startsWith(scope)) && re.test(f.content)).map((f) => f.path)
}

// ---------- per-model census ----------
const perModel = prismaState.models.map((m: any) => {
  const typed = countMatches(new RegExp(`\\b(?:db|tx|this\\.db|this\\.prisma|prisma)\\.${m.name}\\s*\\.`))
  const txOnly = countMatches(new RegExp(`\\btx\\.${m.name}\\s*\\.`))
  const casted = countMatches(new RegExp(`\\(db as any\\)\\s*\\.?${m.table}\\s*\\.`))
  const anyDbCast = countMatches(new RegExp(`\\bdb as any\\b[^;]{0,80}\\b${m.table}\\b`))
  // wrong-case accessor detection (e.g. db.project when model is Project)
  const lower = m.name.toLowerCase()
  const wrongCase = lower !== m.name
    ? countMatches(new RegExp(`\\b(?:db|tx|this\\.db|this\\.prisma|prisma)\\.${lower}\\s*\\.`))
    : { count: 0, files: new Set<string>(), samples: [] as string[] }
  const repoCandidates = pathMatches(`${m.table}Repository`)
    .concat(pathMatches(`${m.name.replace(/^./, (c) => c.toLowerCase())}Repository`))
  const useCases = pathMatches(`${m.table}`)
  const routes = pathMatches(m.table)
    .filter((p) => p.includes('/api/') || p.includes('\\api\\'))
  return {
    model: m.name,
    table: m.table,
    schema: m.schema,
    typed_refs: typed.count,
    tx_refs: txOnly.count,
    cast_refs: casted.count,
    any_cast_loose: anyDbCast.count,
    wrong_case_accessor: wrongCase.count > 0 ? { count: wrongCase.count, samples: wrongCase.samples } : null,
    repo_files: [...new Set(repoCandidates)],
    use_case_files: useCases.filter((p) => p.includes('use-case') || p.includes('usecase') || p.includes('use_cases')),
    api_route_files: routes,
    test_files: contentMentions(m.table, 'tests'),
    seed_files: contentMentions(m.name, 'prisma/seed'),
    samples: { typed: typed.samples, cast: casted.samples },
  }
})

// ---------- deep column census ----------
const CRITICAL_TABLES = [
  'employment.nominee_pool',
  'employment.nominee_pool_contribution',
  'claims.share_register',
  'claims.form_i_claim',
  'disbursement.order',
  'disbursement.order_line',
  'disbursement.entitlement_ledger',
  'public.compensation_payroll',
  'public.compensation_payroll_line',
  'paf.paf_family',
  'paf.paf_asset',
  'public.bank_account',
  'claims.grievance',
  'public.grievance',
]

const colOf = new Map<string, string[]>()
for (const c of dbState.columns) {
  const k = `${c.table_schema}.${c.table_name}`
  if (!colOf.has(k)) colOf.set(k, [])
  colOf.get(k)!.push(c.column_name)
}

const srcFiles = files.filter((f) => f.path.startsWith('src/'))
const seedFiles = files.filter((f) => f.path.startsWith('prisma/seed/'))

const perColumn = CRITICAL_TABLES.map((t) => {
  const cols = colOf.get(t) ?? []
  return {
    table: t,
    columns: cols.map((col) => {
      const re = new RegExp(`\\b${col}\\b`)
      let total = 0, repo = 0, nonRepo = 0, writes = 0
      const sample: string[] = []
      for (const f of srcFiles) {
        const hits = f.content.match(new RegExp(re, 'g'))
        if (hits) {
          total += hits.length
          const isRepo = /persistence|repositor/i.test(f.path)
          if (isRepo) repo += hits.length; else nonRepo += hits.length
          if (/(create|update|upsert)\s*\(/.test(f.content.slice(Math.max(0, f.content.indexOf(col) - 200), f.content.indexOf(col) + 200)))
            writes += hits.length
          if (sample.length < 4) {
            const idx = f.content.search(re)
            const lineNo = f.content.slice(0, idx).split('\n').length
            sample.push(`${f.path}:${lineNo}`)
          }
        }
      }
      let seed = 0
      for (const f of seedFiles) {
        const hits = f.content.match(new RegExp(re, 'g'))
        if (hits) seed += hits.length
      }
      return { column: col, total, repo_refs: repo, nonrepo_refs: nonRepo, seed_refs: seed, samples: sample }
    }),
  }
})

// ---------- raw SQL inventory (for Category C) ----------
const rawSql: { file: string; line: number; kind: string; snippet: string }[] = []
for (const f of files) {
  if (!f.path.startsWith('src/')) continue
  f.lines.forEach((ln, i) => {
    const kind = ln.includes('$queryRawUnsafe') || ln.includes('$executeRawUnsafe')
      ? 'unsafe'
      : ln.includes('$queryRaw') ? 'queryRaw'
      : ln.includes('$executeRaw') ? 'executeRaw'
      : null
    if (kind) rawSql.push({ file: f.path, line: i + 1, kind, snippet: ln.trim().slice(0, 160) })
  })
}

const out = { generated_at: new Date().toISOString(), files_indexed: files.length, perModel, perColumn, rawSql }
mkdirSync(dirname(OUT), { recursive: true })
writeFileSync(OUT, JSON.stringify(out, null, 2))
console.log(`✔ wrote ${OUT}`)
console.log(`  models=${perModel.length} criticalTables=${perColumn.length} rawSqlSites=${rawSql.length}`)
const zero = perModel.filter((m: any) => m.typed_refs === 0 && m.cast_refs === 0 && !m.wrong_case_accessor)
const caseBugs = perModel.filter((m: any) => m.wrong_case_accessor)
console.log(`  wrong-case accessor bugs: ${caseBugs.length}`)
caseBugs.forEach((m: any) => console.log(`   - model ${m.model} accessed as .${m.model.toLowerCase()}. -> ${m.wrong_case_accessor.samples.join(', ')}`))
console.log(`  models with ZERO code refs: ${zero.length}`)
zero.forEach((m: any) => console.log(`   - ${m.schema}.${m.table} (${m.model})`))
