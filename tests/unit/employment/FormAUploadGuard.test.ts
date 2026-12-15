import { describe, it, expect, vi, beforeEach } from 'vitest'
import { employmentGuards } from '@/modules/employment/workflow/employment.guards'
import { GUARDS } from '@/core/workflow/spine/guards'
import { CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import type { GuardContext } from '@/core/workflow/spine/types'

describe('formAUploaded Workflow Guard (BR-FormA)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('fails when nominee pool does not have a Form-A attachment in file_attachment', async () => {
    const mockDb = {
      application: {
        findUnique: vi.fn().mockResolvedValue({
          application_id: 'app-123',
          pool_id: 'pool-123',
          nominee_pan_hash: 'pan-123',
        }),
      },
      employment_nominee_pool: {
        findUnique: vi.fn().mockResolvedValue({
          pool_id: 'pool-123',
          nominee_pan_hash: 'pan-123',
        }),
        findMany: vi.fn().mockResolvedValue([]),
      },
      file_attachment: {
        findMany: vi.fn().mockResolvedValue([]),
      },
    }

    const ctx: GuardContext = {
      flowCode: 'EMPLOYMENT_APP',
      entityType: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
      entityId: 'app-123',
      fromState: 'THRESHOLD_MET',
      toState: 'FORM_V_SUBMITTED',
      actorId: 1,
      actorRoles: ['LandClerk'],
      tx: mockDb,
    }

    const res = await employmentGuards.formAUploaded(ctx)
    expect(res.passed).toBe(false)
    expect(res.reason).toContain('Form-A signed copy must be uploaded')
  })

  it('passes when application resolves to pool with Form-A attachment in file_attachment', async () => {
    const mockDb = {
      application: {
        findUnique: vi.fn().mockResolvedValue({
          application_id: 'app-123',
          pool_id: 'pool-123',
          nominee_pan_hash: 'pan-123',
        }),
      },
      employment_nominee_pool: {
        findUnique: vi.fn().mockResolvedValue({
          pool_id: 'pool-123',
          nominee_pan_hash: 'pan-123',
        }),
        findMany: vi.fn().mockResolvedValue([{ pool_id: 'pool-123', status: 'THRESHOLD_MET' }]),
      },
      file_attachment: {
        findMany: vi.fn().mockResolvedValue([
          { entity_id: 'pool-123', file_id: 'doc-form-a-uuid' },
        ]),
      },
    }

    const ctx: GuardContext = {
      flowCode: 'EMPLOYMENT_APP',
      entityType: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
      entityId: 'app-123',
      fromState: 'THRESHOLD_MET',
      toState: 'FORM_V_SUBMITTED',
      actorId: 1,
      actorRoles: ['LandClerk'],
      tx: mockDb,
    }

    const res = await employmentGuards.formAUploaded(ctx)
    expect(res.passed).toBe(true)
  })

  it('rejects skipFormACheck bypass in meta (fail-closed)', async () => {
    const mockDb = {
      application: {
        findUnique: vi.fn().mockResolvedValue({
          application_id: 'app-123',
          pool_id: 'pool-123',
          nominee_pan_hash: 'pan-123',
        }),
      },
      file_attachment: {
        findMany: vi.fn().mockResolvedValue([]),
      },
    }

    const ctx: GuardContext = {
      flowCode: 'EMPLOYMENT_APP',
      entityType: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
      entityId: 'app-123',
      fromState: 'THRESHOLD_MET',
      toState: 'FORM_V_SUBMITTED',
      actorId: 1,
      actorRoles: ['LandClerk'],
      meta: { skipFormACheck: true },
      tx: mockDb,
    }

    const res = await employmentGuards.formAUploaded(ctx)
    expect(res.passed).toBe(false)
    expect(res.reason).toContain('Form-A signed copy must be uploaded')
  })

  it('is accessible and executable from universal GUARDS map', async () => {
    const mockDb = {
      employment_nominee_pool: {
        findUnique: vi.fn().mockResolvedValue({
          pool_id: 'pool-456',
          nominee_pan_hash: 'pan-456',
        }),
        findMany: vi.fn().mockResolvedValue([{ pool_id: 'pool-456', status: 'THRESHOLD_MET' }]),
      },
      file_attachment: {
        findMany: vi.fn().mockResolvedValue([
          { entity_id: 'pool-456', file_id: 'file-123' },
        ]),
      },
    }

    const ctx: GuardContext = {
      flowCode: 'EMPLOYMENT_APP',
      entityType: CHECKABLE_ENTITY_TYPES.NOMINEE_POOL,
      entityId: 'pool-456',
      fromState: 'THRESHOLD_MET',
      toState: 'FORM_V_SUBMITTED',
      actorId: 1,
      actorRoles: ['LandClerk'],
      tx: mockDb,
    }

    const res = await GUARDS.formAUploaded(ctx)
    expect(res.passed).toBe(true)
  })

  it('fails when multi-owner pool has 2 ACTIVE contributions and only 1 has signed Form-A in file_attachment', async () => {
    const mockDb = {
      application: {
        findUnique: vi.fn().mockResolvedValue({
          application_id: 'app-multi',
          pool_id: 'pool-multi',
          nominee_pan_hash: 'pan-multi',
        }),
      },
      employment_nominee_pool_contribution: {
        findMany: vi.fn().mockResolvedValue([
          { id: 'contrib-1', status: 'ACTIVE' },
          { id: 'contrib-2', status: 'ACTIVE' },
        ]),
      },
      file_attachment: {
        findMany: vi.fn().mockResolvedValue([
          { entity_id: 'contrib-1', file_id: 'signed-doc-1' },
        ]),
      },
    }

    const ctx: GuardContext = {
      flowCode: 'EMPLOYMENT_APP',
      entityType: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
      entityId: 'app-multi',
      fromState: 'FORM_V_SUBMITTED',
      toState: 'ACCEPTED',
      actorId: 1,
      actorRoles: ['LandClerk'],
      tx: mockDb,
    }

    const res = await employmentGuards.formAUploaded(ctx)
    expect(res.passed).toBe(false)
    expect(res.reason).toContain('Form-A signed copy must be uploaded')
  })

  it('rejects GENERATED_FORM_A_DRAFT attachment on nominee pool (fail-closed)', async () => {
    const mockDb = {
      employment_nominee_pool: {
        findUnique: vi.fn().mockResolvedValue({
          pool_id: 'pool-draft',
          nominee_pan_hash: 'pan-draft',
        }),
      },
      employment_nominee_pool_contribution: {
        findMany: vi.fn().mockResolvedValue([
          { id: 'contrib-draft', status: 'ACTIVE' },
        ]),
      },
      file_attachment: {
        findMany: vi.fn().mockResolvedValue([
          {
            entity_id: 'contrib-draft',
            file_id: 'GENERATED_FORM_A_DRAFT-001',
            file_record: { tags: 'GENERATED_FORM_A_DRAFT' },
          },
        ]),
      },
    }

    const ctx: GuardContext = {
      flowCode: 'EMPLOYMENT_APP',
      entityType: CHECKABLE_ENTITY_TYPES.NOMINEE_POOL,
      entityId: 'pool-draft',
      fromState: 'FORM_V_SUBMITTED',
      toState: 'ACCEPTED',
      actorId: 1,
      actorRoles: ['LandClerk'],
      tx: mockDb,
    }

    const res = await employmentGuards.formAUploaded(ctx)
    expect(res.passed).toBe(false)
    expect(res.reason).toContain('Form-A signed copy must be uploaded')
  })

  it('closes 0-active-contribution loophole when contribution delegate returns [] even if NOMINEE_POOL attachment exists', async () => {
    const mockDb = {
      employment_nominee_pool: {
        findUnique: vi.fn().mockResolvedValue({
          pool_id: 'pool-zero-active',
          nominee_pan_hash: 'pan-zero',
        }),
      },
      employment_nominee_pool_contribution: {
        findMany: vi.fn().mockResolvedValue([]),
      },
      file_attachment: {
        findMany: vi.fn().mockResolvedValue([
          { entity_id: 'pool-zero-active', file_id: 'legacy-pool-doc' },
        ]),
      },
    }

    const ctx: GuardContext = {
      flowCode: 'EMPLOYMENT_APP',
      entityType: CHECKABLE_ENTITY_TYPES.NOMINEE_POOL,
      entityId: 'pool-zero-active',
      fromState: 'THRESHOLD_MET',
      toState: 'FORM_V_SUBMITTED',
      actorId: 1,
      actorRoles: ['LandClerk'],
      tx: mockDb,
    }

    const res = await employmentGuards.formAUploaded(ctx)
    expect(res.passed).toBe(false)
    expect(res.reason).toContain('Form-A signed copy must be uploaded')
  })

  it('allows legacy NOMINEE_POOL fallback when exactly 1 active contribution exists', async () => {
    const mockDb = {
      employment_nominee_pool: {
        findUnique: vi.fn().mockResolvedValue({
          pool_id: 'pool-single-legacy',
          nominee_pan_hash: 'pan-single',
        }),
        findMany: vi.fn().mockResolvedValue([{ pool_id: 'pool-single-legacy', status: 'THRESHOLD_MET' }]),
      },
      employment_nominee_pool_contribution: {
        findMany: vi.fn().mockResolvedValue([{ id: 'contrib-single', status: 'ACTIVE' }]),
      },
      file_attachment: {
        findMany: vi.fn().mockImplementation(async ({ where }: any) => {
          if (where?.entity_type?.in?.includes('nominee_pool_contribution')) {
            return []
          }
          return [{ entity_id: 'pool-single-legacy', file_id: 'legacy-single-doc' }]
        }),
      },
    }

    const ctx: GuardContext = {
      flowCode: 'EMPLOYMENT_APP',
      entityType: CHECKABLE_ENTITY_TYPES.NOMINEE_POOL,
      entityId: 'pool-single-legacy',
      fromState: 'THRESHOLD_MET',
      toState: 'FORM_V_SUBMITTED',
      actorId: 1,
      actorRoles: ['LandClerk'],
      tx: mockDb,
    }

    const res = await employmentGuards.formAUploaded(ctx)
    expect(res.passed).toBe(true)
  })
})
