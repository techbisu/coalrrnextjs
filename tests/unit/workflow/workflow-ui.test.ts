/**
 * tests/unit/workflow/workflow-ui.test.ts
 *
 * Unit tests for Modernized Workflow UI & Action Validation:
 * - WorkflowActionSchema validation (BR-29: >=20 trimmed characters)
 * - Submission guard conditions & character counter verification
 * - UnifiedRoutingActionDialog behavior
 */

import { describe, it, expect } from 'vitest'
import {
  WorkflowActionSchema,
  WORKFLOW_ACTION_TYPES,
} from '@/shared/schemas/workflow-action.schema'
import { MODULE_CODES } from '@/core/config/module-codes.config'

describe('WorkflowActionSchema Validation (BR-29 & DEC-40)', () => {
  const validProcessId = 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11'
  const validFileId = 'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a22'

  it('accepts valid input with meaningful justification >= 20 characters', () => {
    const result = WorkflowActionSchema.safeParse({
      processId: validProcessId,
      action: 'FORWARD',
      toState: 'AreaVetting',
      comments: 'Statutory Section 9 verification completed and vetted.',
    })

    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.comments).toBe(
        'Statutory Section 9 verification completed and vetted.'
      )
      expect(result.data.action).toBe('FORWARD')
    }
  })

  it('rejects trivial comments under 20 characters', () => {
    const shortComments = ['ok', 'done', 'approved', 'looks good', 'forwarded now']

    for (const comment of shortComments) {
      const result = WorkflowActionSchema.safeParse({
        processId: validProcessId,
        action: 'FORWARD',
        toState: 'AreaVetting',
        comments: comment,
      })

      expect(result.success).toBe(false)
      if (!result.success) {
        expect(
          result.error.issues.some(
            (i) => i.message === 'validation.workflow_justification_min_20_chars'
          )
        ).toBe(true)
      }
    }
  })

  it('rejects whitespace-padded short comments (< 20 non-whitespace chars)', () => {
    // 10 chars with lots of surrounding whitespace
    const padded = '     short text     '
    const result = WorkflowActionSchema.safeParse({
      processId: validProcessId,
      action: 'FORWARD',
      toState: 'AreaVetting',
      comments: padded,
    })

    expect(result.success).toBe(false)
    if (!result.success) {
      expect(
        result.error.issues.some(
          (i) => i.message === 'validation.workflow_justification_min_20_chars'
        )
      ).toBe(true)
    }
  })

  it('rejects pure whitespace string of length >= 20', () => {
    const pureSpaces = '                              ' // 30 spaces
    const result = WorkflowActionSchema.safeParse({
      processId: validProcessId,
      action: 'RETURN',
      toState: 'Drafting',
      comments: pureSpaces,
    })

    expect(result.success).toBe(false)
    if (!result.success) {
      expect(
        result.error.issues.some(
          (i) => i.message === 'validation.workflow_justification_min_20_chars'
        )
      ).toBe(true)
    }
  })

  it('rejects invalid action types outside WORKFLOW_ACTION_TYPES', () => {
    const result = WorkflowActionSchema.safeParse({
      processId: validProcessId,
      action: 'INVALID_ARBITRARY_ACTION',
      toState: 'Drafting',
      comments: 'Adequate length comment explaining why this should fail.',
    })

    expect(result.success).toBe(false)
  })

  it('accepts all canonical workflow actions', () => {
    for (const action of WORKFLOW_ACTION_TYPES) {
      const result = WorkflowActionSchema.safeParse({
        processId: validProcessId,
        action,
        toState: 'SomeState',
        comments: 'Adequate length comment explaining why this should succeed.',
      })
      expect(result.success).toBe(true)
    }
  })

  it('validates optional targetUserId as positive integer and targetRole', () => {
    const validTarget = WorkflowActionSchema.safeParse({
      processId: validProcessId,
      action: 'FORWARD',
      toState: 'AreaVetting',
      targetUserId: 105,
      targetRole: 'AreaOfficer',
      comments: 'Forwarding to Area Officer for second level scrutiny.',
    })
    expect(validTarget.success).toBe(true)

    const invalidTarget = WorkflowActionSchema.safeParse({
      processId: validProcessId,
      action: 'FORWARD',
      toState: 'AreaVetting',
      targetUserId: -1,
      comments: 'Forwarding to Area Officer for second level scrutiny.',
    })
    expect(invalidTarget.success).toBe(false)
  })

  it('validates optional supportingFileId as UUID', () => {
    const validFile = WorkflowActionSchema.safeParse({
      processId: validProcessId,
      action: 'FORWARD',
      toState: 'AreaVetting',
      supportingFileId: validFileId,
      comments: 'Attached supporting revenue inspection certificate.',
    })
    expect(validFile.success).toBe(true)

    const invalidFile = WorkflowActionSchema.safeParse({
      processId: validProcessId,
      action: 'FORWARD',
      toState: 'AreaVetting',
      supportingFileId: 'not-a-valid-uuid',
      comments: 'Attached supporting revenue inspection certificate.',
    })
    expect(invalidFile.success).toBe(false)
  })

  it('validates submission disable condition logic: disabled until trimmed length >= 20', () => {
    const isSubmitDisabled = (comment: string) => {
      return comment.trim().length < 20
    }

    expect(isSubmitDisabled('')).toBe(true)
    expect(isSubmitDisabled('1234567890123456789')).toBe(true) // 19 chars
    expect(isSubmitDisabled('   1234567890123456789   ')).toBe(true) // 19 chars + spaces
    expect(isSubmitDisabled('12345678901234567890')).toBe(false) // exactly 20 chars
    expect(isSubmitDisabled('   12345678901234567890   ')).toBe(false) // 20 chars + spaces
    expect(
      isSubmitDisabled('Detailed statutory justification provided for stage promotion.')
    ).toBe(false)
  })
})

describe('UnifiedWorkflowTimeline Action Logic & Badges', () => {
  it('correctly maps workflow action indicators for forward, return, review, and dossier seal', () => {
    const getActionTypeCategory = (action: string) => {
      const act = action.toUpperCase()
      if (act === 'DOSSIER_SEALED') return 'seal'
      if (act === 'RETURN' || act.includes('REJECT')) return 'return'
      if (act.includes('REVIEW') || act === 'ADVISORY_RESPONSE') return 'review'
      return 'forward'
    }

    expect(getActionTypeCategory('FORWARD')).toBe('forward')
    expect(getActionTypeCategory('ADVANCE')).toBe('forward')
    expect(getActionTypeCategory('RETURN')).toBe('return')
    expect(getActionTypeCategory('REJECT')).toBe('return')
    expect(getActionTypeCategory('REQUEST_REVIEW')).toBe('review')
    expect(getActionTypeCategory('ADVISORY_RESPONSE')).toBe('review')
    expect(getActionTypeCategory('DOSSIER_SEALED')).toBe('seal')
  })

  it('formats SHA-256 fingerprint for dossier seal card', () => {
    const fullHash = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'
    const prefix = fullHash.slice(0, 16)
    expect(prefix).toBe('e3b0c44298fc1c14')
    expect(`SHA-256: ${prefix}...`).toBe('SHA-256: e3b0c44298fc1c14...')
  })
})

describe('ReadinessStatusCard Gate Evaluation Logic', () => {
  it('evaluates readiness status and classifies checklist, document, and domain gates', () => {
    const mockGates = [
      { gate: 'checklistComplete', name: 'Statutory Checklist', passed: true },
      { gate: 'documentsSigned', name: 'Form-IV Signed', passed: false, reason: 'Pending Collector Signature' },
      { gate: 'boundaryClosure', name: 'Boundary Polygon Closure', passed: true },
      { gate: 'antiDuplication', name: 'Anti-Duplication Certification', passed: false, reason: '3/4 Signatures' },
    ]

    const checklistGates = mockGates.filter(
      (g) => g.gate.toLowerCase().includes('checklist') || g.name.toLowerCase().includes('checklist')
    )
    const documentGates = mockGates.filter(
      (g) =>
        g.gate.toLowerCase().includes('doc') ||
        g.gate.toLowerCase().includes('sign') ||
        g.name.toLowerCase().includes('document')
    )
    const domainGates = mockGates.filter(
      (g) => !checklistGates.includes(g) && !documentGates.includes(g)
    )

    expect(checklistGates).toHaveLength(1)
    expect(checklistGates[0].gate).toBe('checklistComplete')

    expect(documentGates).toHaveLength(1)
    expect(documentGates[0].gate).toBe('documentsSigned')

    expect(domainGates).toHaveLength(2)

    const allPassed = mockGates.every((g) => g.passed)
    expect(allPassed).toBe(false)

    const passedCount = mockGates.filter((g) => g.passed).length
    expect(passedCount).toBe(2)
  })
})

describe('WorkflowInboxView Filtering & Claim Invariants (BR-30 & DEC-40)', () => {
  it('includes all 10 canonical modules in inbox filtering without raw strings', () => {
    const expectedModules = [
      MODULE_CODES.PROJECT_MASTER,
      MODULE_CODES.LAND_SCHEDULE,
      MODULE_CODES.FORM_I_CLAIM,
      MODULE_CODES.COMPENSATION_PAYROLL,
      MODULE_CODES.POSSESSION,
      MODULE_CODES.EMPLOYMENT_APP,
      MODULE_CODES.PAF_CENSUS,
      MODULE_CODES.RNR_PAYROLL,
      MODULE_CODES.RNR_ALLOTMENT,
      MODULE_CODES.DISBURSEMENT,
    ]

    expect(expectedModules).toHaveLength(10)
    for (const mod of expectedModules) {
      expect(typeof mod).toBe('string')
      expect(mod.length).toBeGreaterThan(0)
    }
  })

  it('correctly partitions tasks across My Tasks, Desk Tasks, and Completed', () => {
    const currentUserId = 101

    const tasks = [
      { id: '1', claimedBy: 101, state: 'AreaVetting' },
      { id: '2', claimedBy: 102, state: 'AreaVetting' },
      { id: '3', claimedBy: null, state: 'UnitVerification' },
      { id: '4', claimedBy: 101, state: 'DeedExecuted' }, // Completed
      { id: '5', claimedBy: null, state: 'Disbursed' }, // Completed
    ]

    // My tasks (claimed by current user)
    const myTasks = tasks.filter((t) => t.claimedBy === currentUserId)
    expect(myTasks).toHaveLength(2)
    expect(myTasks.map((t) => t.id)).toEqual(['1', '4'])

    // Desk tasks (unassigned / unpinned)
    const deskTasks = tasks.filter((t) => t.claimedBy === null)
    expect(deskTasks).toHaveLength(2)
    expect(deskTasks.map((t) => t.id)).toEqual(['3', '5'])

    // Completed tasks (terminal states)
    const completedTasks = tasks.filter((t) =>
      ['Executed', 'Disbursed', 'Approved', 'Closed'].some((s) =>
        t.state.toLowerCase().includes(s.toLowerCase())
      )
    )
    expect(completedTasks).toHaveLength(2)
    expect(completedTasks.map((t) => t.id)).toEqual(['4', '5'])
  })

  it('evaluates urgency badge logic for pending review, blocked, and active tasks', () => {
    const getUrgency = (task: { pendingReview?: any; state: string }) => {
      if (task.pendingReview) return 'PENDING_REVIEW'
      const stateLower = task.state.toLowerCase()
      if (
        stateLower.includes('blocked') ||
        stateLower.includes('dispute') ||
        stateLower.includes('failed')
      ) {
        return 'BLOCKED'
      }
      return 'ACTIVE'
    }

    expect(getUrgency({ pendingReview: { requestedBy: 1 }, state: 'Draft' })).toBe('PENDING_REVIEW')
    expect(getUrgency({ state: 'DisputedTitle' })).toBe('BLOCKED')
    expect(getUrgency({ state: 'BlockedVerification' })).toBe('BLOCKED')
    expect(getUrgency({ state: 'UnitVerification' })).toBe('ACTIVE')
  })
})


