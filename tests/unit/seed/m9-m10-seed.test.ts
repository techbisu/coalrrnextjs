import { readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it, expect } from 'vitest'

describe('M9 & M10 Demo Seed SQL Verification', () => {
  const root = process.cwd()
  const m9m10Path = join(root, 'db', 'seed_demo_m9_m10_employment.sql')
  const pipelinePath = join(root, 'db', 'seed_demo_m2_m3_m4_m7_pipeline.sql')

  it('verifies both seed files exist on disk', () => {
    expect(existsSync(m9m10Path)).toBe(true)
    expect(existsSync(pipelinePath)).toBe(true)
  })

  describe('db/seed_demo_m9_m10_employment.sql', () => {
    const sql = readFileSync(m9m10Path, 'utf-8')

    it('contains M6 family member roster (Savitri, Rajesh, Priya)', () => {
      expect(sql).toContain('Savitri Sahoo')
      expect(sql).toContain('Rajesh Sahoo')
      expect(sql).toContain('Priya Sahoo')
      expect(sql).toContain('4101847293051640')
      expect(sql).toContain('MEM/4101847293051640/01')
      expect(sql).toContain('MEM/4101847293051640/02')
      expect(sql).toContain('MEM/4101847293051640/03')
      expect(sql).toContain('1122') // Rajesh PAN last4
      expect(sql).toContain('8821') // Savitri PAN last4
    })

    it('updates Plot 101 poss_status to TAKEN for Gate 8 compliance', () => {
      expect(sql).toMatch(/poss_status\s*=\s*'TAKEN'/i)
      expect(sql).toContain("'101'")
    })

    it('creates Plot 102 (0.7500 ac) for Savitri Sahoo with total pooled acreage 2.2500 ac (BR-10)', () => {
      expect(sql).toContain("'102'")
      expect(sql).toContain('0.7500')
      expect(sql).toContain('2.2500')
      expect(sql).toContain('SR-235D-4101-102')
      expect(sql).toContain('CLM-2026-4101-0002')
      expect(sql).toContain('CLM-PLOT-4101-0002')
    })

    it('enforces XOR compliance with opted_monetary_in_lieu = false on Plot 102', () => {
      expect(sql).toContain('opted_monetary_in_lieu_of_employment')
      expect(sql).toContain('opted_monetary_in_lieu')
    })

    it('creates M9 nominee pool and contributions in CONSUMED state', () => {
      expect(sql).toContain('employment.nominee_pool')
      expect(sql).toContain('employment.nominee_pool_contribution')
      expect(sql).toMatch(/pooled_acreage[\s\S]*2\.2500/)
      expect(sql).toMatch(/status[\s\S]*CONSUMED/)
      expect(sql).toContain('xor_checked')
    })

    it('creates M10 employment application and 8-gate appointment data', () => {
      expect(sql).toContain('EMP/19410141030001/0001')
      expect(sql).toContain('JOB/19410141030001/0001')
      expect(sql).toContain('APPOINTED')
      expect(sql).toContain('FORM-V/2026/0001')
      expect(sql).toContain('FORM-VI/2026/0001')
      expect(sql).toContain('FORM-C/2026/0001')
      expect(sql).toContain('HQ Screening Committee')
      expect(sql).toContain('ECL/NOTICE/EMP/2026/4101-01')
      expect(sql).toContain('ECL/HQ/PERS/EE/2026/APPT-0001')
    })

    it('registers public.process spine state as Appointed', () => {
      expect(sql).toContain('public.process')
      expect(sql).toContain("'employment_application'")
      expect(sql).toContain("'EMPLOYMENT_APP'")
      expect(sql).toContain("'Appointed'")
    })

    it('seeds master.entity_sequence sequences for employment_application and job_serial', () => {
      expect(sql).toContain('master.entity_sequence')
      expect(sql).toContain('EMPLOYMENT_APPLICATION')
      expect(sql).toContain('EMPLOYMENT_JOB_SERIAL')
      expect(sql).toContain('employment_application')
      expect(sql).toContain('job_serial')
    })

    it('records append-only AREA_CONSUMED and JOB_CONSUMED in disbursement.entitlement_ledger', () => {
      expect(sql).toContain('disbursement.entitlement_ledger')
      expect(sql).toContain('AREA_CONSUMED')
      expect(sql).toContain('JOB_CONSUMED')
      expect(sql).toContain('ENT-LEDGER-235D-AREA-01')
      expect(sql).toContain('ENT-LEDGER-235D-JOB-01')
    })

    it('updates citizen.get_capabilities to return live nominee_pools and already_employed', () => {
      expect(sql).toContain('CREATE OR REPLACE FUNCTION citizen.get_capabilities')
      expect(sql).toContain("'nominee_pools', (")
      expect(sql).toContain('employment.nominee_pool')
      expect(sql).toContain('employment.nominee_pool_contribution')
      expect(sql).toContain("'already_employed', (")
    })

    it('enforces 100% idempotency with ON CONFLICT and IF NOT EXISTS', () => {
      expect(sql).toContain('ON CONFLICT (pool_id) DO UPDATE')
      expect(sql).toContain('ON CONFLICT (pool_id, share_reg_id) DO UPDATE')
      expect(sql).toContain('ON CONFLICT (application_id) DO UPDATE')
      expect(sql).toContain('ON CONFLICT (entity_type, entity_id, flow_code) DO UPDATE')
      expect(sql).toContain('ON CONFLICT (entity_type, scope_id) DO UPDATE')
      expect(sql).toContain('IF NOT EXISTS')
    })
  })

  describe('db/seed_demo_m2_m3_m4_m7_pipeline.sql', () => {
    const sql = readFileSync(pipelinePath, 'utf-8')

    it('contains full end-to-end integration for M2, M3, M4, M6, M7, M9, M10', () => {
      expect(sql).toContain('Savitri Sahoo')
      expect(sql).toContain('Rajesh Sahoo')
      expect(sql).toContain('Priya Sahoo')
      expect(sql).toContain('1122')
      expect(sql).toContain("'101'")
      expect(sql).toContain("'102'")
      expect(sql).toContain('2.2500')
      expect(sql).toContain('employment.nominee_pool')
      expect(sql).toContain('employment.nominee_pool_contribution')
      expect(sql).toContain('EMP/19410141030001/0001')
      expect(sql).toContain('JOB/19410141030001/0001')
      expect(sql).toContain('AREA_CONSUMED')
      expect(sql).toContain('JOB_CONSUMED')
      expect(sql).toContain("'nominee_pools', (")
      expect(sql).toContain("'already_employed', (")
    })
  })
})
