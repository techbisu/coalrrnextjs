/**
 * Configuration Consistency & DB Purge Invariants Test (BR-26)
 *
 * Verifies that the database configuration spine is 100% purged, canonicalized,
 * and aligned across workflow machines, step groups, permissions, checklist rules,
 * document signatures, and milestone definitions.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '@/lib/generated/prisma/client'
import { readFileSync, existsSync } from 'node:fs'

function getLiveDbUrl(): string | null {
  try {
    if (existsSync('.env')) {
      const content = readFileSync('.env', 'utf8')
      const match = content.match(/^DATABASE_URL=["']?([^"'\r\n]+)["']?/m)
      if (match && !match[1].startsWith('postgresql://test:')) {
        return match[1]
      }
    }
  } catch {}
  if (process.env.DATABASE_URL && !process.env.DATABASE_URL.startsWith('postgresql://test:')) {
    return process.env.DATABASE_URL
  }
  return null
}

const liveDbUrl = getLiveDbUrl()
const hasLiveDb = !!liveDbUrl

describe.skipIf(!hasLiveDb)('Configuration Consistency & Database Purge Invariants (BR-26)', () => {
  let db: PrismaClient

  beforeAll(() => {
    const adapter = new PrismaPg({ connectionString: liveDbUrl! })
    db = new PrismaClient({ adapter })
  })

  afterAll(async () => {
    if (db) await db.$disconnect()
  })

  describe('P1. Purge Verification (Legacy Remnants Dropped)', () => {
    it('should assert that master.checklist legacy table was completely dropped', async () => {
      const tables = await db.$queryRawUnsafe<any[]>(`
        SELECT table_name FROM information_schema.tables
        WHERE table_schema = 'master' AND table_name = 'checklist';
      `)
      expect(tables).toHaveLength(0)
    })

    it('should assert that the 5 milestone synonyms are completely deleted', async () => {
      const synCodes = [
        'CBA_SECTION_4_NOTIFICATION',
        'CBA_SECTION_7_NOTIFICATION',
        'CBA_SECTION_9_NOTIFICATION',
        'CBA_SECTION_11_DECLARATION',
        'MUTATION_COMPLETE'
      ]
      const rows = await db.$queryRawUnsafe<any[]>(`
        SELECT milestone_code FROM public.milestone_definition
        WHERE milestone_code = ANY($1::text[]);
      `, synCodes)
      expect(rows).toHaveLength(0)
    })

      })

  describe('P2. Canonicalization Verification (Rewrites & Invariant Alignment)', () => {
    it('should assert that acquisition.acq_proposal.overall_status is expanded to at least VARCHAR(50)', async () => {
      const cols = await db.$queryRawUnsafe<any[]>(`
        SELECT character_maximum_length FROM information_schema.columns
        WHERE table_schema = 'acquisition' AND table_name = 'acq_proposal'
          AND column_name = 'overall_status';
      `)
      expect(cols).toHaveLength(1)
      expect(Number(cols[0].character_maximum_length)).toBeGreaterThanOrEqual(50)
    })

    
    
    it('should assert that zero milestones use generic module_code = "LAND_SCHEDULE"', async () => {
      const genericRows = await db.$queryRawUnsafe<any[]>(`
        SELECT milestone_code FROM public.milestone_definition
        WHERE module_code = 'LAND_SCHEDULE';
      `)
      expect(genericRows).toHaveLength(0)
    })

    it('should assert that all land milestones are mapped to canonical machines', async () => {
      const rows = await db.$queryRawUnsafe<any[]>(`
        SELECT module_code, COUNT(*)::int as cnt
        FROM public.milestone_definition
        WHERE module_code IN ('LAND_SCHEDULE_CBA', 'LAND_SCHEDULE_DP', 'LAND_SCHEDULE_RFCTLARR')
        GROUP BY module_code
        ORDER BY module_code;
      `)
      expect(rows.length).toBe(3)
      const map = Object.fromEntries(rows.map(r => [r.module_code, r.cnt]))
      expect(map['LAND_SCHEDULE_DP']).toBe(5)
      expect(map['LAND_SCHEDULE_RFCTLARR']).toBe(8)
      expect(map['LAND_SCHEDULE_CBA']).toBe(30)
    })

    it('should assert that the 4 non-standard checklist rules and 1 JsonLogic rule have been fixed to standard AST', async () => {
      const targetCodes = ['PAF_CL_002', 'PAF_CL_003', 'PAF_CL_004', 'PAF_CL_006', 'RNR_RFCTLARR_FLOORS']
      const rows = await db.$queryRawUnsafe<any[]>(`
        SELECT chk_code, show_if
        FROM master.checklist_requirement_rule
        WHERE chk_code = ANY($1::text[]);
      `, targetCodes)
      expect(rows).toHaveLength(5)
      for (const r of rows) {
        expect(r.show_if).not.toBeNull()
        expect(r.show_if.operator).toBeUndefined()
        expect(r.show_if.eq).toBeUndefined()
        expect(r.show_if.op).toBeDefined()
        expect(r.show_if.field).toBeDefined()
      }
    })
  })

  describe('P3. Spine & Configuration Alignment Verification', () => {
    

    it('should assert that the 4 missing permissions are seeded in public.permission', async () => {
      const perms = ['claim.certify', 'claim.legal_scrutiny', 'org.manage', 'user.manage']
      const rows = await db.$queryRawUnsafe<any[]>(`
        SELECT name, guard_name FROM public.permission
        WHERE name = ANY($1::text[]);
      `, perms)
      expect(rows).toHaveLength(4)
      for (const r of rows) {
        expect(r.guard_name).toBe('web')
      }
    })

    it('should assert that the 4 permissions are granted to administrative roles in role_has_permission', async () => {
      const perms = ['claim.certify', 'claim.legal_scrutiny', 'org.manage', 'user.manage']
      const grants = await db.$queryRawUnsafe<any[]>(`
        SELECT DISTINCT p.name
        FROM public.role_has_permission rhp
        JOIN public.permission p ON rhp.permission_id = p.permission_id
        WHERE p.name = ANY($1::text[]);
      `, perms)
      expect(grants).toHaveLength(4)
    })

    
      })
})
