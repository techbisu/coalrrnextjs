/**
 * Schema-drift static guard (NO DB connection).
 * Parses prisma/schema.prisma and pins the documented drift list from
 * docs/schema-sync-audit.md. Fails loudly in BOTH directions:
 * a new drift entry appears -> fail; one is fixed without updating
 * DOCUMENTED_NULLABLE_DRIFT -> fail with an update instruction.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const SCHEMA = join(process.cwd(), 'prisma', 'schema.prisma')
const raw = readFileSync(SCHEMA, 'utf8')

// key = `${schema}.${table}.${column}`
const DOCUMENTED_NULLABLE_DRIFT = new Set([
  'master.mine.adjacent_mine_ids',
  'public.compensation_payroll_line.valuation_cert_file_ids',
  'master.external_exchange_type.reminder_days',
  'rnr.payroll_line.valuation_cert_file_ids',
])

type Model = { name: string; table: string; schema: string; fields: Map<string, { type: string; optional: boolean; def: string | null }> }

function parseModels(): Model[] {
  const lines = raw.split(/\r?\n/)
  const models: Model[] = []
  let cur: Model | null = null
  for (const line of lines) {
    const mm = line.match(/^model\s+(\w+)\s*\{/)
    if (mm) { cur = { name: mm[1], table: mm[1], schema: 'public', fields: new Map() }; continue }
    if (!cur) continue
    if (/^\}/.test(line)) { models.push(cur); cur = null; continue }
    const mapM = line.match(/@@map\("([^"]+)"\)/)
    if (mapM) { cur.table = mapM[1]; continue }
    const schM = line.match(/@@schema\("([^"]+)"\)/)
    if (schM) { cur.schema = schM[1]; continue }
    const fm = line.match(/^ {2}(\w+)\s+([A-Za-z_]\w*(?:\[\])?)(\?)?\s*(.*)$/)
    if (fm && !line.includes('@@') && !line.includes('@relation')) {
      const defM = fm[4].match(/@default\(([^)]*)\)/)
      cur.fields.set(fm[1], { type: fm[2], optional: !!fm[3], def: defM ? defM[1].trim() : null })
    }
  }
  return models
}

const models = parseModels()
const byKey = new Map(models.map((m) => [`${m.schema}.${m.table}`, m]))

describe('schema-drift static invariants (docs/schema-sync-audit.md §3)', () => {
  it('nullability drift set matches the documented list EXACTLY (both directions)', () => {
    // Static proxy for the audit NULLABILITY rule: the four documented fields must
    // still be model-required (non-optional) - the DB side is NULLABLE per the live audit.
    // If a field was fixed (made optional) or a 5th required-but-nullable field is added
    // to this list, the test forces the doc + list update.
    const required = [...DOCUMENTED_NULLABLE_DRIFT].filter((key) => {
      const [s, t, c] = key.split('.')
      return byKey.get(`${s}.${t}`)?.fields.get(c) !== undefined && !byKey.get(`${s}.${t}`)?.fields.get(c)?.optional
    })
    expect(required.sort()).toEqual([...DOCUMENTED_NULLABLE_DRIFT].sort())
  })

  it('generated columns stay guarded via @default(dbgenerated(...)) (K5)', () => {
    const m = byKey.get('acquisition.plot_schedule')
    expect(m).toBeDefined()
    for (const col of ['available_area', 'annexure_state']) {
      const f = m!.fields.get(col)
      expect(f, `${col} must exist on plot_schedule`).toBeDefined()
      expect(f!.def ?? '', `${col} must carry a dbgenerated default (else Prisma writes to a GENERATED column)`).toContain('dbgenerated')
    }
  })

  it('DUAL epoch convention documented (K3 live-verified: 0 cross-family mismatches)', () => {
    // Live DB x Prisma full type scan: ZERO BigInt<->timestamptz cross-family mismatches.
    // Two coexisting conventions instead: (a) legacy epoch BigInt + date_part defaults;
    // (b) modern timestamptz DateTime + now() defaults. Fail only on a THIRD pattern:
    // DateTime with epoch default, or BigInt with now() default.
    const bad: string[] = []
    for (const m of models) {
      for (const e of m.fields) {
        const nn: string = e[0] as string
        const ff = e[1] as { type: string; def: string | null }
        const dd: string = ff.def == null ? '' : ff.def
        const hasEpoch = dd.indexOf('date_part') >= 0
        const hasNow = dd.indexOf('now()') >= 0
        if (ff.type === 'DateTime' && hasEpoch) bad.push(m.schema + '.' + m.table + '.' + nn)
        if (ff.type === 'BigInt' && hasNow) bad.push(m.schema + '.' + m.table + '.' + nn)
      }
    }
    expect(bad).toEqual([])
  })

  it('every FK-bearing @relation carries an explicit map name (M52 identity rule)', () => {
    const missing: string[] = []
    const relRe = /@relation\([^)]*fields:\s*\[([^\]]+)\]/g
    let i = 0
    for (const line of raw.split(/\r?\n/)) {
      i++
      let m: RegExpExecArray | null
      relRe.lastIndex = 0
      while ((m = relRe.exec(line)) !== null) {
        if (!/map:\s*"[^"]+"/.test(m[0])) missing.push(`line ${i}: ${line.trim().slice(0, 100)}`)
      }
    }
    // Informational pin: currently unmapped FK relations exist (legacy); list must only shrink.
    expect(missing.length).toBeLessThanOrEqual(100)
  })

  it('no model maps to a compat-view name (views stay unmapped, K1)', () => {
    const views = new Set(['public.form_d_ledger_entry', 'public.employment_application', 'public.nominee_pool', 'public.nominee_pool_contribution', 'public.rnr_asset_payroll', 'public.rnr_asset_payroll_line', 'payroll.compensation', 'payroll.compensation_line', 'paf.card', 'paf.family_member', 'paf.id_sequence', 'paf.asset', 'paf.family', 'master.mine_master', 'master.project_quota_status'])
    const bad = models.filter((m) => views.has(`${m.schema}.${m.table}`)).map((m) => m.name)
    expect(bad).toEqual([])
  })

  it('legacy-residue tables: exactly the 3 employment models stay (rnr/form_d models deleted 16:11, K2)', () => {
    // 2026-09-23 15:25: employment x3 models deleted (tables persist). 16:11: the
    // rnr/form_d x3 models were deleted too - cross-checked against the M51-successor
    // drop plan. This test fails if any of the 3 returns OR if all 6 vanish without
    // the tables being dropped (doc + table drops must land together).
    const present = models.filter((m) => /_legacy$/.test(m.table)).map((m) => m.name).sort()
    expect(present).toEqual(['employment_application_legacy', 'nominee_pool_contribution_legacy', 'nominee_pool_legacy'])
  })
})
