import { describe, it, expect } from 'vitest'
import {
  MODULE_CODES,
  WORKFLOW_CODES,
  resolveWorkflowCode,
} from '@/core/config/module-codes.config'

describe('resolveWorkflowCode — canonical namespace (LAND_SCHEDULE_CBA/DP/RFCTLARR)', () => {
  it('maps numeric mode ids to the three seeded machines', () => {
    expect(resolveWorkflowCode(MODULE_CODES.LAND_SCHEDULE, 1)).toBe('LAND_SCHEDULE_CBA')
    expect(resolveWorkflowCode(MODULE_CODES.LAND_SCHEDULE, 2)).toBe('LAND_SCHEDULE_RFCTLARR')
    expect(resolveWorkflowCode(MODULE_CODES.LAND_SCHEDULE, 6)).toBe('LAND_SCHEDULE_DP')
  })

  it('rides modes 3/4/5 (govt transfer, lease, forest diversion) on the DP machine', () => {
    for (const mode of [3, 4, 5]) {
      expect(resolveWorkflowCode(MODULE_CODES.LAND_SCHEDULE, mode)).toBe('LAND_SCHEDULE_DP')
    }
  })

  it('accepts numeric strings like "6"', () => {
    expect(resolveWorkflowCode(MODULE_CODES.LAND_SCHEDULE, '6')).toBe('LAND_SCHEDULE_DP')
  })

  it('accepts mode-name aliases and full machine codes', () => {
    expect(resolveWorkflowCode(MODULE_CODES.LAND_SCHEDULE, 'cba')).toBe('LAND_SCHEDULE_CBA')
    expect(resolveWorkflowCode(MODULE_CODES.LAND_SCHEDULE, 'cba_act')).toBe('LAND_SCHEDULE_CBA')
    expect(resolveWorkflowCode(MODULE_CODES.LAND_SCHEDULE, 'rfctlarr')).toBe('LAND_SCHEDULE_RFCTLARR')
    expect(resolveWorkflowCode(MODULE_CODES.LAND_SCHEDULE, 'dp')).toBe('LAND_SCHEDULE_DP')
    expect(resolveWorkflowCode(MODULE_CODES.LAND_SCHEDULE, 'direct_purchase')).toBe('LAND_SCHEDULE_DP')
    expect(resolveWorkflowCode(MODULE_CODES.LAND_SCHEDULE, 'LAND_SCHEDULE_DP')).toBe('LAND_SCHEDULE_DP')
  })

  it('is case/whitespace tolerant', () => {
    expect(resolveWorkflowCode(MODULE_CODES.LAND_SCHEDULE, '  DP  ')).toBe('LAND_SCHEDULE_DP')
    expect(resolveWorkflowCode(MODULE_CODES.LAND_SCHEDULE, 'Cba_Act')).toBe('LAND_SCHEDULE_CBA')
  })

  it('throws for LAND_SCHEDULE modes with no seeded machine (fail loud)', () => {
    for (const mode of [7, 8, 9, 99]) {
      expect(() => resolveWorkflowCode(MODULE_CODES.LAND_SCHEDULE, mode)).toThrowError(
        /WORKFLOW_CODE_UNRESOLVED/
      )
    }
  })

  it('throws for unknown LAND_SCHEDULE alias strings (fail loud)', () => {
    expect(() => resolveWorkflowCode(MODULE_CODES.LAND_SCHEDULE, 'warp_drive')).toThrowError(
      /WORKFLOW_CODE_UNRESOLVED/
    )
  })

  it('returns the base module code when no mode is given', () => {
    expect(resolveWorkflowCode(MODULE_CODES.LAND_SCHEDULE)).toBe('LAND_SCHEDULE')
    expect(resolveWorkflowCode(MODULE_CODES.LAND_SCHEDULE, undefined)).toBe('LAND_SCHEDULE')
  })

  it('passes other modules through untouched', () => {
    expect(resolveWorkflowCode(MODULE_CODES.PAF_CENSUS, 1)).toBe('PAF_CENSUS_1')
    expect(resolveWorkflowCode('PAF_CENSUS')).toBe('PAF_CENSUS')
  })

  it('exposes the canonical machine codes as constants', () => {
    expect(WORKFLOW_CODES.LAND_SCHEDULE_CBA).toBe('LAND_SCHEDULE_CBA')
    expect(WORKFLOW_CODES.LAND_SCHEDULE_DP).toBe('LAND_SCHEDULE_DP')
    expect(WORKFLOW_CODES.LAND_SCHEDULE_RFCTLARR).toBe('LAND_SCHEDULE_RFCTLARR')
  })
})
