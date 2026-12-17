import { describe, it, expect } from 'vitest'
import {
  assertPayrollAcqModeConsistent,
  freezeTriggerEventForMode,
  normalizeFreezeTriggerEvent,
  resolveAcqModeAlias,
  resolveRnrModeSummary,
} from '@/lib/utils/acq-mode'
import { ACQ_MODE_ID } from '@/core/config/module-codes.config'

describe('acq-mode — entitlement framework resolution', () => {
  it('maps the canonical numeric acq_mode_id values to their framework', () => {
    expect(resolveAcqModeAlias(ACQ_MODE_ID.CBA)).toBe('CBA')
    expect(resolveAcqModeAlias(ACQ_MODE_ID.RFCTLARR)).toBe('RFCTLARR')
    expect(resolveAcqModeAlias(ACQ_MODE_ID.DIRECT_PURCHASE)).toBe('DP')
  })

  it('collapses every DP-style mode to the consolidated DP framework', () => {
    expect(resolveAcqModeAlias(ACQ_MODE_ID.GOVT_TRANSFER)).toBe('DP')
    expect(resolveAcqModeAlias(ACQ_MODE_ID.LEASE_GOVT)).toBe('DP')
    expect(resolveAcqModeAlias(ACQ_MODE_ID.FOREST_DIVERSION)).toBe('DP')
  })

  it('accepts mode-name aliases and bigint ids', () => {
    expect(resolveAcqModeAlias('CBA')).toBe('CBA')
    expect(resolveAcqModeAlias('rfctlarr')).toBe('RFCTLARR')
    expect(resolveAcqModeAlias(BigInt(ACQ_MODE_ID.RFCTLARR))).toBe('RFCTLARR')
  })

  it('fails loud instead of guessing a framework', () => {
    expect(() => resolveAcqModeAlias(null)).toThrow('ACQ_MODE_UNRESOLVED')
    expect(() => resolveAcqModeAlias(undefined)).toThrow('ACQ_MODE_UNRESOLVED')
    expect(() => resolveAcqModeAlias('')).toThrow('ACQ_MODE_UNRESOLVED')
    expect(() => resolveAcqModeAlias(ACQ_MODE_ID.LEASE_TENANCY)).toThrow(
      'WORKFLOW_CODE_UNRESOLVED'
    )
  })
})

describe('acq-mode — payroll/proposal mode consistency', () => {
  it('accepts a payroll anchored to its proposal mode and returns that mode', () => {
    expect(
      assertPayrollAcqModeConsistent({
        proposal_mode_id: ACQ_MODE_ID.CBA,
        payroll_mode_id: ACQ_MODE_ID.CBA,
        subject: "payroll 'RNR-1'",
      })
    ).toBe(ACQ_MODE_ID.CBA)
    // Legacy rows may leave the column NULL; the proposal still decides.
    expect(
      assertPayrollAcqModeConsistent({
        proposal_mode_id: BigInt(ACQ_MODE_ID.RFCTLARR),
        payroll_mode_id: null,
        is_rfctlarr_mode: true,
        subject: "payroll 'RNR-2'",
      })
    ).toBe(ACQ_MODE_ID.RFCTLARR)
  })

  it('rejects a payroll whose own mode contradicts its proposal', () => {
    expect(() =>
      assertPayrollAcqModeConsistent({
        proposal_mode_id: ACQ_MODE_ID.CBA,
        payroll_mode_id: ACQ_MODE_ID.DIRECT_PURCHASE,
        subject: "payroll 'RNR-3'",
      })
    ).toThrow('ACQ_MODE_CONFLICT')

    expect(() =>
      assertPayrollAcqModeConsistent({
        proposal_mode_id: ACQ_MODE_ID.DIRECT_PURCHASE,
        payroll_mode_id: ACQ_MODE_ID.GOVT_TRANSFER,
        subject: "payroll 'RNR-3b'",
      })
    ).toThrow('ACQ_MODE_CONFLICT')
  })

  it('accepts a Direct Purchase proposal with matching or omitted payroll mode', () => {
    expect(
      assertPayrollAcqModeConsistent({
        proposal_mode_id: ACQ_MODE_ID.DIRECT_PURCHASE,
        payroll_mode_id: ACQ_MODE_ID.DIRECT_PURCHASE,
        is_rfctlarr_mode: false,
        subject: "payroll 'RNR-DP-1'",
      })
    ).toBe(ACQ_MODE_ID.DIRECT_PURCHASE)

    expect(
      assertPayrollAcqModeConsistent({
        proposal_mode_id: ACQ_MODE_ID.DIRECT_PURCHASE,
        payroll_mode_id: null,
        subject: "payroll 'RNR-DP-2'",
      })
    ).toBe(ACQ_MODE_ID.DIRECT_PURCHASE)
  })

  it('rejects an is_rfctlarr_mode flag its proposal does not support', () => {
    expect(() =>
      assertPayrollAcqModeConsistent({
        proposal_mode_id: ACQ_MODE_ID.CBA,
        is_rfctlarr_mode: true,
        subject: "payroll 'RNR-4'",
      })
    ).toThrow('ACQ_MODE_CONFLICT')
  })

  it('fails closed when the proposal carries no mode', () => {
    expect(() =>
      assertPayrollAcqModeConsistent({
        proposal_mode_id: null,
        payroll_mode_id: ACQ_MODE_ID.CBA,
        subject: "payroll 'RNR-5'",
      })
    ).toThrow('ACQ_MODE_UNRESOLVED')
  })
})

describe('acq-mode — resolveRnrModeSummary (UI derivation)', () => {
  it('derives DP summary and false RFCTLARR flag for Direct Purchase', () => {
    expect(resolveRnrModeSummary(ACQ_MODE_ID.DIRECT_PURCHASE)).toEqual({
      acq_mode_id: ACQ_MODE_ID.DIRECT_PURCHASE,
      alias: 'DP',
      is_rfctlarr_mode: false,
    })
  })

  it('derives RFCTLARR summary and true RFCTLARR flag for RFCTLARR', () => {
    expect(resolveRnrModeSummary(ACQ_MODE_ID.RFCTLARR)).toEqual({
      acq_mode_id: ACQ_MODE_ID.RFCTLARR,
      alias: 'RFCTLARR',
      is_rfctlarr_mode: true,
    })
  })

  it('derives CBA summary and false RFCTLARR flag for CBA', () => {
    expect(resolveRnrModeSummary(ACQ_MODE_ID.CBA)).toEqual({
      acq_mode_id: ACQ_MODE_ID.CBA,
      alias: 'CBA',
      is_rfctlarr_mode: false,
    })
  })

  it('returns empty summary without error when mode is omitted', () => {
    expect(resolveRnrModeSummary(null)).toEqual({
      acq_mode_id: null,
      alias: null,
      is_rfctlarr_mode: false,
    })
    expect(resolveRnrModeSummary(undefined)).toEqual({
      acq_mode_id: null,
      alias: null,
      is_rfctlarr_mode: false,
    })
  })

  it('returns error for unsupported acquisition modes without throwing', () => {
    const summary = resolveRnrModeSummary(ACQ_MODE_ID.LEASE_TENANCY)
    expect(summary.acq_mode_id).toBe(ACQ_MODE_ID.LEASE_TENANCY)
    expect(summary.alias).toBeNull()
    expect(summary.is_rfctlarr_mode).toBe(false)
    expect(summary.error).toContain('WORKFLOW_CODE_UNRESOLVED')
  })
})

describe('acq-mode — canonical chk_sf_event satellite freeze triggers', () => {
  it('maps acquisition mode ids to DB-valid chk_sf_event codes', () => {
    expect(freezeTriggerEventForMode(ACQ_MODE_ID.CBA)).toBe('S9_NOTIFIED')
    expect(freezeTriggerEventForMode(ACQ_MODE_ID.RFCTLARR)).toBe('S19_NOTIFIED')
    expect(freezeTriggerEventForMode(ACQ_MODE_ID.DIRECT_PURCHASE)).toBe('DEED_EXECUTED')
  })

  it('normalizes legacy and milestone aliases to S9_NOTIFIED / S19_NOTIFIED / DEED_EXECUTED', () => {
    expect(normalizeFreezeTriggerEvent('CBA_SEC_9')).toBe('S9_NOTIFIED')
    expect(normalizeFreezeTriggerEvent('SECTION_9_NOTIFICATION')).toBe('S9_NOTIFIED')
    expect(normalizeFreezeTriggerEvent('RFCTLARR_SEC_19')).toBe('S19_NOTIFIED')
    expect(normalizeFreezeTriggerEvent('SEC_19_NOTIFIED')).toBe('S19_NOTIFIED')
    expect(normalizeFreezeTriggerEvent('RFT_S19_NOTIFIED')).toBe('S19_NOTIFIED')
    expect(normalizeFreezeTriggerEvent('DP_DEED_EXECUTED')).toBe('DEED_EXECUTED')
    expect(normalizeFreezeTriggerEvent('SALE_DEED_REGISTRATION')).toBe('DEED_EXECUTED')
    expect(normalizeFreezeTriggerEvent('UNRECOGNIZED_EVENT', ACQ_MODE_ID.RFCTLARR)).toBe('S19_NOTIFIED')
    expect(normalizeFreezeTriggerEvent('UNRECOGNIZED_EVENT')).toBe('S9_NOTIFIED')
  })
})
