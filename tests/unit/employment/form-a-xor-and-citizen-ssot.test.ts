import { describe, it, expect, vi, beforeEach } from 'vitest'
import { CITIZEN_CAPABILITIES } from '@/core/authorization/config/citizen-capabilities.config'
import { roleDefinitions } from '../../../prisma/seed/role.seed'
import { POST as nominationFormAPost } from '@/app/api/claims/nomination-form-a/route'
import { db } from '@/lib/db'
import { employmentConfig } from '@/core/config/employment.config'
import { NextRequest } from 'next/server'
import { getCurrentUser } from '@/lib/auth'

vi.mock('@/lib/auth', () => ({
  getCurrentUser: vi.fn(),
}))

vi.mock('@/lib/citizen-auth', () => ({
  getCurrentCitizen: vi.fn(),
}))

vi.mock('@/core/authorization/middleware/authorize', () => ({
  authorizeApi: vi.fn().mockResolvedValue({
    success: true,
    user: { id: 'staff-1', tenant_id: 'enterprise', roles: ['admin'], permissions: ['*'] },
  }),
}))

vi.mock('@/lib/db', () => ({
  db: {
    form_i_claim: {
      findUnique: vi.fn(),
    },
    form_i_claim_plot: {
      findFirst: vi.fn(),
    },
    project: {
      findUnique: vi.fn(),
    },
    share_register: {
      findFirst: vi.fn(),
    },
    employment_nominee_pool: {
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    employment_nominee_pool_contribution: {
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      findMany: vi.fn(),
    },
    acq_proposal: {
      findUnique: vi.fn(),
    },
    plot_schedule: {
      findFirst: vi.fn(),
    },
    $transaction: vi.fn((fn: any) => fn(db)),
  },
}))

function createPostRequest(body: any): NextRequest {
  return new NextRequest('http://localhost:3000/api/claims/nomination-form-a', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

describe('Citizen Capabilities SSoT Verification (3.8)', () => {
  it('guarantees zero drift between CITIZEN_CAPABILITIES and the seeded Citizen role', () => {
    const citizenRole = roleDefinitions['Citizen']
    expect(citizenRole).toBeDefined()
    expect(citizenRole.permissions).toEqual([...CITIZEN_CAPABILITIES])
  })

  it('contains all mandatory statutory citizen portal permissions and excludes broad staff view permissions', () => {
    const required = [
      'claim.view',
      'claim.create',
      'claim.submit',
      'claim.edit',
      'citizen.claims.view',
      'document.view',
      'document.generate',
      'document.save',
      'citizen.documents.view',
      'pool.view.own',
      'citizen.formA.submit',
      'citizen.employment.view.own',
      'employment.apply',
      'employment.form_v.submit',
      'citizen.disbursement.view.own',
    ]
    for (const perm of required) {
      expect(CITIZEN_CAPABILITIES).toContain(perm)
    }

    const forbiddenBroadPerms = ['project.view', 'employment.view', 'disbursement.view']
    for (const perm of forbiddenBroadPerms) {
      expect(CITIZEN_CAPABILITIES).not.toContain(perm)
    }
  })
})

describe('Form-A Write-Side XOR Check & Statutory Guards (3.7 & 3.10)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(getCurrentUser).mockResolvedValue({
      id: 'staff-1',
      tenant_id: 'enterprise',
      roles: ['admin'],
      permissions: ['*'],
    } as any)
  })

  it('rejects nomination with 400 Bad Request when targeted plot has opted for monetary compensation', async () => {
    vi.mocked(db.form_i_claim.findUnique).mockResolvedValue({
      id: 'claim-1',
      proj_cd: 'KOC-P1',
      form_i_claim_plot: [
        {
          id: 'plot-1',
          plot_no: '101',
          own_share_acres: 2.5,
          opted_monetary_in_lieu: true,
        },
      ],
    } as any)

    vi.mocked(db.form_i_claim_plot.findFirst).mockResolvedValue({
      id: 'plot-1',
      plot_no: '101',
      opted_monetary_in_lieu: true,
    } as any)

    const req = createPostRequest({
      claim_id: 'claim-1',
      plot_id: 'plot-1',
      nominee_name: 'Rahul Roy',
      relationship_with_landloser: 'Son',
      nominee_pan_no: 'ABCDE1234F',
      nominee_aadhaar_epic: 'ABCDE1234F',
      date_of_birth: '1998-05-10',
      educational_qualification: 'Graduate',
      form_d_declaration: true,
      nomination_share_percentage: 100,
    })

    const res = await nominationFormAPost(req)
    expect(res.status).toBe(400)
    const data = await res.json()
    expect(data.error).toBe(
      'Plot has opted for monetary compensation in lieu of employment. Cannot be pledged for nominee employment.'
    )
  })

  it('rejects nomination when all plots on claim opted for monetary in lieu and no plot_id given', async () => {
    vi.mocked(db.form_i_claim.findUnique).mockResolvedValue({
      id: 'claim-2',
      proj_cd: 'KOC-P1',
      form_i_claim_plot: [
        {
          id: 'plot-2',
          plot_no: '102',
          own_share_acres: 2.0,
          opted_monetary_in_lieu: true,
        },
      ],
    } as any)

    const req = createPostRequest({
      claim_id: 'claim-2',
      nominee_name: 'Rahul Roy',
      relationship_with_landloser: 'Son',
      nominee_pan_no: 'ABCDE1234F',
      nominee_aadhaar_epic: 'ABCDE1234F',
      date_of_birth: '1998-05-10',
      educational_qualification: 'Graduate',
      form_d_declaration: true,
      nomination_share_percentage: 100,
    })

    const res = await nominationFormAPost(req)
    expect(res.status).toBe(400)
    const data = await res.json()
    expect(data.error).toBe(
      'Plot has opted for monetary compensation in lieu of employment. Cannot be pledged for nominee employment.'
    )
  })

  it('rejects nomination when share register status is EXHAUSTED_MONETARY', async () => {
    vi.mocked(db.form_i_claim.findUnique).mockResolvedValue({
      id: 'claim-3',
      proj_cd: 'KOC-P1',
      form_i_claim_plot: [
        {
          id: 'plot-3',
          plot_no: '103',
          own_share_acres: 2.5,
          opted_monetary_in_lieu: false,
        },
      ],
    } as any)

    vi.mocked(db.form_i_claim_plot.findFirst).mockResolvedValue(null)
    vi.mocked(db.project.findUnique).mockResolvedValue({ projCd: 'KOC-P1' } as any)
    vi.mocked(db.share_register.findFirst).mockResolvedValue({
      share_reg_id: 'sr-3',
      claim_id: 'claim-3',
      share_status: 'EXHAUSTED_MONETARY',
    } as any)

    const req = createPostRequest({
      claim_id: 'claim-3',
      nominee_name: 'Rahul Roy',
      relationship_with_landloser: 'Son',
      nominee_pan_no: 'ABCDE1234F',
      nominee_aadhaar_epic: 'ABCDE1234F',
      date_of_birth: '1998-05-10',
      educational_qualification: 'Graduate',
      form_d_declaration: true,
      nomination_share_percentage: 100,
    })

    const res = await nominationFormAPost(req)
    expect(res.status).toBe(400)
    const data = await res.json()
    expect(data.error).toBe(
      'Plot has opted for monetary compensation in lieu of employment. Cannot be pledged for nominee employment.'
    )
  })

  it('rejects with PROJECT_RESOLUTION_FAILED if project does not exist in master.project (no fallback to DEFAULT)', async () => {
    vi.mocked(db.form_i_claim.findUnique).mockResolvedValue({
      id: 'claim-4',
      proj_cd: 'NON_EXISTENT_PROJ',
      form_i_claim_plot: [
        {
          id: 'plot-4',
          plot_no: '104',
          own_share_acres: 2.5,
          opted_monetary_in_lieu: false,
        },
      ],
    } as any)

    vi.mocked(db.form_i_claim_plot.findFirst).mockResolvedValue(null)
    // Project NOT found in master.project
    vi.mocked(db.project.findUnique).mockResolvedValue(null)

    const req = createPostRequest({
      claim_id: 'claim-4',
      nominee_name: 'Rahul Roy',
      relationship_with_landloser: 'Son',
      nominee_pan_no: 'ABCDE1234F',
      nominee_aadhaar_epic: 'ABCDE1234F',
      date_of_birth: '1998-05-10',
      educational_qualification: 'Graduate',
      form_d_declaration: true,
      nomination_share_percentage: 100,
    })

    const res = await nominationFormAPost(req)
    expect(res.status).toBe(400)
    const data = await res.json()
    expect(data.error).toContain("PROJECT_RESOLUTION_FAILED: Project 'NON_EXISTENT_PROJ' does not exist in master.project")
  })

  it('uses employmentConfig.minPoolAcreage for threshold evaluation on successful nomination', async () => {
    vi.mocked(db.form_i_claim.findUnique).mockResolvedValue({
      id: 'claim-5',
      proj_cd: 'KOC-P1',
      form_i_claim_plot: [
        {
          id: 'plot-5',
          plot_no: '105',
          own_share_acres: 2.2,
          opted_monetary_in_lieu: false,
        },
      ],
    } as any)

    vi.mocked(db.form_i_claim_plot.findFirst).mockResolvedValue(null)
    vi.mocked(db.project.findUnique).mockResolvedValue({ projCd: 'KOC-P1' } as any)
    vi.mocked(db.share_register.findFirst).mockResolvedValue({
      share_reg_id: 'sr-5',
      claim_id: 'claim-5',
      share_status: 'UNCLAIMED',
    } as any)

    vi.mocked(db.employment_nominee_pool.findFirst).mockResolvedValue(null)
    vi.mocked(db.employment_nominee_pool.create).mockResolvedValue({
      pool_id: 'pool-5',
      proj_cd: 'KOC-P1',
    } as any)
    vi.mocked(db.employment_nominee_pool_contribution.findFirst).mockResolvedValue(null)
    vi.mocked(db.employment_nominee_pool_contribution.create).mockResolvedValue({
      id: 'contrib-5',
      pool_id: 'pool-5',
      share_acres: 2.2,
    } as any)
    vi.mocked(db.employment_nominee_pool_contribution.findMany).mockResolvedValue([
      { share_acres: 2.2 },
    ] as any)
    ;(vi.mocked(db.employment_nominee_pool.update) as any).mockImplementation(async ({ data }: any) => {
      return {
        pool_id: 'pool-5',
        ...data,
      } as any
    })

    const req = createPostRequest({
      claim_id: 'claim-5',
      nominee_name: 'Rahul Roy',
      relationship_with_landloser: 'Son',
      nominee_pan_no: 'ABCDE1234F',
      nominee_aadhaar_epic: 'ABCDE1234F',
      date_of_birth: '1998-05-10',
      educational_qualification: 'Graduate',
      form_d_declaration: true,
      nomination_share_percentage: 100,
      nominated_share_acres: 2.2,
    })

    const res = await nominationFormAPost(req)
    expect(res.status).toBe(200)

    // Verify employmentConfig.minPoolAcreage was used: 2.2 >= 2.0 -> threshold_met = true
    expect(db.employment_nominee_pool.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          threshold_met: true,
          apply_button_unlocked: true,
          status: 'THRESHOLD_MET',
        }),
      })
    )
  })
})
