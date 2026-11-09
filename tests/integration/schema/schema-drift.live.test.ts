/**
 * Schema-drift LIVE twin (integration). Runs the same invariants as the unit
 * guard against the LIVE database; skips cleanly when no DATABASE_URL is set.
 * Read-only: SELECT / information_schema / pg_catalog only.
 */
import { describe, it, expect } from 'vitest'

const HAS_DB = !!process.env.DATABASE_URL && !process.env.DATABASE_URL.includes('@localhost') && !process.env.DATABASE_URL.startsWith('postgresql://test:')

describe.skipIf(!HAS_DB)('schema-drift live twin (docs/schema-sync-audit.md)', () => {
  it('legacy-residue tables slated for deletion are still empty', { timeout: 30000 }, async () => {
    const { createRawPrismaClient } = await import('@/lib/prisma-client')
    const db = createRawPrismaClient()
    try {
      for (const t of ['public.nominee_pool_legacy', 'public.employment_application_legacy', 'public.nominee_pool_contribution_legacy', 'public.form_d_ledger_entry_legacy', 'public.rnr_asset_payroll_legacy', 'public.rnr_asset_payroll_line_legacy']) {
        const [s, n] = t.split('.')
        const exists = await db.$queryRawUnsafe<{ regclass: string | null }[]>(`SELECT to_regclass($1)::text AS regclass`, t)
        if (!exists[0]?.regclass) continue
        const r = await db.$queryRawUnsafe<{ c: bigint }[]>(`SELECT count(*)::bigint AS c FROM "${s}"."${n}"`)
        // form_d/rnr copies hold 2/4/1 test rows per the audit; the employment trio must stay 0
        if (t.includes('nominee_pool') || t.includes('employment_application')) expect(Number(r[0].c)).toBe(0)
      }
    } finally { await db.$disconnect() }
  })

  it('generated columns remain GENERATED ALWAYS (M53, K5)', { timeout: 30000 }, async () => {
    const { createRawPrismaClient } = await import('@/lib/prisma-client')
    const db = createRawPrismaClient()
    try {
      const rows = await db.$queryRawUnsafe<{ c: string; g: string }[]>(`SELECT column_name AS c, is_generated AS g FROM information_schema.columns WHERE table_schema='acquisition' AND table_name='plot_schedule' AND column_name IN ('available_area','annexure_state')`)
      expect(rows.map((r) => `${r.c}=${r.g}`).sort()).toEqual(['annexure_state=ALWAYS', 'available_area=ALWAYS'])
    } finally { await db.$disconnect() }
  })

  it('anti-double-award spine holds: UNIQUE + PK on claims.share_register', async () => {
    const { createRawPrismaClient } = await import('@/lib/prisma-client')
    const db = createRawPrismaClient()
    try {
      const uq = await db.$queryRawUnsafe<{ n: string }[]>(`SELECT conname::text AS n FROM pg_constraint con JOIN pg_class c ON c.oid=con.conrelid JOIN pg_namespace n2 ON n2.oid=c.relnamespace WHERE n2.nspname='claims' AND c.relname='share_register' AND con.contype='u'`)
      const pk = await db.$queryRawUnsafe<{ n: string }[]>(`SELECT conname::text AS n FROM pg_constraint con JOIN pg_class c ON c.oid=con.conrelid JOIN pg_namespace n2 ON n2.oid=c.relnamespace WHERE n2.nspname='claims' AND c.relname='share_register' AND con.contype='p'`)
      expect(uq.length).toBeGreaterThan(0)
      expect(pk.length).toBeGreaterThan(0)
    } finally { await db.$disconnect() }
  })
})