import { describe, it, expect, vi } from 'vitest'
import { CitizenCapabilitiesService } from '@/application/services/citizen/CitizenCapabilitiesService'
import { normalizePoolApplications } from '@/shared/utils/employment.utils'
import type { CitizenAuthUser } from '@/lib/citizen-auth'
import type { ICitizenRepository } from '@/domain/repositories/ICitizenRepository'

const baseCitizen: CitizenAuthUser = {
  id: 'cit-1',
  name: 'Ramesh Mahato',
  full_name: 'Ramesh Mahato',
  pan_hash: 'pan-hash-nominee',
  pan_last4: '4321',
  kyc_status: 'VERIFIED',
  status: 'ACTIVE',
  owner_id: 'owner-1',
}

function makePool(application: unknown, overrides: Record<string, unknown> = {}) {
  return {
    pool_id: 'pool-1',
    nominee_name: 'Ramesh Mahato',
    nominee_pan_hash: 'pan-hash-nominee',
    nominee_pan_last4: '4321',
    proj_cd: 'ECL-PROJ-01',
    project: { projCd: 'ECL-PROJ-01', projNm: 'Sonepur Bazari OCP' },
    pooled_acreage: '2.5000',
    status: 'THRESHOLD_MET',
    threshold_met: true,
    apply_button_unlocked: true,
    relationship_with_landloser: 'Son',
    owner_id: 'owner-1',
    land_owner: { full_name: 'Suresh Mahato', pan_last4: '9999' },
    nominee_pool_contribution: [
      {
        id: 'contrib-1',
        share_acres: '2.5000',
        status: 'ACTIVE',
        share_reg_id: 'sr-1',
        owner_id: 'owner-1',
        form_i_claim_id: 'claim-1',
      },
    ],
    application,
    ...overrides,
  }
}

function createService(pools: unknown[]) {
  const citizenRepo: Partial<ICitizenRepository> = {
    findNomineePoolsForCitizen: vi.fn().mockResolvedValue(pools),
    findEmploymentApplicationsByPanHash: vi.fn().mockResolvedValue([]),
    findSignedFormAAttachmentsByPoolIds: vi
      .fn()
      .mockResolvedValue([{ entity_id: 'pool-1', file_id: 'file-form-a-1' }]),
  }
  return new CitizenCapabilitiesService(
    citizenRepo as ICitizenRepository,
    { findByCitizen: vi.fn().mockResolvedValue([]) },
    { findByOwnerId: vi.fn().mockResolvedValue([]) },
    { findByCitizen: vi.fn().mockResolvedValue([]) }
  )
}

describe('normalizePoolApplications', () => {
  it('returns [] for null or undefined', () => {
    expect(normalizePoolApplications(null)).toEqual([])
    expect(normalizePoolApplications(undefined)).toEqual([])
  })

  it('wraps a single Prisma 1:1 application object into a one-element array', () => {
    const app = { application_id: 'app-1', application_code: 'EMP-001', state: 'SUBMITTED' }
    expect(normalizePoolApplications(app)).toEqual([app])
  })

  it('returns array inputs as-is while filtering nullish entries', () => {
    const app = { application_id: 'app-1', application_code: 'EMP-001', state: 'SUBMITTED' }
    expect(normalizePoolApplications([app, null, undefined])).toEqual([app])
  })
})

describe('CitizenCapabilitiesService.getCapabilities', () => {
  it('handles p.application === null without throwing', async () => {
    const service = createService([makePool(null)])

    const res = await service.getCapabilities(baseCitizen)

    expect(res.capabilities.nominee_pools).toHaveLength(1)
    expect(res.capabilities.nominee_pools[0].has_application).toBe(false)
    expect(res.capabilities.nominee_pools[0].applications).toEqual([])
    expect(res.capabilities.nominee_pools[0].signed_form_a_doc_id).toBe('file-form-a-1')
  })

  it('handles p.application === undefined without throwing', async () => {
    const service = createService([makePool(undefined)])

    const res = await service.getCapabilities(baseCitizen)

    expect(res.capabilities.nominee_pools).toHaveLength(1)
    expect(res.capabilities.nominee_pools[0].has_application).toBe(false)
    expect(res.capabilities.nominee_pools[0].applications).toEqual([])
  })

  it('normalizes a single Prisma 1:1 application object into applications[] without TypeError', async () => {
    const prismaApp = {
      application_id: 'app-uuid-1',
      application_code: 'EMP/ECL/2026/0001',
      state: 'FORM_V_SUBMITTED',
      job_serial_code: 'JOB-001',
      job_serial_no: 1,
    }
    const service = createService([makePool(prismaApp)])

    const res = await service.getCapabilities(baseCitizen)

    expect(res.capabilities.nominee_pools).toHaveLength(1)
    const poolDto = res.capabilities.nominee_pools[0]
    expect(poolDto.has_application).toBe(true)
    expect(poolDto.applications).toEqual([
      {
        application_id: 'app-uuid-1',
        application_code: 'EMP/ECL/2026/0001',
        state: 'FORM_V_SUBMITTED',
        job_serial_code: 'JOB-001',
        job_serial_no: 1,
      },
    ])
  })

  it('handles legacy/mocked array p.application ([{ ... }])', async () => {
    const legacyApps = [
      {
        application_id: 'app-uuid-2',
        application_code: 'EMP/ECL/2026/0002',
        state: 'AREA_VERIFICATION',
        job_serial_code: null,
        job_serial_no: null,
      },
    ]
    const service = createService([makePool(legacyApps)])

    const res = await service.getCapabilities(baseCitizen)

    expect(res.capabilities.nominee_pools).toHaveLength(1)
    const poolDto = res.capabilities.nominee_pools[0]
    expect(poolDto.has_application).toBe(true)
    expect(poolDto.applications).toEqual(legacyApps)
  })
})
