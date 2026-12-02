/**
 * tests/unit/workflow/workflow-attachment-timeline.test.ts
 *
 * Unit tests for Workflow Action Supporting Document Attachments & Timeline Integration:
 * 1. WorkflowActionSchema validation of supporting document fields (BR-29, DEC-40)
 * 2. WorkflowSpineEngine persistence and linking of attachments in public.file_attachment
 * 3. GetWorkflowHistoryUseCase retrieval of forward details, justification, and attachment links
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { randomUUID } from 'crypto'
import { WorkflowActionSchema } from '@/shared/schemas/workflow-action.schema'
import { WorkflowSpineEngine } from '@/core/workflow/spine/engine'
import { GetWorkflowHistoryUseCase } from '@/application/use-cases/workflow/spine/GetWorkflowHistoryUseCase'
import { FLOWS } from '@/core/workflow/spine/registry'
import { GUARDS } from '@/core/workflow/spine/guards'

const SAMPLE_UUID_1 = randomUUID()
const SAMPLE_UUID_2 = randomUUID()
const SAMPLE_PROCESS_UUID = randomUUID()

describe('Workflow Action Supporting Document Attachments & Timeline Tests', () => {
  describe('WorkflowActionSchema Zod Validation', () => {
    it('accepts valid forward payload with optional supportingFileId and attachments', () => {
      const payload = {
        processId: SAMPLE_PROCESS_UUID,
        action: 'FORWARD' as const,
        toState: 'REVIEW_PENDING',
        comments: 'Forwarding proposal for higher authority approval and administrative sanction.',
        supportingFileId: SAMPLE_UUID_1,
        supportingFileIds: [SAMPLE_UUID_1, SAMPLE_UUID_2],
        attachments: [
          {
            fileId: SAMPLE_UUID_1,
            fileName: 'Supporting_Clearance.pdf',
            fileSizeKb: 256,
          },
        ],
      }

      const parsed = WorkflowActionSchema.safeParse(payload)
      expect(parsed.success).toBe(true)
      if (!parsed.success) return
      expect(parsed.data.supportingFileId).toBe(SAMPLE_UUID_1)
      expect(parsed.data.supportingFileIds).toHaveLength(2)
      expect(parsed.data.attachments).toHaveLength(1)
    })

    it('accepts empty string or omitted supportingFileId', () => {
      const payload = {
        processId: SAMPLE_PROCESS_UUID,
        action: 'FORWARD' as const,
        toState: 'REVIEW_PENDING',
        comments: 'Proceeding to next verification phase without additional files.',
        supportingFileId: '',
      }

      const parsed = WorkflowActionSchema.safeParse(payload)
      expect(parsed.success).toBe(true)
    })

    it('rejects comments shorter than 20 characters', () => {
      const payload = {
        processId: SAMPLE_PROCESS_UUID,
        action: 'FORWARD' as const,
        toState: 'REVIEW_PENDING',
        comments: 'Too short',
      }

      const parsed = WorkflowActionSchema.safeParse(payload)
      expect(parsed.success).toBe(false)
      if (parsed.success) return
      expect(parsed.error.issues[0].message).toBe('validation.workflow_justification_min_20_chars')
    })

    it('rejects invalid UUID in supportingFileId', () => {
      const payload = {
        processId: SAMPLE_PROCESS_UUID,
        action: 'FORWARD' as const,
        toState: 'REVIEW_PENDING',
        comments: 'Valid length justification for testing invalid file uuid handling.',
        supportingFileId: 'invalid-file-id-not-uuid',
      }

      const parsed = WorkflowActionSchema.safeParse(payload)
      expect(parsed.success).toBe(false)
      if (parsed.success) return
      expect(parsed.error.issues[0].message).toBe('validation.invalid_uuid')
    })
  })

  describe('WorkflowSpineEngine & GetWorkflowHistoryUseCase Attachment Flow', () => {
    let client: any
    let processes: Map<string, any>
    let actions: any[]
    let fileAttachments: any[]
    let fileRecords: Map<string, any>
    let users: any[]
    let mockEventBus: any
    let engine: WorkflowSpineEngine

    beforeEach(() => {
      processes = new Map<string, any>()
      actions = []
      fileAttachments = []
      fileRecords = new Map<string, any>([
        [
          SAMPLE_UUID_1,
          {
            file_id: SAMPLE_UUID_1,
            original_name: 'Sanction_Order.pdf',
            file_size_bytes: 1048576,
          },
        ],
        [
          SAMPLE_UUID_2,
          {
            file_id: SAMPLE_UUID_2,
            original_name: 'Field_Inspection_Report.png',
            file_size_bytes: 524288,
          },
        ],
      ])
      users = [
        { user_id: 101, full_name: 'Rajesh Kumar', email: 'rajesh@coal.in' },
        { user_id: 102, full_name: 'Anita Sharma', email: 'anita@coal.in' },
      ]
      mockEventBus = {
        publish: vi.fn(async () => {}),
      }

      client = {
        process: {
          findFirst: vi.fn(async ({ where }: any) => {
            for (const p of processes.values()) {
              let match = true
              if (where.entity_type && p.entity_type !== where.entity_type) match = false
              if (where.entity_id && p.entity_id !== where.entity_id) match = false
              if (where.flow_code && p.flow_code !== where.flow_code) match = false
              if (match) return { ...p }
            }
            return null
          }),
          findUnique: vi.fn(async ({ where }: any) => {
            const p = processes.get(where.id)
            return p ? { ...p } : null
          }),
          create: vi.fn(async ({ data }: any) => {
            const id = data.id ?? `proc-${Date.now()}`
            const record = {
              id,
              entity_type: data.entity_type,
              entity_id: data.entity_id,
              flow_code: data.flow_code,
              state: data.state,
              claimed_by: data.claimed_by ?? null,
              pending_review: data.pending_review ?? null,
              state_entered_at: new Date(),
              created_at: new Date(),
            }
            processes.set(id, record)
            return { ...record }
          }),
          update: vi.fn(async ({ where, data }: any) => {
            const p = processes.get(where.id)
            if (!p) throw new Error('Process not found')
            const updated = { ...p, ...data }
            processes.set(where.id, updated)
            return { ...updated }
          }),
        },
        workflow_action: {
          create: vi.fn(async ({ data }: any) => {
            const id = `act-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
            const record = {
              id,
              process_id: data.process_id,
              action: data.action,
              from_state: data.from_state,
              to_state: data.to_state,
              actor_id: data.actor_id,
              justification: data.justification,
              recommendation: data.recommendation ?? null,
              in_reply_to: data.in_reply_to ?? null,
              meta: data.meta ?? {},
              created_at: new Date(),
            }
            actions.push(record)
            return { ...record }
          }),
          findMany: vi.fn(async ({ where }: any) => {
            return actions.filter((a) => a.process_id === where.process_id)
          }),
        },
        file_attachment: {
          create: vi.fn(async ({ data }: any) => {
            const record = { ...data }
            fileAttachments.push(record)
            return record
          }),
          findMany: vi.fn(async ({ where }: any) => {
            let list = [...fileAttachments]
            if (where?.entity_type) {
              list = list.filter((fa) => fa.entity_type === where.entity_type)
            }
            if (where?.entity_id?.in) {
              list = list.filter((fa) => where.entity_id.in.includes(fa.entity_id))
            }
            return list.map((fa) => {
              const rec = fileRecords.get(fa.file_id)
              return {
                ...fa,
                file_record: rec ? { ...rec } : undefined,
              }
            })
          }),
        },
        file_record: {
          findMany: vi.fn(async ({ where }: any) => {
            const ids = where?.file_id?.in || []
            return ids.map((id: string) => fileRecords.get(id)).filter(Boolean)
          }),
        },
        user: {
          findMany: vi.fn(async ({ where }: any) => {
            if (where?.user_id?.in) {
              return users.filter((u) => where.user_id.in.includes(u.user_id))
            }
            return users
          }),
        },
        $transaction: vi.fn(async (cb: (tx: any) => Promise<any>) => cb(client)),
      }

      engine = new WorkflowSpineEngine({
        prisma: client,
        flows: FLOWS as any,
        guards: GUARDS,
        eventBus: mockEventBus,
      })
    })

    it('persists attachments to file_attachment when forwarding with supporting files', async () => {
      const procRes = await engine.createProcess({
        entityType: 'project',
        entityId: 'PRJ-ATTACH-001',
        flowCode: 'PROJECT_MASTER',
      })
      expect(procRes.isSuccess).toBe(true)
      if (!procRes.isSuccess) return
      const procId = procRes.value.id

      const routeRes = await engine.route({
        processId: procId,
        action: 'FORWARD',
        toState: 'REVIEW_PENDING',
        actorId: 101,
        actorRoles: ['ProjectOfficer'],
        justification: 'Baseline project dossier verified and forwarded with supporting sanction files.',
        meta: {
          supportingFileId: SAMPLE_UUID_1,
          supportingFileIds: [SAMPLE_UUID_1, SAMPLE_UUID_2],
          attachments: [
            {
              fileId: SAMPLE_UUID_1,
              fileName: 'Sanction_Order.pdf',
            },
            {
              fileId: SAMPLE_UUID_2,
              fileName: 'Field_Inspection_Report.png',
            },
          ],
        },
      })

      expect(routeRes.isSuccess).toBe(true)
      expect(fileAttachments).toHaveLength(2)
      expect(fileAttachments[0].entity_type).toBe('workflow_action')
      expect(fileAttachments[0].file_id).toBe(SAMPLE_UUID_1)
      expect(fileAttachments[1].file_id).toBe(SAMPLE_UUID_2)
    })

    it('GetWorkflowHistoryUseCase returns forwarded details, justification, and attachment links', async () => {
      const procRes = await engine.createProcess({
        entityType: 'project',
        entityId: 'PRJ-TIMELINE-002',
        flowCode: 'PROJECT_MASTER',
      })
      expect(procRes.isSuccess).toBe(true)
      if (!procRes.isSuccess) return
      const procId = procRes.value.id

      const justification = 'Forwarding proposal with attached land survey and environmental clearances.'
      const routeRes = await engine.route({
        processId: procId,
        action: 'FORWARD',
        toState: 'REVIEW_PENDING',
        actorId: 101,
        actorRoles: ['ProjectOfficer'],
        justification,
        meta: {
          supportingFileId: SAMPLE_UUID_1,
          attachments: [
            {
              fileId: SAMPLE_UUID_1,
              fileName: 'Sanction_Order.pdf',
            },
          ],
        },
      })
      expect(routeRes.isSuccess).toBe(true)

      const useCase = new GetWorkflowHistoryUseCase({
        prisma: client,
        engine,
      })

      const historyRes = await useCase.execute({ processId: procId })
      expect(historyRes.isSuccess).toBe(true)
      if (!historyRes.isSuccess) return

      expect(historyRes.value).toHaveLength(1)
      const actionItem = historyRes.value[0]

      // Verify Forward details
      expect(actionItem.action).toBe('FORWARD')
      expect(actionItem.action_type).toBe('FORWARD')
      expect(actionItem.fromState).toBe('DRAFT')
      expect(actionItem.toState).toBe('REVIEW_PENDING')
      expect(actionItem.actorId).toBe(101)
      expect(actionItem.actorName).toBe('Rajesh Kumar')
      expect(actionItem.justification).toBe(justification)

      // Verify Attachment links
      expect(actionItem.attachments).toBeDefined()
      expect(actionItem.attachments).toHaveLength(1)
      const att = actionItem.attachments![0]
      expect(att.fileId).toBe(SAMPLE_UUID_1)
      expect(att.fileName).toBe('Sanction_Order.pdf')
      expect(att.file_record?.original_name).toBe('Sanction_Order.pdf')
    })
  })
})
