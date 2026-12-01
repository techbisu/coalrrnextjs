import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { Ok } from '@/core/result/Result'

const { authorizeApi, executeStatus, executeStart } = vi.hoisted(() => ({
  authorizeApi: vi.fn(),
  executeStatus: vi.fn(),
  executeStart: vi.fn(),
}))

vi.mock('@/core/authorization/middleware/authorize', () => ({ authorizeApi }))
vi.mock('@/infrastructure/di/modules/document-engine.di', () => ({
  getDocumentInstanceStatusUseCase: { execute: executeStatus },
  startDocumentWorkspaceUseCase: { execute: executeStart },
  documentTemplateRepository: {},
  documentQueryService: {},
}))

import { GET } from '@/app/api/document-engine/workspace/route'

describe('GET /api/document-engine/workspace', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    authorizeApi.mockResolvedValue({ success: true, user: { id: 'user-1' } })
  })

  it('returns a minimal status snapshot without starting or mutating a workspace', async () => {
    executeStatus.mockResolvedValue(Ok({
      document_instance_id: 'inst-1',
      template_code: 'FORM_XVI',
      status: 'GENERATING',
      generated_docx_path: null,
      pdf_file_id: null,
      pdf_status: 'PENDING',
      signature_data_json: [],
      form_submitted_at: null,
    }))

    const response = await GET(new NextRequest(
      'http://localhost/api/document-engine/workspace?document_instance_id=inst-1&application_id=app-1'
    ))
    const body = await response.json()

    expect(response.status).toBe(200)
    expect(body.instance).toMatchObject({
      document_instance_id: 'inst-1',
      status: 'GENERATING',
      signature_data: [],
    })
    expect(executeStatus).toHaveBeenCalledWith({
      document_instance_id: 'inst-1',
      application_id: 'app-1',
    })
    expect(executeStart).not.toHaveBeenCalled()
  })

  it('rejects a missing instance ID before querying the repository', async () => {
    const response = await GET(new NextRequest('http://localhost/api/document-engine/workspace'))

    expect(response.status).toBe(400)
    expect(executeStatus).not.toHaveBeenCalled()
    expect(executeStart).not.toHaveBeenCalled()
  })

  it('rejects unknown query parameters', async () => {
    const response = await GET(new NextRequest(
      'http://localhost/api/document-engine/workspace?document_instance_id=inst-1&application_id=app-1&unexpected=value'
    ))

    expect(response.status).toBe(400)
    expect(executeStatus).not.toHaveBeenCalled()
  })
})
