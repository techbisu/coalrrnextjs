import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import { CLAIM_STATES } from '@/core/config/claims.config'
import { WORKFLOW_STAGE } from '@/core/config/workflow-stages'
import { UpdateDraftClaimUseCase } from '@/application/use-cases/land-acquisition/claims/UpdateDraftClaimUseCase'

const {
  mockCurrentCitizen,
  mockCurrentUser,
  mockDb,
  mockAuditLog,
} = vi.hoisted(() => ({
  mockCurrentCitizen: { value: null as any },
  mockCurrentUser: { value: null as any },
  mockAuditLog: vi.fn(async (..._args: any[]) => undefined),
  mockDb: {
    form_i_claim: {
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    form_i_claim_plot: {
      deleteMany: vi.fn(),
      createMany: vi.fn(),
    },
    account: {
      findUnique: vi.fn(),
    },
    land_owner: {
      findUnique: vi.fn(),
    },
    file_attachment: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
  },
}))

vi.mock('@/lib/db', () => ({
  db: mockDb,
}))

vi.mock('@/lib/auth', () => ({
  getCurrentUser: vi.fn(() => Promise.resolve(mockCurrentUser.value)),
}))

vi.mock('@/lib/citizen-auth', () => ({
  getCurrentCitizen: vi.fn(() => Promise.resolve(mockCurrentCitizen.value)),
}))

vi.mock('@/infrastructure/di/Container', async () => {
  const { PrismaClaimRepository } = await import(
    '@/infrastructure/persistence/repositories/PrismaClaimRepository'
  )
  const repo = new PrismaClaimRepository()
  return {
    claimRepository: repo,
    updateDraftClaimUseCase: new UpdateDraftClaimUseCase(repo, {
      logCustomAction: (...args: any[]) => mockAuditLog(...args),
    }),
    authService: {
      can: vi.fn(async () => true),
      canAny: vi.fn(async () => true),
    },
  }
})

import { PrismaClaimRepository } from '@/infrastructure/persistence/repositories/PrismaClaimRepository'
import { PUT as claimPut } from '@/app/api/claims/[id]/route'

describe('Signed Form-I Submission Flow & Lock Guards', () => {
  const claimId = '966ea4eb-e972-448b-af6b-93fd782100f5'
  const signedFileId = 'a1a01e23-4e63-4198-9ae6-e5a6968a1fe7'

  const ownerCitizen = {
    id: 'ff115afd-b449-4884-88ad-039a30797743',
    name: 'Test Landowner',
    full_name: 'Test Landowner',
    pan_hash: 'hash-owner-xyz',
    pan_last4: '1234',
    pan_number: 'ABCDE1234F',
    owner_id: 'owner-1',
  }

  const baseClaimRow = {
    id: claimId,
    claim_code: 'FORM1-2026-00017',
    citizen_id: ownerCitizen.id,
    citizen_id_hash: ownerCitizen.pan_hash,
    entry_by: ownerCitizen.id,
    owner_id: ownerCitizen.owner_id,
    state: CLAIM_STATES.DRAFTING,
    ecl_approval_status: null,
    signed_form_i_doc_id: null,
    photo_doc_id: '26352399-ff45-408c-b4c1-f382cfedf01f',
    statutory_declarations: [
      { q_no: 9, answer_boolean: false, details: null },
      { q_no: 16, answer_boolean: true, details: null },
    ],
    form_i_claim_plot: [],
  }

  beforeEach(() => {
    vi.clearAllMocks()
    mockCurrentCitizen.value = ownerCitizen
    mockCurrentUser.value = null
    mockDb.account.findUnique.mockResolvedValue(null)
    mockDb.land_owner.findUnique.mockResolvedValue(null)
    mockDb.file_attachment.findFirst.mockResolvedValue(null)
    mockDb.file_attachment.create.mockResolvedValue({})
    mockDb.file_attachment.update.mockResolvedValue({})
  })

  it('allows submitting signed_form_i_doc_id in DRAFTING even when a staged SIGNED_FORM_I file_attachment already exists', async () => {
    // Regression reproduction: DocumentUploader attached SIGNED_FORM_I before Submit was clicked,
    // while claims.form_i_claim.signed_form_i_doc_id is still null and state is DRAFTING.
    mockDb.form_i_claim.findUnique.mockResolvedValue({ ...baseClaimRow })
    mockDb.file_attachment.findMany.mockResolvedValue([
      {
        file_attachment_id: '46d2b536-111b-44fa-9a2c-9ed583b2a632',
        entity_type: 'form_i_claim',
        entity_id: claimId,
        file_id: signedFileId,
        module: 'SIGNED_FORM_I',
      },
    ])
    mockDb.form_i_claim.update.mockImplementation(async ({ data }: any) => ({
      ...baseClaimRow,
      ...data,
    }))

    const req = new NextRequest(`http://localhost/api/claims/${claimId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ signed_form_i_doc_id: signedFileId }),
    })

    const res = await claimPut(req, { params: Promise.resolve({ id: claimId }) })
    expect(res.status).toBe(200)

    expect(mockDb.form_i_claim.update).toHaveBeenCalledTimes(1)
    const updateCallArg = mockDb.form_i_claim.update.mock.calls[0][0]
    expect(updateCallArg.data.signed_form_i_doc_id).toBe(signedFileId)
    expect(updateCallArg.data.state).toBe(CLAIM_STATES.UNIT_SUBMITTED)
    // Must NOT wipe existing statutory_declarations when only signed_form_i_doc_id is submitted
    expect(updateCallArg.data.statutory_declarations).toBeUndefined()
    // Audit log must record signed Form-I submission
    expect(mockAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: ownerCitizen.id,
        metadata: expect.objectContaining({
          claim_id: claimId,
          signed_form_i_doc_id: signedFileId,
        }),
      })
    )
  })

  it('blocks tampering with non-signed fields when claim is UNIT_SUBMITTED alongside signed_form_i_doc_id', async () => {
    mockDb.form_i_claim.findUnique.mockResolvedValue({
      ...baseClaimRow,
      state: CLAIM_STATES.UNIT_SUBMITTED,
      signed_form_i_doc_id: null,
    })
    mockDb.file_attachment.findMany.mockResolvedValue([])

    const req = new NextRequest(`http://localhost/api/claims/${claimId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        signed_form_i_doc_id: signedFileId,
        claimant_name: 'Tampered Owner Name',
      }),
    })

    const res = await claimPut(req, { params: Promise.resolve({ id: claimId }) })
    expect(res.status).toBe(400)
    const json = await res.json()
    expect(json.error).toBe('Claim is locked and cannot be edited')
    expect(mockDb.form_i_claim.update).not.toHaveBeenCalled()
  })

  it('blocks overwriting signed_form_i_doc_id or editing fields once signed_form_i_doc_id is persisted', async () => {
    mockDb.form_i_claim.findUnique.mockResolvedValue({
      ...baseClaimRow,
      state: CLAIM_STATES.UNIT_SUBMITTED,
      signed_form_i_doc_id: signedFileId,
    })
    mockDb.file_attachment.findMany.mockResolvedValue([])

    const overwriteRes = await claimPut(
      new NextRequest(`http://localhost/api/claims/${claimId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ signed_form_i_doc_id: 'replacement-file-id' }),
      }),
      { params: Promise.resolve({ id: claimId }) }
    )
    expect(overwriteRes.status).toBe(400)
    expect((await overwriteRes.json()).error).toBe('Claim is locked and cannot be edited')

    // Even if state is still DRAFTING, a persisted signed_form_i_doc_id locks all field edits
    mockDb.form_i_claim.findUnique.mockResolvedValue({
      ...baseClaimRow,
      state: CLAIM_STATES.DRAFTING,
      signed_form_i_doc_id: signedFileId,
    })
    const tamperRes = await claimPut(
      new NextRequest(`http://localhost/api/claims/${claimId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ claimant_name: 'Post-Sign Tamper' }),
      }),
      { params: Promise.resolve({ id: claimId }) }
    )
    expect(tamperRes.status).toBe(400)
    expect((await tamperRes.json()).error).toBe('Claim is locked and cannot be edited')
    expect(mockDb.form_i_claim.update).not.toHaveBeenCalled()
  })

  it('blocks signed_form_i_doc_id upload in post-clearance/terminal states or when ECL approved', async () => {
    mockDb.file_attachment.findMany.mockResolvedValue([])

    for (const blockedState of [
      CLAIM_STATES.TITLE_CLEARED,
      CLAIM_STATES.PUBLISHED,
      CLAIM_STATES.PAYMENT_ELIGIBLE,
      CLAIM_STATES.PAID,
      CLAIM_STATES.REJECTED,
    ]) {
      mockDb.form_i_claim.findUnique.mockResolvedValue({
        ...baseClaimRow,
        state: blockedState,
        signed_form_i_doc_id: null,
      })

      const res = await claimPut(
        new NextRequest(`http://localhost/api/claims/${claimId}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ signed_form_i_doc_id: signedFileId }),
        }),
        { params: Promise.resolve({ id: claimId }) }
      )
      expect(res.status).toBe(400)
      expect((await res.json()).error).toBe('Claim is locked and cannot be edited')
    }

    mockDb.form_i_claim.findUnique.mockResolvedValue({
      ...baseClaimRow,
      state: CLAIM_STATES.DRAFTING,
      ecl_approval_status: WORKFLOW_STAGE.APPROVED,
      signed_form_i_doc_id: null,
    })
    const approvedRes = await claimPut(
      new NextRequest(`http://localhost/api/claims/${claimId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ signed_form_i_doc_id: signedFileId }),
      }),
      { params: Promise.resolve({ id: claimId }) }
    )
    expect(approvedRes.status).toBe(400)
    expect(mockDb.form_i_claim.update).not.toHaveBeenCalled()
  })

  it('rejects cross-citizen signed Form-I submission with 403 Forbidden and rejects privileged fields with 400', async () => {
    mockCurrentCitizen.value = {
      id: 'attacker-id',
      pan_hash: 'attacker-hash',
      owner_id: 'attacker-owner',
    }
    mockDb.form_i_claim.findUnique.mockResolvedValue({ ...baseClaimRow })
    mockDb.file_attachment.findMany.mockResolvedValue([])

    const idorRes = await claimPut(
      new NextRequest(`http://localhost/api/claims/${claimId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ signed_form_i_doc_id: signedFileId }),
      }),
      { params: Promise.resolve({ id: claimId }) }
    )
    expect(idorRes.status).toBe(403)

    mockCurrentCitizen.value = ownerCitizen
    const privRes = await claimPut(
      new NextRequest(`http://localhost/api/claims/${claimId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ signed_form_i_doc_id: signedFileId, state: 'TITLE_CLEARED' }),
      }),
      { params: Promise.resolve({ id: claimId }) }
    )
    expect(privRes.status).toBe(400)
    expect(mockDb.form_i_claim.update).not.toHaveBeenCalled()
  })

  it('PrismaClaimRepository.findById keeps signed_form_i_doc_id null in DRAFTING even when file_attachment exists', async () => {
    const repo = new PrismaClaimRepository()
    mockDb.form_i_claim.findUnique.mockResolvedValue({ ...baseClaimRow })
    mockDb.file_attachment.findMany.mockResolvedValue([
      {
        file_attachment_id: 'att-1',
        entity_type: 'form_i_claim',
        entity_id: claimId,
        file_id: signedFileId,
        module: 'SIGNED_FORM_I',
      },
    ])

    const found = await repo.findById(claimId)
    expect(found?.signed_form_i_doc_id).toBeNull()
  })
})
