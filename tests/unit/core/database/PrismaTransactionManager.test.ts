import { describe, expect, it, vi } from 'vitest'

const { executeRaw, transaction } = vi.hoisted(() => {
  const executeRaw = vi.fn()
  const transaction = vi.fn(async (callback: (tx: unknown) => Promise<unknown>) => callback({ $executeRaw: executeRaw }))
  return { executeRaw, transaction }
})

vi.mock('@/lib/db', () => ({
  db: { $transaction: transaction },
}))

import { PrismaTransactionManager } from '@/infrastructure/persistence/PrismaTransactionManager'

describe('PrismaTransactionManager tenant context', () => {
  it('sets transaction-local tenant, user, and access mode before the callback', async () => {
    const order: string[] = []
    executeRaw.mockImplementation(async () => { order.push('context') })
    const callback = vi.fn(async () => { order.push('callback'); return 'ok' })

    const result = await new PrismaTransactionManager().runInTransaction(callback, {
      tenant_id: 'ecl',
      user_id: '42',
      access_mode: 'worker',
    })

    expect(result).toBe('ok')
    expect(executeRaw).toHaveBeenCalledTimes(3)
    expect(callback).toHaveBeenCalledTimes(1)
    expect(order).toEqual(['context', 'context', 'context', 'callback'])
  })

  it('does not set tenant context when no context is supplied', async () => {
    executeRaw.mockClear()
    await new PrismaTransactionManager().runInTransaction(async () => 'ok')
    expect(executeRaw).not.toHaveBeenCalled()
  })
})
