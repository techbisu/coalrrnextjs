import { describe, expect, it } from 'vitest'
import { getRequestContext, getTenantTransactionContext, runWithRequestContext } from '@/core/context/RequestContext'

describe('RequestContext tenant propagation', () => {
  it('maps an authenticated tenant context to transaction context', () => {
    const result = runWithRequestContext({
      userId: '42',
      tenantId: 'ecl',
      accessMode: 'user',
    }, () => getTenantTransactionContext())

    expect(result).toEqual({ tenant_id: 'ecl', user_id: '42', access_mode: 'user' })
  })

  it('returns no tenant context when tenant identity is incomplete', () => {
    expect(runWithRequestContext({ userId: '42' }, () => getTenantTransactionContext())).toBeUndefined()
    expect(getRequestContext().tenantId).toBeUndefined()
  })
})
