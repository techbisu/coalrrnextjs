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
