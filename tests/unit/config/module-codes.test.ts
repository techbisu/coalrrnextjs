import { describe, it, expect, vi, afterEach } from 'vitest'
import {
  MODULE_CODES,
  CHECKABLE_ENTITY_TYPES,
  WORKFLOW_CODES,
  normalizeModuleCode,
  normalizeCheckableEntityType,
  resolveModuleCodeForEntityType,
} from '@/core/config/module-codes.config'

describe('resolveModuleCodeForEntityType', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('normalizes and validates explicitModuleCode against MODULE_CODES', () => {
    expect(resolveModuleCodeForEntityType('acq_land_schedule', 'LAND_SCHEDULE_CBA')).toBe(
      MODULE_CODES.LAND_SCHEDULE_CBA
    )
    expect(resolveModuleCodeForEntityType(null, 'compensation_payroll_dp')).toBe(
      MODULE_CODES.COMPENSATION_PAYROLL_DP
    )
    expect(resolveModuleCodeForEntityType(undefined, 'PAF')).toBe(MODULE_CODES.PAF_CENSUS)
    expect(resolveModuleCodeForEntityType('acq_land_schedule', 'rnr_payroll')).toBe(
      MODULE_CODES.RNR_PAYROLL
    )
    expect(resolveModuleCodeForEntityType(null, 'RNR_COLONY')).toBe(MODULE_CODES.RNR_COLONY)
    expect(resolveModuleCodeForEntityType('rnr_colony', 'rnr_colony')).toBe(
      MODULE_CODES.RNR_COLONY
    )
  })

  it('maps all known entity types to canonical MODULE_CODES', () => {
    expect(resolveModuleCodeForEntityType(CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE)).toBe(
      MODULE_CODES.LAND_SCHEDULE
    )
    expect(resolveModuleCodeForEntityType('land_schedule')).toBe(MODULE_CODES.LAND_SCHEDULE)
    expect(resolveModuleCodeForEntityType('proposal')).toBe(MODULE_CODES.LAND_SCHEDULE)
    expect(resolveModuleCodeForEntityType('acq_proposal')).toBe(MODULE_CODES.LAND_SCHEDULE)

    expect(resolveModuleCodeForEntityType(CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL)).toBe(
      MODULE_CODES.COMPENSATION_PAYROLL
    )
    expect(resolveModuleCodeForEntityType('payroll')).toBe(MODULE_CODES.COMPENSATION_PAYROLL)

    expect(resolveModuleCodeForEntityType('rnr_payroll')).toBe(MODULE_CODES.RNR_PAYROLL)
    expect(resolveModuleCodeForEntityType(CHECKABLE_ENTITY_TYPES.RNR_ALLOTMENT)).toBe(
      MODULE_CODES.RNR_ALLOTMENT
    )
    expect(resolveModuleCodeForEntityType('rnr_allotment')).toBe(MODULE_CODES.RNR_ALLOTMENT)
    expect(resolveModuleCodeForEntityType(CHECKABLE_ENTITY_TYPES.RNR_COLONY)).toBe(
      MODULE_CODES.RNR_COLONY
    )
    expect(resolveModuleCodeForEntityType('rnr_colony')).toBe(MODULE_CODES.RNR_COLONY)
    expect(resolveModuleCodeForEntityType('colony')).toBe(MODULE_CODES.RNR_COLONY)
    expect(resolveModuleCodeForEntityType('resettlement_colony')).toBe(MODULE_CODES.RNR_COLONY)
    expect(resolveModuleCodeForEntityType('rnr')).toBe(MODULE_CODES.RNR_PAYROLL)

    expect(resolveModuleCodeForEntityType('paf_family')).toBe(MODULE_CODES.PAF_CENSUS)
    expect(resolveModuleCodeForEntityType('paf_census')).toBe(MODULE_CODES.PAF_CENSUS)
    expect(resolveModuleCodeForEntityType('paf')).toBe(MODULE_CODES.PAF_CENSUS)

    expect(resolveModuleCodeForEntityType(CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION)).toBe(
      MODULE_CODES.EMPLOYMENT_APP
    )
    expect(resolveModuleCodeForEntityType('employment')).toBe(MODULE_CODES.EMPLOYMENT_APP)

    expect(resolveModuleCodeForEntityType(CHECKABLE_ENTITY_TYPES.FORM_I_CLAIM)).toBe(
      MODULE_CODES.FORM_I_CLAIM
    )
    expect(resolveModuleCodeForEntityType('claims')).toBe(MODULE_CODES.FORM_I_CLAIM)
    expect(resolveModuleCodeForEntityType('claim')).toBe(MODULE_CODES.FORM_I_CLAIM)

    expect(resolveModuleCodeForEntityType('project')).toBe(MODULE_CODES.PROJECT_MASTER)
    expect(resolveModuleCodeForEntityType('project_master')).toBe(MODULE_CODES.PROJECT_MASTER)

    expect(resolveModuleCodeForEntityType('possession')).toBe(MODULE_CODES.POSSESSION)
    expect(resolveModuleCodeForEntityType('record')).toBe(MODULE_CODES.POSSESSION)
    expect(resolveModuleCodeForEntityType('possession_record')).toBe(MODULE_CODES.POSSESSION)

    expect(resolveModuleCodeForEntityType('disbursement')).toBe(MODULE_CODES.DISBURSEMENT)
    expect(resolveModuleCodeForEntityType('disbursement_order')).toBe(MODULE_CODES.DISBURSEMENT)
  })

  it('defaults to LAND_SCHEDULE and warns on unexpected entityType or explicitModuleCode', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})

    expect(resolveModuleCodeForEntityType('unknown_entity_type')).toBe(MODULE_CODES.LAND_SCHEDULE)
    expect(warnSpy).toHaveBeenCalledTimes(1)

    expect(resolveModuleCodeForEntityType('compensation_payroll', 'BOGUS_MODULE')).toBe(
      MODULE_CODES.COMPENSATION_PAYROLL
    )
    expect(warnSpy).toHaveBeenCalledTimes(2)

    expect(resolveModuleCodeForEntityType(null, null)).toBe(MODULE_CODES.LAND_SCHEDULE)
  })

  it('normalizes RNR_COLONY module codes, workflow codes, and checkable entity types', () => {
    expect(MODULE_CODES.RNR_COLONY).toBe('RNR_COLONY')
    expect(WORKFLOW_CODES.RNR_COLONY).toBe('RNR_COLONY')
    expect(CHECKABLE_ENTITY_TYPES.RNR_COLONY).toBe('rnr_colony')
    expect(normalizeModuleCode('RNR_COLONY')).toBe('RNR_COLONY')
    expect(normalizeModuleCode('colony')).toBe('RNR_COLONY')
    expect(normalizeModuleCode('resettlement_colony')).toBe('RNR_COLONY')
    expect(normalizeCheckableEntityType('RNR_COLONY')).toBe('rnr_colony')
    expect(normalizeCheckableEntityType('colony')).toBe('rnr_colony')
    expect(normalizeCheckableEntityType('resettlement_colony')).toBe('rnr_colony')
  })
})
