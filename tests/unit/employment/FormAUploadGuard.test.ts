import { describe, it, expect, vi, beforeEach } from 'vitest'
import { employmentGuards } from '@/modules/employment/workflow/employment.guards'
import { GUARDS } from '@/core/workflow/spine/guards'
import type { GuardContext } from '@/core/workflow/spine/types'

describe('formAUploaded Workflow Guard (BR-FormA)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('fails when nominee pool does not have signed_form_a_doc_id', async () => {
    const mockDb = {
      nominee_pool: {
        findUnique: vi.fn().mockResolvedValue({
          pool_id: 'pool-123',
          signed_form_a_doc_id: null,
        }),
      },
    }

    const ctx: GuardContext = {
      flowCode: 'EMPLOYMENT_APP',
      entityType: 'nominee_pool',
      entityId: 'pool-123',
      fromState: 'ThresholdMet',
      toState: 'FormVSubmitted',
      actorId: 1,
      actorRoles: ['LandClerk'],
      tx: mockDb,
    }

    const res = await employmentGuards.formAUploaded(ctx)
    expect(res.passed).toBe(false)
    expect(res.reason).toContain('Form-A signed copy must be uploaded')
  })

  it('passes when nominee pool has signed_form_a_doc_id', async () => {
    const mockDb = {
      nominee_pool: {
        findUnique: vi.fn().mockResolvedValue({
          pool_id: 'pool-123',
          signed_form_a_doc_id: 'doc-form-a-uuid',
        }),
      },
    }

    const ctx: GuardContext = {
      flowCode: 'EMPLOYMENT_APP',
      entityType: 'nominee_pool',
      entityId: 'pool-123',
      fromState: 'ThresholdMet',
      toState: 'FormVSubmitted',
      actorId: 1,
      actorRoles: ['LandClerk'],
      tx: mockDb,
    }

    const res = await employmentGuards.formAUploaded(ctx)
    expect(res.passed).toBe(true)
  })

  it('bypasses check when bypassGuards or skipFormACheck is true in meta', async () => {
    const ctx: GuardContext = {
      flowCode: 'EMPLOYMENT_APP',
      entityType: 'nominee_pool',
      entityId: 'pool-123',
      fromState: 'ThresholdMet',
      toState: 'FormVSubmitted',
      actorId: 1,
      actorRoles: ['LandClerk'],
      meta: { skipFormACheck: true },
    }

    const res = await employmentGuards.formAUploaded(ctx)
    expect(res.passed).toBe(true)
  })

  it('is accessible and executable from universal GUARDS map', async () => {
    const mockDb = {
      nominee_pool: {
        findUnique: vi.fn().mockResolvedValue({
          pool_id: 'pool-456',
          signed_form_a_doc_id: 'file-123',
        }),
      },
    }

    const ctx: GuardContext = {
      flowCode: 'EMPLOYMENT_APP',
      entityType: 'nominee_pool',
      entityId: 'pool-456',
      fromState: 'ThresholdMet',
      toState: 'FormVSubmitted',
      actorId: 1,
      actorRoles: ['LandClerk'],
      tx: mockDb,
    }

    const res = await GUARDS.formAUploaded(ctx)
    expect(res.passed).toBe(true)
  })
})
