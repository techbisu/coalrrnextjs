/**
 * tests/unit/memory/schema-memory-fresh.test.ts
 *
 * Verifies that the Agent Memory System is structural, consistent, and fresh:
 * 1. Structural Parse:
 *    - Schema map header metadata matches body counts.
 *    - Schema overview table sums match total tables (133) and views (9).
 *    - Per-schema table registry entries are structurally complete.
 *    - Appendix A Compact FK Map parses every FK and verifies the naming identity rule.
 *    - Appendix B Anomaly sections are present.
 * 2. Freshness & Cryptographic Integrity:
 *    - Hashes snapshot descriptor and verifies SHA256 checksum.
 *    - Integration variant (gated by DB connection) verifies live database catalog matches snapshot.
 * 3. Invariants & Decisions Registries:
 *    - business-rules.md contains BR-1 through BR-20 with HOLDS status and date stamps.
 *    - decisions.md contains DEC-1 through DEC-6 with ratified status.
 */
import 'dotenv/config'
import { describe, it, expect } from 'vitest'
import { readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'

const ROOT = process.cwd()
const SCHEMA_MAP_FILE = join(ROOT, '.agent-memory', 'schema-map.md')
const BUSINESS_RULES_FILE = join(ROOT, '.agent-memory', 'business-rules.md')
const DECISIONS_FILE = join(ROOT, '.agent-memory', 'decisions.md')

const HAS_DB =
  !!process.env.DATABASE_URL &&
  !process.env.DATABASE_URL.includes('@localhost') &&
  !process.env.DATABASE_URL.startsWith('postgresql://test:')

describe('Agent Memory System — Schema Map Structural Invariants', () => {
  it('schema-map.md exists and is non-empty', () => {
    expect(existsSync(SCHEMA_MAP_FILE), 'schema-map.md must exist in .agent-memory/').toBe(true)
    const raw = readFileSync(SCHEMA_MAP_FILE, 'utf8')
    expect(raw.length).toBeGreaterThan(1000)
  })

  it('header metadata parses cleanly and matches body object counts', () => {
    const raw = readFileSync(SCHEMA_MAP_FILE, 'utf8')

    // Parse header fields
    const appliedMatch = raw.match(/- \*\*Applied Migrations Count\*\*:\s*`(\d+)`/)
    const unexecMatch = raw.match(/- \*\*Unexecuted Migration Files Count\*\*:\s*`(\d+)`/)
    const schemasMatch = raw.match(/- \*\*Total Schemas\*\*:\s*`(\d+)`/)
    const tablesMatch = raw.match(/- \*\*Total Base Tables\*\*:\s*`(\d+)`/)
    const viewsMatch = raw.match(/- \*\*Total Views\*\*:\s*`(\d+)`/)
    const fksMatch = raw.match(/- \*\*Total Foreign Keys\*\*:\s*`(\d+)`/)
    const highestAppliedMatch = raw.match(/- \*\*Highest Applied Migration\*\*:\s*`([^`]+)`/)

    expect(appliedMatch, 'Applied migrations count must be documented in header').not.toBeNull()
    expect(unexecMatch, 'Unexecuted migrations count must be documented in header').not.toBeNull()
    expect(schemasMatch, 'Total schemas must be documented in header').not.toBeNull()
    expect(tablesMatch, 'Total base tables must be documented in header').not.toBeNull()
    expect(viewsMatch, 'Total views must be documented in header').not.toBeNull()
    expect(fksMatch, 'Total FKs must be documented in header').not.toBeNull()
    expect(highestAppliedMatch, 'Highest applied migration must be documented').not.toBeNull()

    const headerApplied = parseInt(appliedMatch![1], 10)
    const headerUnexec = parseInt(unexecMatch![1], 10)
    const headerSchemas = parseInt(schemasMatch![1], 10)
    const headerTables = parseInt(tablesMatch![1], 10)
    const headerViews = parseInt(viewsMatch![1], 10)
    const headerFks = parseInt(fksMatch![1], 10)

    expect(headerSchemas).toBe(13)
    expect(headerTables).toBe(133)
    expect(headerViews).toBe(8)
    expect(headerFks).toBe(106)
    expect(headerApplied).toBe(57)
    expect(headerUnexec).toBe(4)

    // Count per-table entries in Per-Schema Table Registry
    // Pattern: `- \`schema.table\` | PK: ... | FKs: ... | model: ... | rows: ... | ...`
    const tableEntryRegex = /^- `([a-z_]+)\.([a-z0-9_]+)` \| PK:\s*([^|]+) \| FKs:\s*([^|]+) \| model:\s*([^|]+) \| rows:\s*([a-z]+ \(\d+\)) \| (.*)$/gm
    const entries = [...raw.matchAll(tableEntryRegex)]
    expect(entries.length, 'Count of table entries in body must exactly match header table count').toBe(headerTables)

    // Verify all 13 schemas are represented in entries
    const foundSchemas = new Set(entries.map((m) => m[1]))
    expect(foundSchemas.size).toBe(headerSchemas)

    // Verify every table has valid attributes
    for (const entry of entries) {
      const [, schema, table, pk, fks, model, rows] = entry
      expect(schema.length).toBeGreaterThan(0)
      expect(table.length).toBeGreaterThan(0)
      expect(pk.length).toBeGreaterThan(0)
      expect(fks.length).toBeGreaterThan(0)
      expect(model.length).toBeGreaterThan(0)
      expect(rows).toMatch(/^(empty|config|business) \(\d+\)$/)
    }
  })

  it('schema overview table sums match documented totals', () => {
    const raw = readFileSync(SCHEMA_MAP_FILE, 'utf8')
    const overviewSection = raw.match(/## Schema Overview[\s\S]*?(?=## Per-Schema Table Registry)/)
    expect(overviewSection).not.toBeNull()

    const rowRegex = /\|\s*`([a-z_]+)`\s*\|\s*(\d+)\s*\|\s*(\d+)\s*\|\s*(\d+)\s*\|/g
    const rows = [...overviewSection![0].matchAll(rowRegex)]
    expect(rows.length).toBe(13)

    let sumTables = 0
    let sumViews = 0
    for (const r of rows) {
      const tbls = parseInt(r[2], 10)
      const vws = parseInt(r[3], 10)
      const total = parseInt(r[4], 10)
      expect(tbls + vws).toBe(total)
      sumTables += tbls
      sumViews += vws
    }

    expect(sumTables).toBe(133)
    expect(sumViews).toBe(8)
  })

  it('appendix A compact FK map parses every FK and verifies naming identity check', () => {
    const raw = readFileSync(SCHEMA_MAP_FILE, 'utf8')
    const fkSection = raw.match(/## Appendix A: Compact Foreign Key Map[\s\S]*?(?=## Appendix B: Anomaly Appendix)/)
    expect(fkSection).not.toBeNull()

    // Table rows: | `source.table.col` | `target.table.col` | `conname` | STATUS |
    const fkRowRegex = /\|\s*`([a-z_]+\.[a-z0-9_]+\.[a-z0-9_]+)`\s*\|\s*`([a-z_]+\.[a-z0-9_]+\.[a-z0-9_]+)`\s*\|\s*`([^`]+)`\s*\|\s*([^|]+)\s*\|/g
    const fkRows = [...fkSection![0].matchAll(fkRowRegex)]
    expect(fkRows.length).toBe(106)

    for (const row of fkRows) {
      const [, src, tgt, , status] = row
      const srcCol = src.split('.')[2]
      const tgtCol = tgt.split('.')[2]

      if (srcCol === tgtCol) {
        expect(status.trim()).toBe('COMPLIANT')
      } else {
        expect(status.trim()).toMatch(/^(APPROVED_EXCEPTION|VIOLATION)/)
      }
    }
  })

  it('appendix B anomaly appendix contains all 5 mandatory sections', () => {
    const raw = readFileSync(SCHEMA_MAP_FILE, 'utf8')
    const anomalySection = raw.match(/## Appendix B: Anomaly Appendix[\s\S]*$/)
    expect(anomalySection).not.toBeNull()

    const sectionText = anomalySection![0]
    expect(sectionText).toContain('### 1. Dual-Schema Table Name Collisions')
    expect(sectionText).toContain('### 2. Tables Without Prisma Models (DB-Only)')
    expect(sectionText).toContain('### 3. Models Without Tables (Prisma-Only Phantoms)')
    expect(sectionText).toContain('### 4. Epoch vs. Timestamptz Mismatches')
    expect(sectionText).toContain("### 5. PAN Hash Columns (Canonical Identity — Never FK'd)")

    // Invariants holding in current catalog:
    expect(sectionText).toContain('Zero table name collisions exist across all 13 schemas')
    expect(sectionText).toContain('Zero phantom Prisma models exist')
    expect(sectionText).toContain('Zero cross-family mismatches between Prisma BigInt and DB timestamptz')
    expect(sectionText).toContain('master.land_owner.pan_hash')
    expect(sectionText).toContain('citizen.account.pan_hash')
  })
})

describe('Agent Memory System — Cryptographic Freshness & Live DB Invariants', () => {
  it('schema-map.md cryptographic descriptor SHA256 checksum matches content', () => {
    const raw = readFileSync(SCHEMA_MAP_FILE, 'utf8')
    const shaMatch = raw.match(/<!-- SNAPSHOT_DESCRIPTOR_SHA256:\s*([a-f0-9]{64})\s*-->/)
    expect(shaMatch, 'Snapshot descriptor must contain SHA256 checksum in HTML comment footer').not.toBeNull()

    const recordedHash = shaMatch![1]
    const contentNormalized = raw.replace(/\r\n/g, '\n')
    const contentWithoutFooter = contentNormalized.replace(/\n<!-- SNAPSHOT_DESCRIPTOR_SHA256:[^\n]+-->\n?$/, '')
    const computedHash = createHash('sha256').update(contentWithoutFooter, 'utf8').digest('hex')

    expect(computedHash).toBe(recordedHash)
  })

  it.skipIf(!HAS_DB)('live database catalog matches committed snapshot totals (live twin)', async () => {
    const { createRawPrismaClient } = await import('@/lib/prisma-client')
    const client = createRawPrismaClient()
    try {
      // Live Base Tables count
      const tableCountRes = await client.$queryRawUnsafe<{ c: bigint }[]>(
        `SELECT count(*)::bigint AS c FROM information_schema.tables WHERE table_type='BASE TABLE' AND table_schema NOT IN ('pg_catalog','information_schema')`
      )
      const liveTables = Number(tableCountRes[0].c)
      expect(liveTables).toBe(133)

      // Live Views count
      const viewCountRes = await client.$queryRawUnsafe<{ c: bigint }[]>(
        `SELECT count(*)::bigint AS c FROM pg_views WHERE schemaname NOT IN ('pg_catalog','information_schema')`
      )
      const liveViews = Number(viewCountRes[0].c)
      expect(liveViews).toBe(8)

      // Live Foreign Keys count
      const fkCountRes = await client.$queryRawUnsafe<{ c: bigint }[]>(
        `SELECT count(*)::bigint AS c FROM pg_constraint WHERE contype='f'`
      )
      const liveFks = Number(fkCountRes[0].c)
      expect(liveFks).toBe(106)

      // Live Applied Migrations count
      const migCountRes = await client.$queryRawUnsafe<{ c: bigint }[]>(
        `SELECT count(*)::bigint AS c FROM _prisma_migrations`
      )
      const liveMigs = Number(migCountRes[0].c)
      expect(liveMigs).toBe(57)
    } finally {
      await client.$disconnect()
    }
  })
})

describe('Agent Memory System — Business Rules & Decisions Registries', () => {
  it('business-rules.md contains all 20 active business rules (BR-1 to BR-20) with HOLDS status', () => {
    expect(existsSync(BUSINESS_RULES_FILE), 'business-rules.md must exist in .agent-memory/').toBe(true)
    const raw = readFileSync(BUSINESS_RULES_FILE, 'utf8')

    for (let i = 1; i <= 20; i++) {
      const ruleKey = `BR-${i}`
      expect(raw, `${ruleKey} must be present in business-rules.md`).toContain(`### ${ruleKey}:`)
      const ruleSection = raw.slice(raw.indexOf(`### ${ruleKey}:`))
      const endIdx = ruleSection.indexOf('---', 1)
      const sectionContent = endIdx > 0 ? ruleSection.slice(0, endIdx) : ruleSection

      expect(sectionContent, `${ruleKey} must document Verification Status`).toContain('**Verification Status**: **HOLDS**')
      expect(sectionContent, `${ruleKey} must cite Code & Catalog Evidence`).toContain('**Code & Catalog Evidence**:')
      expect(sectionContent, `${ruleKey} must record date stamp`).toMatch(/\d{4}-\d{2}-\d{2}/)
    }
  })

  it('decisions.md contains all 6 architectural decisions (DEC-1 to DEC-6) with ratified status', () => {
    expect(existsSync(DECISIONS_FILE), 'decisions.md must exist in .agent-memory/').toBe(true)
    const raw = readFileSync(DECISIONS_FILE, 'utf8')

    for (let i = 1; i <= 6; i++) {
      const decKey = `DEC-${i}`
      expect(raw, `${decKey} must be present in decisions.md`).toContain(`### ${decKey}:`)
      const decSection = raw.slice(raw.indexOf(`### ${decKey}:`))
      const endIdx = decSection.indexOf('---', 1)
      const sectionContent = endIdx > 0 ? decSection.slice(0, endIdx) : decSection

      expect(sectionContent, `${decKey} must be AFFIRMED & BINDING`).toContain('**AFFIRMED & BINDING**')
      expect(sectionContent, `${decKey} must document Context`).toContain('**Context**:')
      expect(sectionContent, `${decKey} must document Decision`).toContain('**Decision**:')
      expect(sectionContent, `${decKey} must document Consequences`).toContain('**Consequences**:')
    }
  })
})
