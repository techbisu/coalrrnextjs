import { describe, it, expect, vi } from 'vitest'
import { withAuditExtension } from '@/core/audit/extensions/PrismaAuditExtension'

describe('Document Instance Audit Extension Guard', () => {
  // defineExtension returns (client) => client.$extends(ext)
  const dummyClient = {
    $extends: (ext: any) => ext,
  }
  const extensionObject = (withAuditExtension as any)(dummyClient)
  const createFn = extensionObject.query.$allModels.create

  it('strips stray id and ensures document_instance_id is populated without unknown arguments', async () => {
    let capturedArgs: any = null

    const mockQuery = vi.fn().mockImplementation((args: any) => {
      capturedArgs = args
      return Promise.resolve({ ...args.data })
    })

    const testInput = {
      model: 'document_instance',
      args: {
        data: {
          document_instance_id: 'test-inst-uuid-123',
          template_code: 'FORM_XVI',
          application_id: 'app-uuid-456',
          status: 'DRAFT',
          id: 'stray-id-should-be-stripped',
        },
      },
      query: mockQuery,
    }

    await createFn(testInput)

    expect(capturedArgs).not.toBeNull()
    expect(capturedArgs.data.document_instance_id).toBe('test-inst-uuid-123')
    expect(capturedArgs.data.id).toBeUndefined()
    expect('id' in capturedArgs.data).toBe(false)
  })

  it('auto-assigns document_instance_id when not provided and strips id', async () => {
    let capturedArgs: any = null

    const mockQuery = vi.fn().mockImplementation((args: any) => {
      capturedArgs = args
      return Promise.resolve({ ...args.data })
    })

    const testInput = {
      model: 'document_instance',
      args: {
        data: {
          template_code: 'FORM_XVI',
          application_id: 'app-uuid-789',
          status: 'DRAFT',
          id: 'stray-legacy-id',
        },
      },
      query: mockQuery,
    }

    await createFn(testInput)

    expect(capturedArgs).not.toBeNull()
    // It should adopt the stray id as document_instance_id or generate a UUID
    expect(capturedArgs.data.document_instance_id).toBe('stray-legacy-id')
    expect(capturedArgs.data.id).toBeUndefined()
    expect('id' in capturedArgs.data).toBe(false)
  })
})
