import { describe, it, expect } from 'vitest'
import { assertPayrollAcqModeConsistent, resolveAcqModeAlias } from '@/lib/utils/acq-mode'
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
