/**
 * tests/unit/migrations/migration-status-gate.test.ts
 *
 * CI gate: cross-checks db/migrations/README.md numbering-registry statuses
 * against read-only probes into the live PostgreSQL catalog.
 *
 * For every migration with a registered probe:
 *   - If README says ✅ APPLIED → the probe MUST find the migration's effects in the DB.
 *   - If README says ⏳ pending  → the probe MUST find the migration's effects absent from the DB.
 *
 * All probes are SELECT / information_schema / pg_catalog only — no writes.
 * Structural tests (registry parsing, M-number existence) always run.
 * Live DB tests are skipped when DATABASE_URL is not a production-like endpoint
 * (matching tests/unit/memory/schema-memory-fresh.test.ts convention).
 */

import 'dotenv/config'
import { describe, it, expect } from 'vitest'
import { readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { createRawPrismaClient } from '@/lib/prisma-client'
import type { PrismaClient } from '@/lib/generated/prisma/client'

const ROOT = process.cwd()
const REGISTRY_FILE = join(ROOT, 'db', 'migrations', 'README.md')
const MIGRATIONS_DIR = join(ROOT, 'db', 'migrations')

// ── DB Presence Detection ────────────────────────────────────────────────
// Mirror the schema-memory-fresh.test.ts convention: only run live probes
// against a real remote DB, not a local test/dev instance.
const HAS_DB =
  !!process.env.DATABASE_URL &&
  !process.env.DATABASE_URL.includes('@localhost') &&
  !process.env.DATABASE_URL.includes('@127.0.0.1') &&
  !process.env.DATABASE_URL.startsWith('postgresql://test:')

// ── Registry Types ────────────────────────────────────────────────────────

type RegStatus = 'applied' | 'pending' | 'withdrawn' | 'superseded' | 'unrecognized'

interface RegistryEntry {
  m: string        // e.g. "M56", "M43b", "M32_FINAL"
  file: string     // e.g. "M56_workflow_task_hygiene_and_terminal_states.sql"
  status: RegStatus
  raw: string      // raw status column text (truncated)
  module: string
}

interface ProbeResult {
  applied: boolean  // true if the migration's DB effects are present
  detail: string    // human-readable evidence
}

interface MigrationProbe {
  m: string
  description: string
  /** What status the README should say (used in structural assertion) */
  registryExpected: Exclude<RegStatus, 'unrecognized'>
  probe: (client: PrismaClient) => Promise<ProbeResult>
}

// ── Status Classification ─────────────────────────────────────────────────

/**
 * Simplify the free-form README status column into a canonical enum.
 * Checks the leading emoji or the first word to avoid matching inline
 * warnings (e.g. M54 has an inline ⚠️ but starts with 🔧 = applied).
 */
function simplifyStatus(text: string): RegStatus {
  const t = text.trim()
  // Check leading emoji first (most precise)
  if (/^✅/.test(t)) return 'applied'
  if (/^🔧/.test(t)) return 'applied'      // Fix migration — executed
  if (/^⏳/.test(t)) return 'pending'
  if (/^❌/.test(t)) return 'withdrawn'
  if (/^⚠️/.test(t) && /SUPERSEDED/.test(t.slice(0, 30))) return 'superseded'
  // Fall back to leading word (M43–M49 just say "applied")
  if (/^applied\b/i.test(t)) return 'applied'
  return 'unrecognized'
}

// ── Registry Parser ────────────────────────────────────────────────────────

/**
 * Parse the "Numbering registry (authoritative)" table from db/migrations/README.md.
 * Returns one entry per table row, with statuses simplified to canonical values.
 */
function parseRegistry(): RegistryEntry[] {
  const raw = readFileSync(REGISTRY_FILE, 'utf8')
  const sectionStart = raw.indexOf('## Numbering registry (authoritative)')
  if (sectionStart === -1) {
    throw new Error('Could not find "Numbering registry (authoritative)" section in README')
  }
  const sectionText = raw.slice(sectionStart)
  const entries: RegistryEntry[] = []

  for (const line of sectionText.split('\n')) {
    const trimmed = line.trim()
    // Skip non-table lines and separator rows
    if (!trimmed.startsWith('|') || trimmed.includes('---') || trimmed === '|') continue

    const cols = trimmed.split('|')
    // Expected: ['', MXX, file, ...status..., module, '']
    if (cols.length < 5) continue

    const mNum = cols[1].trim()
    if (!/^M\d+[A-Z_]*$/.test(mNum)) continue

    const file = cols[2].trim()
    const module = cols[cols.length - 2].trim()
    // Status text may contain `|` inside backticks — join middle columns just in case
    const statusText = cols.slice(3, -2).join('|').trim()

    entries.push({
      m: mNum,
      file,
      status: simplifyStatus(statusText),
      raw: statusText.slice(0, 120), // truncate for readability
      module,
    })
  }
  return entries
}

// ── DB Probe Helpers ───────────────────────────────────────────────────────

/**
 * Run a raw SQL SELECT and return the first row's first column as a number.
 * Returns 0 if the query returns no rows or the value is NULL.
 */
const countRows = async (client: PrismaClient, sql: string): Promise<number> => {
  const res = await client.$queryRawUnsafe<{ n: number | bigint }[]>(sql)
  return Number(res[0]?.n ?? 0)
}

/**
 * Run a raw SQL boolean expression and return the first row's `exists` column.
 */
const checkExists = async (client: PrismaClient, sql: string): Promise<boolean> => {
  const res = await client.$queryRawUnsafe<{ exists: boolean }[]>(sql)
  return Boolean(res[0]?.exists)
}

/**
 * Wrap a probe so that DB errors (e.g. missing tables after a DROP) are reported
 * as a failed probe rather than crashing the test suite.
 */
const safeProbe = async (
  client: PrismaClient,
  fn: (client: PrismaClient) => Promise<ProbeResult>
): Promise<ProbeResult> => {
  try {
    return await fn(client)
  } catch (e) {
    return {
      applied: false,
      detail: `PROBE ERROR: ${e instanceof Error ? e.message : String(e)}`,
    }
  }
}

// ── Migration Probe Table ──────────────────────────────────────────────────
//
// Only M-numbers present in the numbering registry are listed here.
// Each probe returns applied=true when the migration's DB effects are present.
// The live DB test compares this against the README registry status and asserts
// a match.

const PROBES: MigrationProbe[] = [
  // ── M50: cross-schema foreign keys ──
  {
    m: 'M50',
    description: 'fk_nominee_pool_owner + fk_order_line_share_reg FKs',
    registryExpected: 'applied',
    probe: async (c) => {
      const n = await countRows(
        c,
        `SELECT count(*) AS n FROM pg_constraint
         WHERE contype='f' AND conname IN ('fk_nominee_pool_owner','fk_order_line_share_reg')`
      )
      return {
        applied: n >= 2,
        detail: `${n} of 2 cross-schema FK constraints present`,
      }
    },
  },

  // ── M53: plot_schedule cleanup + generated columns ──
  {
    m: 'M53',
    description: 'generated cols, annexure_result drop, triggers gone',
    registryExpected: 'applied',
    probe: async (c) => {
      const sql = `
        SELECT
          EXISTS(SELECT 1 FROM information_schema.columns
            WHERE table_schema='acquisition' AND table_name='plot_schedule'
              AND column_name='available_area' AND is_generated='ALWAYS') AS avail_gen,
          EXISTS(SELECT 1 FROM information_schema.columns
            WHERE table_schema='acquisition' AND table_name='plot_schedule'
            AND column_name='annexure_state' AND is_generated='ALWAYS') AS annex_gen,
          EXISTS(SELECT 1 FROM information_schema.columns
            WHERE table_schema='acquisition' AND table_name='plot_schedule'
            AND column_name='annexure_result') AS result_exists,
          EXISTS(SELECT 1 FROM information_schema.columns
            WHERE table_schema='acquisition' AND table_name='plot_schedule'
            AND column_name='previously_purchased_area' AND is_generated='ALWAYS') AS pp_area_gen,
          EXISTS(SELECT 1 FROM pg_constraint
            WHERE conname='chk_previously_purchased_area_range' AND contype='c') AS chk_exists,
          EXISTS(SELECT 1 FROM pg_trigger
            WHERE tgrelid = 'acquisition.plot_schedule'::regclass
              AND tgname='trg_annexure_b') AS trig_b_exists,
          EXISTS(SELECT 1 FROM pg_trigger
            WHERE tgrelid = 'acquisition.plot_schedule'::regclass
              AND tgname='trg_annexure_c') AS trig_c_exists
      `
      const res = await c.$queryRawUnsafe<Record<string, unknown>[]>(sql)
      const r = res[0]
      const checks = {
        available_area_generated: r.avail_gen,
        annexure_state_generated: r.annex_gen,
        previously_purchased_area_generated: r.pp_area_gen,
        annexure_result_dropped: !r.result_exists,
        chk_exists: r.chk_exists,
        trg_annexure_b_dropped: !r.trig_b_exists,
        trg_annexure_c_dropped: !r.trig_c_exists,
      }
      const passed = Object.values(checks).every(Boolean)
      const failures = Object.entries(checks).filter(([_, v]) => !v).map(([k]) => `${k}=FAIL`)
      return {
        applied: passed,
        detail: failures.length ? failures.join(', ') : 'all checks pass',
      }
    },
  },

  // ── M54: acquisition.plot_schedule audit trigger ──
  {
    m: 'M54',
    description: 'acquisition.plot_schedule_audit_trigger (re-points to sys_action)',
    registryExpected: 'applied',
    probe: async (c) => {
      const exists = await checkExists(
        c,
        `SELECT EXISTS(SELECT 1 FROM information_schema.triggers
         WHERE trigger_schema='acquisition' AND event_object_table='plot_schedule'
           AND trigger_name='plot_schedule_audit_trigger') AS exists`
      )
      return {
        applied: exists,
        detail: exists ? 'audit trigger present' : 'audit trigger missing',
      }
    },
  },

  // ── M55: document_template_signature canonical phases ──
  {
    m: 'M55',
    description: '8 canonical workflow_state values + 0 triple-dupes',
    registryExpected: 'applied',
    probe: async (c) => {
      const phaseCount = await countRows(
        c,
        `SELECT count(DISTINCT workflow_state) AS n
         FROM public.document_template_signature
         WHERE workflow_state IS NOT NULL`
      )
      const dupeCount = await countRows(
        c,
        `SELECT count(*) AS n FROM (
           SELECT template_code, sig_permission, workflow_state, is_required, display_order, count(*) AS cnt
           FROM public.document_template_signature
           GROUP BY template_code, sig_permission, workflow_state, is_required, display_order
           HAVING count(*) > 2
         ) t`
      )
      return {
        applied: phaseCount >= 8 && dupeCount === 0,
        detail: `${phaseCount} distinct phases (expected >= 8), ${dupeCount} triple-dupes (expected 0)`,
      }
    },
  },

  // ── M56: partial unique index + PENDING task dedupe ──
  {
    m: 'M56',
    description: 'uq_workflow_task_phase_spawn index + 0 PENDING dupe groups',
    registryExpected: 'applied',
    probe: async (c) => {
      const idxExists = await checkExists(
        c,
        `SELECT EXISTS(SELECT 1 FROM pg_indexes WHERE indexname='uq_workflow_task_phase_spawn') AS exists`
      )
      const dupes = await countRows(
        c,
        `SELECT count(*) AS n FROM (
           SELECT process_instance_id, phase_code, task_label, task_type
           FROM public.workflow_task
           WHERE status='PENDING'
           GROUP BY process_instance_id, phase_code, task_label, task_type
           HAVING count(*) > 1
         ) t`
      )
      return {
        applied: idxExists && dupes === 0,
        detail: `index=${idxExists}, ${dupes} PENDING dupe groups (expected 0)`,
      }
    },
  },

  // ── M57: timeline_event TASK_COMPLETED count for seeded instance ──
  {
    m: 'M57',
    description: 'TASK_COMPLETED count = 13 for seeded instance',
    registryExpected: 'applied',
    probe: async (c) => {
      const n = await countRows(
        c,
        `SELECT count(*) AS n FROM public.timeline_event
         WHERE process_instance_id='62598e98-c723-436a-8b23-d149d24112a8'
           AND event_type='TASK_COMPLETED'`
      )
      return {
        applied: n === 13,
        detail: `TASK_COMPLETED count = ${n} (expected 13)`,
      }
    },
  },

  // ── M58 (pending): AdministrativeApproval is_terminal flip NOT yet applied ──
  {
    m: 'M58',
    description: 'is_terminal flip NOT applied — some AdminApproval rows still false',
    registryExpected: 'pending',
    probe: async (c) => {
      const res = await c.$queryRawUnsafe<{ total: number; terminal: number }[]>(
        `SELECT
           count(*) AS total,
           count(*) FILTER (WHERE is_terminal) AS terminal
         FROM public.workflow_states
         WHERE state_code='AdministrativeApproval'`
      )
      const { total, terminal } = res[0] ?? { total: 0, terminal: 0 }
      // M58 applied would mean ALL rows have is_terminal=true
      const allTerminal = total > 0 && Number(terminal) === Number(total)
      return {
        applied: allTerminal,
        detail: `${terminal}/${total} AdministrativeApproval rows have is_terminal=true (M58 applied iff all true)`,
      }
    },
  },

  // ── M59: workflow hygiene + master.checklist drop ──
  {
    m: 'M59',
    description: '0 NULL required_permission + master.checklist dropped',
    registryExpected: 'applied',
    probe: async (c) => {
      const nullPerms = await countRows(
        c,
        `SELECT count(*) AS n FROM public.workflow_transitions WHERE required_permission IS NULL`
      )
      const nullStates = await countRows(
        c,
        `SELECT count(*) AS n FROM public.process_step_group WHERE workflow_state_code IS NULL`
      )
      const checklistExists = await checkExists(
        c,
        `SELECT EXISTS(SELECT 1 FROM information_schema.tables
         WHERE table_schema='master' AND table_name='checklist' AND table_type='BASE TABLE') AS exists`
      )
      const passed = nullPerms === 0 && nullStates === 0 && !checklistExists
      return {
        applied: passed,
        detail: `null_perms=${nullPerms} (0), null_states=${nullStates} (0), master.checklist exists=${checklistExists} (should be false)`,
      }
    },
  },

  // ── M60 (pending): 5 tiered permissions NOT seeded ──
  {
    m: 'M60',
    description: '5 permissions NOT yet seeded',
    registryExpected: 'pending',
    probe: async (c) => {
      const n = await countRows(
        c,
        `SELECT count(DISTINCT name) AS n FROM public.permission
         WHERE name IN ('proposal.submit','payroll.forward','payroll.return','proposal.reassign','edx.record')`
      )
      return {
        applied: n >= 5,
        detail: `${n} of 5 M60 permissions seeded (expected <5 since M60 pending)`,
      }
    },
  },

  // ── M61 (pending): resolver disposition rules NOT uploaded ──
  {
    m: 'M61',
    description: 'updt_by=m61-migration rows NOT present',
    registryExpected: 'pending',
    probe: async (c) => {
      const n = await countRows(
        c,
        `SELECT count(*) AS n FROM master.checklist_requirement_rule WHERE updt_by='m61-migration'`
      )
      return {
        applied: n > 0,
        detail: `${n} rows with updt_by='m61-migration' (expected 0 since M61 pending)`,
      }
    },
  },

  // ── M62: paf_family cross-schema FKs ──
  {
    m: 'M62',
    description: 'fk_paf_family_proposal + fk_paf_family_project FKs',
    registryExpected: 'applied',
    probe: async (c) => {
      const n = await countRows(
        c,
        `SELECT count(*) AS n FROM pg_constraint
         WHERE contype='f' AND conname IN ('fk_paf_family_proposal','fk_paf_family_project')`
      )
      return {
        applied: n >= 2,
        detail: `${n} of 2 paf_family FK constraints present`,
      }
    },
  },

  // ── M63: paf_id_sequence schema alignment ──
  {
    m: 'M63',
    description: 'proj_cd column exists + proposal_id dropped',
    registryExpected: 'applied',
    probe: async (c) => {
      const projCd = await checkExists(
        c,
        `SELECT EXISTS(SELECT 1 FROM information_schema.columns
         WHERE table_schema='paf' AND table_name='paf_id_sequence' AND column_name='proj_cd') AS exists`
      )
      const propIdGone = await checkExists(
        c,
        `SELECT NOT EXISTS(SELECT 1 FROM information_schema.columns
         WHERE table_schema='paf' AND table_name='paf_id_sequence' AND column_name='proposal_id') AS exists`
      )
      return {
        applied: projCd && propIdGone,
        detail: `proj_cd=${projCd}, proposal_id dropped=${propIdGone}`,
      }
    },
  },

  // ── M64: paf_id_sequence PK constraint name ──
  {
    m: 'M64',
    description: 'PK constraint named paf_id_sequence_pkey',
    registryExpected: 'applied',
    probe: async (c) => {
      const exists = await checkExists(
        c,
        `SELECT EXISTS(SELECT 1 FROM pg_constraint
         WHERE conname='paf_id_sequence_pkey' AND contype='p') AS exists`
      )
      return {
        applied: exists,
        detail: `paf_id_sequence_pkey exists=${exists}`,
      }
    },
  },

  // ── M65: document_instance PDF columns ──
  {
    m: 'M65',
    description: 'pdf_file_id + pdf_fingerprint + pdf_status columns',
    registryExpected: 'applied',
    probe: async (c) => {
      const cols = await countRows(
        c,
        `SELECT count(*) AS n FROM information_schema.columns
         WHERE table_schema='public' AND table_name='document_instance'
           AND column_name IN ('pdf_file_id','pdf_fingerprint','pdf_status')`
      )
      return {
        applied: cols >= 3,
        detail: `${cols} of 3 PDF columns present`,
      }
    },
  },

  // ── M66: tier.unit_office granted to Unit Surveyor ──
  {
    m: 'M66',
    description: 'tier.unit_office permission granted to Unit Surveyor role',
    registryExpected: 'applied',
    probe: async (c) => {
      const n = await countRows(
        c,
        `SELECT count(*) AS n FROM public.role_has_permission rp
         JOIN public.role r ON r.role_id = rp.role_id
         JOIN public.permission p ON p.permission_id = rp.permission_id
         WHERE r.name = 'Unit Surveyor' AND p.name = 'tier.unit_office'`
      )
      return {
        applied: n >= 1,
        detail: `${n} grants of tier.unit_office to Unit Surveyor (expected >= 1)`,
      }
    },
  },

  // ── M67: 10 execution-leg REVIEW desks ──
  {
    m: 'M67',
    description: '10 REVIEW step definitions with Land Officer LRE',
    registryExpected: 'applied',
    probe: async (c) => {
      const n = await countRows(
        c,
        `SELECT count(*) AS n FROM public.process_step_definition
         WHERE task_type = 'REVIEW' AND required_role = 'Land Officer LRE'`
      )
      return {
        applied: n >= 10,
        detail: `${n} REVIEW step definitions with 'Land Officer LRE' (expected >= 10)`,
      }
    },
  },

  // ── M70: Khatian-Plot M:N Junction & Share Register Slice Alignment ──
  {
    m: 'M70',
    description: 'master.khatian_plot table exists and claims.share_register has khatian_share_id',
    registryExpected: 'applied',
    probe: async (c) => {
      const kp = await countRows(
        c,
        `SELECT count(*) AS n FROM information_schema.tables WHERE table_schema = 'master' AND table_name = 'khatian_plot'`
      )
      const sr = await countRows(
        c,
        `SELECT count(*) AS n FROM information_schema.columns WHERE table_schema = 'claims' AND table_name = 'share_register' AND column_name IN ('khatian_share_id', 'share_id')`
      )
      const applied = kp >= 1 && sr >= 1
      return {
        applied,
        detail: `master.khatian_plot: ${kp >= 1 ? 'present' : 'absent'}, claims.share_register.khatian_share_id: ${sr >= 1 ? 'present' : 'absent'}`,
      }
    },
  },

  // ── M81 (pending): checklist platform hardening & submission hash ──
  {
    m: 'M81',
    description: 'checklist_submission.submission_hash column exists',
    registryExpected: 'pending',
    probe: async (c) => {
      const exists = await checkExists(
        c,
        `SELECT EXISTS(SELECT 1 FROM information_schema.columns
         WHERE table_schema='public' AND table_name='checklist_submission'
           AND column_name='submission_hash') AS exists`
      )
      return {
        applied: exists,
        detail: `submission_hash column exists=${exists}`,
      }
    },
  },
]

// ── Coverage Gaps ──────────────────────────────────────────────────────────
//
// M-numbers in the numbering registry that intentionally have no DB probe.
// Either they are withdrawn/superseded (no probe needed) or their effects
// are data-only / not structurally verifiable.

const PROBE_COVERAGE_GAPS: Record<string, { reason: string }> = {
  M43: { reason: 'Schema creation — effects covered by downstream table existence (M47/M50)' },
  M43b: { reason: 'Audit column additions — specific column names not documented for targeted probe' },
  M44: { reason: 'Dead-table cleanup — specific dropped table list not named in README' },
  M45: { reason: 'Data-level remediation — no new structural object to probe' },
  M46: { reason: 'PAF remediation — data-level fix, structural effects overlap with M62/M63' },
  M47: { reason: 'Schema gap fill — covered by M50 FK existence checks' },
  M48: { reason: 'Constraint fix — data-level, verified via M50 cross-schema FK probes' },
  M49: { reason: 'Pool progress trigger + CHECK — data-level invariant, no easy read-only probe' },
  M51: { reason: 'WITHDRAWN — archived, no DB effects to probe' },
  M52: { reason: 'SUPERSEDED — replaced by M50, no separate DB effects' },
  M68: { reason: 'PAF sequential sequence retirement — dropped obsolete sequence table and view' },
  M69: { reason: 'Relocated proposal_snapshot and security audit log tables to appropriate schemas' },
  M71: { reason: 'Workflow transitions seed — data-level migration verified by workflow unit tests' },
  M72: { reason: 'Drop captcha audit log — pending execution / security cleanup' },
  M73: { reason: 'Khatian plot share register — structural effects verified by M70 probe' },
  M74: { reason: 'Align khatian share unique index — index alignment covered by khatian share tests' },
  M76: { reason: 'M1/M2 production data cleanup — data sanitization and log truncation' },
  M80: { reason: 'Normalize checklist show_if AST rules — data-level AST grammar migration in master.checklist_requirement_rule' },
}

// ── Tests ──────────────────────────────────────────────────────────────────

describe('migration-status-gate — registry structure', () => {
  const entries = parseRegistry()
  const registry = new Map(entries.map((e) => [e.m, e]))

  it('parses the numbering registry from README', () => {
    expect(entries.length).toBeGreaterThan(20)
  })

  it('every PROBES entry has a matching README registry row', () => {
    for (const { m, description } of PROBES) {
      expect(registry.has(m)).toBe(true)
    }
  })

  it('every PROBES entry has a matching SQL file on disk', () => {
    for (const { m, description } of PROBES) {
      const reg = registry.get(m)
      if (!reg) continue
      const filepath = join(MIGRATIONS_DIR, reg.file)
      expect(existsSync(filepath)).toBe(true)
    }
  })

  it('no duplicate M-numbers in the registry', () => {
    const seen = new Set<string>()
    const dups: string[] = []
    for (const { m } of entries) {
      if (seen.has(m)) dups.push(m)
      seen.add(m)
    }
    expect(dups).toEqual([])
  })

  it('all registry entries have a recognised status', () => {
    for (const { m, status, raw } of entries) {
      expect(status).not.toBe('unrecognized')
    }
  })

  it('PROBES registryExpected matches actual README registry status', () => {
    for (const { m, registryExpected } of PROBES) {
      const reg = registry.get(m)
      expect(reg).toBeDefined()
      if (reg) {
        expect(reg.status).toBe(registryExpected)
      }
    }
  })

  it('no M-number is in both PROBES and PROBE_COVERAGE_GAPS', () => {
    const probed = new Set(PROBES.map((p) => p.m))
    const gaps = Object.keys(PROBE_COVERAGE_GAPS)
    const overlap = gaps.filter((m) => probed.has(m))
    expect(overlap).toEqual([])
  })

  it('all numbering-registry M-numbers are accounted for (probed or gap-documented)', () => {
    const probed = new Set(PROBES.map((p) => p.m))
    const accounted = new Set([...probed, ...Object.keys(PROBE_COVERAGE_GAPS)])
    const unregistered = entries.map((e) => e.m).filter((m) => !accounted.has(m))
    expect(unregistered).toEqual([])
  })
})

describe('migration-status-gate — live DB cross-check', () => {
  it.skipIf(!HAS_DB)(
    'README registry statuses match actual DB state for all probed migrations',
    async () => {
      const entries = parseRegistry()
      const registry = new Map(entries.map((e) => [e.m, e]))
      const client = createRawPrismaClient()
      const results: string[] = []
      const mismatches: string[] = []

      for (const { m, description, registryExpected, probe } of PROBES) {
        const reg = registry.get(m)
        if (!reg) continue

        const result = await safeProbe(client, probe)
        const registrySaysApplied = reg.status === 'applied'
        const match = result.applied === registrySaysApplied

        const line = `  ${m} (${description}): registry=${reg.status} db_probe=${result.applied} — ${result.detail}`
        results.push(line)

        if (!match) {
          mismatches.push(line)
        }
      }

      // Print full evidence report
      console.log('\n=== Migration Status Gate — DB Evidence Report ===\n' + results.join('\n'))

      expect(mismatches).toEqual([])
    }
  )

  it.skipIf(!HAS_DB)(
    'probe coverage gaps are a superset of withdrawn/superseded migrations',
    () => {
      const entries = parseRegistry()
      const withdrawn = entries.filter((e) => e.status === 'withdrawn')
      for (const { m } of withdrawn) {
        expect(PROBE_COVERAGE_GAPS[m]).toBeDefined()
      }
      const superseded = entries.filter((e) => e.status === 'superseded')
      for (const { m } of superseded) {
        expect(PROBE_COVERAGE_GAPS[m]).toBeDefined()
      }
    }
  )
})

// ── Export for CI tooling ──────────────────────────────────────────────────

export { parseRegistry, PROBES, PROBE_COVERAGE_GAPS, HAS_DB, simplifyStatus }
