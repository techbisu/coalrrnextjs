import 'dotenv/config'
import { describe, it, expect, afterAll } from 'vitest'
import { createRawPrismaClient } from '@/lib/prisma-client'
import { randomUUID } from 'crypto'

const db = createRawPrismaClient()

describe('BR-58: Database-Level Guard against Land Share Double-Pledging', () => {
  afterAll(async () => {
    await db.$disconnect()
  })

  it('verifies Pool 1 (Rajesh Sahoo) exclusively holds Ramesh and Savitri shares in CONSUMED state', async () => {
    const pool1Id = 'e1010001-0000-4000-8000-000000000001'
    const contribs = await db.employment_nominee_pool_contribution.findMany({
      where: { pool_id: pool1Id },
      orderBy: { share_reg_id: 'asc' },
    })

    expect(contribs).toHaveLength(2)
    expect(contribs[0].share_reg_id).toBe('SR-235D-4101-101')
    expect(Number(contribs[0].share_acres)).toBe(1.5)
    expect(contribs[0].status).toBe('CONSUMED')

    expect(contribs[1].share_reg_id).toBe('SR-235D-4101-102')
    expect(Number(contribs[1].share_acres)).toBe(0.75)
    expect(contribs[1].status).toBe('CONSUMED')
  })

  it('verifies Pool 2 (Amit Kumar Sharma) has distinct unpledged shares and Kamal Das as owner', async () => {
    const pool2Id = 'e1010001-0000-4000-8000-000000000002'
    const pool = await db.employment_nominee_pool.findUnique({
      where: { pool_id: pool2Id },
    })

    expect(pool).not.toBeNull()
    expect(pool?.owner_id).toBe('b1010001-0000-4000-8000-000000000017') // Kamal Das
    expect(Number(pool?.pooled_acreage)).toBe(2.1)
    expect(pool?.threshold_met).toBe(true)
    expect(pool?.status).toBe('THRESHOLD_MET')
    expect(pool?.apply_button_unlocked).toBe(true)

    const contribs = await db.employment_nominee_pool_contribution.findMany({
      where: { pool_id: pool2Id },
      orderBy: { share_reg_id: 'asc' },
    })

    expect(contribs).toHaveLength(2)
    expect(contribs.map((c) => c.share_reg_id)).toEqual(['SR-235D-4101-205', 'SR-235D-4101-212'])
    expect(contribs.every((c) => c.status === 'ACTIVE')).toBe(true)
  })

  it('strictly rejects inserting a duplicate active pledge for already-pledged share (SR-235D-4101-101)', async () => {
    const testPoolId = randomUUID()
    const projCd = '19410141030001'

    // Create a temporary dummy pool
    await db.employment_nominee_pool.create({
      data: {
        pool_id: testPoolId,
        nominee_pan_hash: 'a'.repeat(64),
        proj_cd: projCd,
        nominee_name: 'Test Nominee Double Pledge',
        entry_by: 'test',
      },
    })

    try {
      // Attempting to pledge SR-235D-4101-101 (already in Pool 1) must be rejected
      let error: any = null
      try {
        await db.employment_nominee_pool_contribution.create({
          data: {
            pool_id: testPoolId,
            share_reg_id: 'SR-235D-4101-101',
            share_acres: 1.5,
            status: 'ACTIVE',
            entry_by: 'test',
          },
        })
      } catch (e) {
        error = e
      }

      expect(error).not.toBeNull()
      const errorMessage = error?.message || ''
      // Should match trigger error or unique index error
      const isTriggerError = errorMessage.includes('STATUTORY_VIOLATION')
      const isUniqueIndexError = errorMessage.includes('uq_nominee_pool_contrib_share_active') || errorMessage.includes('Unique constraint failed')
      expect(isTriggerError || isUniqueIndexError).toBe(true)
    } finally {
      // Clean up test pool
      await db.employment_nominee_pool.delete({ where: { pool_id: testPoolId } }).catch(() => {})
    }
  })

  it('allows a REVOKED pledge without triggering statutory violation', async () => {
    const testPoolId = randomUUID()
    const testContribId = randomUUID()
    const projCd = '19410141030001'

    await db.employment_nominee_pool.create({
      data: {
        pool_id: testPoolId,
        nominee_pan_hash: 'b'.repeat(64),
        proj_cd: projCd,
        nominee_name: 'Test Nominee Revoked Pledge',
        entry_by: 'test',
      },
    })

    try {
      // Inserting with status 'REVOKED' should succeed because guard only checks status <> 'REVOKED'
      const revokedContrib = await db.employment_nominee_pool_contribution.create({
        data: {
          id: testContribId,
          pool_id: testPoolId,
          share_reg_id: 'SR-235D-4101-101',
          share_acres: 1.5,
          status: 'REVOKED',
          entry_by: 'test',
        },
      })

      expect(revokedContrib.id).toBe(testContribId)
      expect(revokedContrib.status).toBe('REVOKED')

      // Clean up contribution
      await db.employment_nominee_pool_contribution.delete({ where: { id: testContribId } })
    } finally {
      await db.employment_nominee_pool.delete({ where: { pool_id: testPoolId } }).catch(() => {})
    }
  })
})
