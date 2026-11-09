import { describe, expect, it } from 'vitest'

const tenantDb = process.env.TENANT_RLS_TEST_DATABASE_URL
const tenantA = process.env.TENANT_RLS_TEST_TENANT_A
const tenantB = process.env.TENANT_RLS_TEST_TENANT_B
const HAS_FIXTURE = Boolean(tenantDb && tenantA && tenantB)

describe.skipIf(!HAS_FIXTURE)('tenant RLS isolation (dedicated non-superuser database only)', () => {
  it('does not expose tenant B projects from tenant A context', async () => {
    const originalUrl = process.env.DATABASE_URL
    process.env.DATABASE_URL = tenantDb
    const { createRawPrismaClient } = await import('@/lib/prisma-client')
    const db = createRawPrismaClient()
    try {
      await db.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT set_config('app.tenant_id', ${tenantA}, true)`
        await tx.$executeRaw`SELECT set_config('app.user_id', 'tenant-isolation-test', true)`
        await tx.$executeRaw`SELECT set_config('app.access_mode', 'user', true)`
        const rows = await tx.$queryRaw<{ tenant_id: string }[]>`SELECT tenant_id FROM master.project`
        expect(rows.every((row) => row.tenant_id === tenantA)).toBe(true)
        expect(rows.some((row) => row.tenant_id === tenantB)).toBe(false)
      })
    } finally {
      await db.$disconnect()
      process.env.DATABASE_URL = originalUrl
    }
  })

  it('fails closed when tenant context is absent', async () => {
    const originalUrl = process.env.DATABASE_URL
    process.env.DATABASE_URL = tenantDb
    const { createRawPrismaClient } = await import('@/lib/prisma-client')
    const db = createRawPrismaClient()
    try {
      await expect(db.$transaction(async (tx) => {
        const rows = await tx.$queryRaw<{ tenant_id: string }[]>`SELECT tenant_id FROM master.project`
        return rows
      })).resolves.toEqual([])
    } finally {
      await db.$disconnect()
      process.env.DATABASE_URL = originalUrl
    }
  })
})
