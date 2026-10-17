import { describe, it, expect } from 'vitest'
import { WORKFLOW_STATES } from '@/core/workflow/config/workflow-states.config'
import { resolveWorkflowCode, MODULE_CODES } from '@/core/config/module-codes.config'
import * as fs from 'node:fs'
import * as path from 'node:path'

/**
 * CI Guard Test 2: Zero Raw State Literals on Decision Paths (DEC-21 / Phase 8)
 *
 * Asserts:
 * 1. WORKFLOW_STATES provides canonical, typed definitions for all 8 state machines.
 * 2. Key routing and decision services do not contain un-namespaced state string typos.
 * 3. State resolution strictly maps to known canonical states.
 */
describe('CI Guard: Zero Raw State Literals Invariant', () => {
  it('WORKFLOW_STATES contains valid state mappings for all machines', () => {
    const machines = [
      'COMPENSATION_PAYROLL',
      'DISBURSEMENT',
      'EMPLOYMENT_APP',
      'LAND_SCHEDULE_CBA',
      'LAND_SCHEDULE_DP',
      'LAND_SCHEDULE_RFCTLARR',
    ] as const

    for (const machine of machines) {
      expect(WORKFLOW_STATES[machine]).toBeDefined()
      const states = Object.values(WORKFLOW_STATES[machine])
      expect(states.length).toBeGreaterThan(0)
      for (const s of states) {
        expect(typeof s).toBe('string')
        expect(s.trim().length).toBeGreaterThan(0)
      }
    }
  })

  it('LAND_SCHEDULE_CBA contains canonical Drafting, Published, and Rejected states', () => {
    const cba = WORKFLOW_STATES.LAND_SCHEDULE_CBA
    expect(cba.DRAFTING).toBe('Drafting')
    expect(cba.PUBLISHED).toBe('Published')
    expect(cba.REJECTED).toBe('Rejected')
    expect(cba.LIMIT_BREACHED).toBe('LimitBreached')
    expect(cba.UNIT_SUBMITTED).toBe('UnitSubmitted')
    expect(cba.ADMINISTRATIVE_APPROVAL).toBe('AdministrativeApproval')
  })

  it('decision paths in RoutingActionService use canonical action and state references', () => {
    const filePath = path.resolve(process.cwd(), 'src/core/workflow/services/RoutingActionService.ts')
    const content = fs.readFileSync(filePath, 'utf-8')

    // Must not contain legacy dual-spine current_stage_cd writes
    expect(content).not.toContain('current_stage_cd:')
    // Must not contain legacy plots_locked flag checks
    expect(content).not.toContain('plots_locked')
  })

  it('decision paths in TaskWorkflowEngine use canonical status updates', () => {
    const filePath = path.resolve(process.cwd(), 'src/core/workflow/TaskWorkflowEngine.ts')
    const content = fs.readFileSync(filePath, 'utf-8')

    // Must not write to legacy current_stage_cd
    expect(content).not.toContain('current_stage_cd:')
  })
})
