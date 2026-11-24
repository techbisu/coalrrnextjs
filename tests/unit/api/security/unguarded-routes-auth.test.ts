import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

let mockCurrentUser: any = null
let mockCurrentCitizen: any = null
let mockAuthorizeApiResult: any = { success: false }
let mockAuthorizeModuleApiResult: any = { success: false }

vi.mock('@/lib/auth', () => ({
  getCurrentUser: vi.fn(() => Promise.resolve(mockCurrentUser)),
}))

vi.mock('@/lib/citizen-auth', () => ({
  getCurrentCitizen: vi.fn(() => Promise.resolve(mockCurrentCitizen)),
}))

vi.mock('@/core/authorization/middleware/authorize', () => ({
  authorizeApi: vi.fn(() => Promise.resolve(mockAuthorizeApiResult)),
  authorizeModuleApi: vi.fn(() => Promise.resolve(mockAuthorizeModuleApiResult)),
}))

vi.mock('@/infrastructure/di/Container', () => ({
  mockEdxOutcomeUseCase: {
    execute: vi.fn(() => Promise.resolve({ isFailure: false, value: { id: 'mock-exchange-1' } })),
  },
  uploadFileUseCase: {
    execute: vi.fn(() => Promise.resolve({ isSuccess: false })),
  },
  prepareFileDownloadUseCase: {
    execute: vi.fn(() => Promise.resolve({ isSuccess: false })),
  },
}))

vi.mock('@/core/workflow/services/StepTrackingService', () => ({
  stepTrackingService: {
    completeStep: vi.fn(() =>
      Promise.resolve({
        isFailure: false,
        value: { id: 'step-ack', status: 'COMPLETED' },
      })
    ),
  },
}))

vi.mock('@/lib/engines', () => ({
  DocxGeneratorEngine: {
    generate: vi.fn(() => Buffer.from('mock docx')),
  },
  PdfService: {
    convertToPdf: vi.fn(() => Promise.resolve(Buffer.from('mock pdf'))),
  },
}))

vi.mock('@/modules/document-engine/application/resolvers/FormAResolver', () => {
  return {
    FormAResolver: class {
      resolve() {
        return Promise.resolve({
          fields: { ApplicationCode: 'APP-123', NomineeName: 'Test Nominee' },
          tables: {},
        })
      }
    },
  }
})

vi.mock('@/lib/db', () => ({
  db: {
    employment_nominee_pool: {
      findUnique: vi.fn(),
    },
    land_owner: {
      findFirst: vi.fn(),
    },
    form_i_claim: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
    },
  },
}))

vi.mock('@/core/config/env', () => ({
  env: {
    NODE_ENV: 'test',
    ENABLE_DEV_ENDPOINTS: false,
  },
}))

import { GET as downloadFormAGet } from '@/app/api/claims/nomination-form-a/download/route'
import { GET as downloadFormAForwarderGet } from '@/app/api/claims/nomination-form-a/download-form-a/route'
import { GET as downloadFormDForwarderGet } from '@/app/api/claims/nomination-form-d/download-form-a/route'
import { POST as stepsCompletePost } from '@/app/api/workflow/steps/complete/route'
import { POST as devEdxMockPost } from '@/app/api/dev/edx/mock/route'
import { db } from '@/lib/db'
import { env } from '@/core/config/env'

describe('Security Route Guards: Form-A Download, Form-D Download, Workflow Complete, Dev EDX Mock', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockCurrentUser = null
    mockCurrentCitizen = null
    mockAuthorizeApiResult = {
      success: false,
      response: new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 }),
    }
    mockAuthorizeModuleApiResult = {
      success: false,
      response: new Response(JSON.stringify({ error: 'Forbidden' }), { status: 403 }),
    }
    ;(env as any).NODE_ENV = 'test'
    ;(env as any).ENABLE_DEV_ENDPOINTS = false
  })

  describe('1. Form-A and Form-D Download Endpoints', () => {
    it('rejects unauthenticated request with 401 Unauthorized', async () => {
      const req = new NextRequest('http://localhost:3000/api/claims/nomination-form-a/download?pool_id=pool-123')
      const res = await downloadFormAGet(req)
      expect(res.status).toBe(401)
    })

    it('forwarder routes export the same secure GET handler', () => {
      expect(downloadFormAForwarderGet).toBe(downloadFormAGet)
      expect(downloadFormDForwarderGet).toBe(downloadFormAGet)
    })

    it('rejects authenticated citizen who does not own the nominee pool with 403 Forbidden', async () => {
      mockCurrentCitizen = {
        id: 'cit-attacker',
        full_name: 'Attacker Citizen',
        pan_hash: 'pan-hash-attacker',
        pan_last4: '1111',
      }

      vi.mocked(db.employment_nominee_pool.findUnique).mockResolvedValue({
        pool_id: 'pool-victim',
        nominee_pan_hash: 'pan-hash-victim',
        nominee_name: 'Victim Nominee',
        owner_id: 'owner-victim',
        nominee_pool_contribution: [],
      } as any)

      const req = new NextRequest('http://localhost:3000/api/claims/nomination-form-a/download?pool_id=pool-victim')
      const res = await downloadFormAGet(req)
      expect(res.status).toBe(403)
      const text = await res.text()
      expect(text).toContain('Forbidden')
    })

    it('allows authenticated citizen who owns the nominee pool as nominee candidate', async () => {
      mockCurrentCitizen = {
        id: 'cit-legit',
        full_name: 'Legit Nominee',
        pan_hash: 'pan-hash-legit',
        pan_last4: '2222',
      }

      vi.mocked(db.employment_nominee_pool.findUnique).mockResolvedValue({
        pool_id: 'pool-legit',
        nominee_pan_hash: 'pan-hash-legit',
        nominee_name: 'Legit Nominee',
        owner_id: 'owner-landlord',
        nominee_pool_contribution: [],
      } as any)

      const req = new NextRequest('http://localhost:3000/api/claims/nomination-form-a/download?pool_id=pool-legit&format=docx')
      const res = await downloadFormAGet(req)
      expect(res.status).toBe(200)
      expect(res.headers.get('Content-Type')).toContain('officedocument')
    })

    it('allows authorized staff with proper permissions to download Form-A', async () => {
      mockAuthorizeApiResult = {
        success: true,
        user: {
          id: 'emp-1',
          name: 'Staff Officer',
          roles: ['lre_officer'],
          permissions: ['claim.view', 'employment.view'],
        },
      }

      const req = new NextRequest('http://localhost:3000/api/claims/nomination-form-a/download?pool_id=pool-any&format=docx')
      const res = await downloadFormAGet(req)
      expect(res.status).toBe(200)
    })
  })

  describe('2. POST /api/workflow/steps/complete', () => {
    it('returns 401 when caller is unauthenticated', async () => {
      mockCurrentUser = null
      const req = new Request('http://localhost:3000/api/workflow/steps/complete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          entityType: 'LAND_SCHEDULE',
          entityId: 'proj-1',
          stepGroup: 'review',
          stepKey: 'survey_complete',
        }),
      })

      const res = await stepsCompletePost(req)
      expect(res.status).toBe(401)
      const data = await res.json()
      expect(data.error).toMatch(/Authentication required/i)
    })

    it('returns 403 when user lacks workflow permissions and module edit authority', async () => {
      mockCurrentUser = {
        id: '10',
        name: 'Regular Viewer',
        roles: ['viewer'],
        permissions: ['project.view'],
      }
      mockAuthorizeModuleApiResult = {
        success: false,
        response: new Response(JSON.stringify({ error: 'Forbidden' }), { status: 403 }),
      }

      const req = new Request('http://localhost:3000/api/workflow/steps/complete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          entityType: 'LAND_SCHEDULE',
          entityId: 'proj-1',
          stepGroup: 'review',
          stepKey: 'survey_complete',
        }),
      })

      const res = await stepsCompletePost(req)
      expect(res.status).toBe(403)
    })

    it('allows completion when user has workflow permission', async () => {
      mockCurrentUser = {
        id: '25',
        name: 'Workflow Operator',
        roles: ['operator'],
        permissions: ['workflow.advance'],
      }

      const req = new Request('http://localhost:3000/api/workflow/steps/complete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          entityType: 'LAND_SCHEDULE',
          entityId: 'proj-1',
          stepGroup: 'review',
          stepKey: 'survey_complete',
        }),
      })

      const res = await stepsCompletePost(req)
      expect(res.status).toBe(200)
      const data = await res.json()
      expect(data.ok).toBe(true)
    })
  })

  describe('3. POST /api/dev/edx/mock', () => {
    it('returns 404 in production environment when dev endpoints are not explicitly enabled', async () => {
      ;(env as any).NODE_ENV = 'production'
      ;(env as any).ENABLE_DEV_ENDPOINTS = false

      const req = new NextRequest('http://localhost:3000/api/dev/edx/mock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          entityType: 'acq_land_schedule',
          entityId: 'sch-1',
          phase: 'cmd_sanction',
        }),
      })

      const res = await devEdxMockPost(req)
      expect(res.status).toBe(404)
      const data = await res.json()
      expect(data.error).toMatch(/Endpoint not found/i)
    })

    it('returns 403 in development when caller is unauthenticated', async () => {
      ;(env as any).NODE_ENV = 'development'
      mockCurrentUser = null

      const req = new NextRequest('http://localhost:3000/api/dev/edx/mock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          entityType: 'acq_land_schedule',
          entityId: 'sch-1',
          phase: 'cmd_sanction',
        }),
      })

      const res = await devEdxMockPost(req)
      expect(res.status).toBe(403)
      const data = await res.json()
      expect(data.error).toMatch(/authentication required/i)
    })

    it('returns 403 in development when user is not admin / privileged', async () => {
      ;(env as any).NODE_ENV = 'development'
      mockCurrentUser = {
        id: '99',
        name: 'Regular Officer',
        roles: ['surveyor'],
        permissions: ['proposal.view'],
      }

      const req = new NextRequest('http://localhost:3000/api/dev/edx/mock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          entityType: 'acq_land_schedule',
          entityId: 'sch-1',
          phase: 'cmd_sanction',
        }),
      })

      const res = await devEdxMockPost(req)
      expect(res.status).toBe(403)
      const data = await res.json()
      expect(data.error).toMatch(/administrative privileges required/i)
    })

    it('succeeds in development when user is admin / privileged', async () => {
      ;(env as any).NODE_ENV = 'development'
      mockCurrentUser = {
        id: '1',
        name: 'Admin User',
        roles: ['admin'],
        permissions: ['*'],
      }

      const req = new NextRequest('http://localhost:3000/api/dev/edx/mock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          entityType: 'acq_land_schedule',
          entityId: 'sch-1',
          phase: 'cmd_sanction',
        }),
      })

      const res = await devEdxMockPost(req)
      expect(res.status).toBe(200)
      const data = await res.json()
      expect(data.success).toBe(true)
    })
  })
})
