/**
 * Disbursement & Permanent Ledger Module Configuration.
 *
 * Single source of truth for disbursement business constants, pagination,
 * limits, statuses, order types, and workflow transition settings.
 */

export const disbursementConfig = {
  // Order types
  orderTypes: {
    LAND: 'LAND',
    RNR: 'RNR',
    COMBINED: 'COMBINED',
    TRIBUNAL: 'TRIBUNAL',
    ANNUITY: 'ANNUITY',
    COLLECTOR_DEPOSIT: 'COLLECTOR_DEPOSIT',
    TREASURY_ESCROW: 'TREASURY_ESCROW',
  } as const,

  // Payee types
  payeeTypes: {
    INDIVIDUAL: 'INDIVIDUAL',
    LEGAL_HEIR: 'LEGAL_HEIR',
    TRIBUNAL: 'TRIBUNAL',
    GOVERNMENT: 'GOVERNMENT',
    INSTITUTIONAL: 'INSTITUTIONAL',
    COLLECTOR_ESCROW: 'COLLECTOR_ESCROW',
  } as const,

  // Institutional department & routing codes (Mode 4 / Forest & Statutory)
  institutionalDeptCodes: {
    FOREST_DEPT_NPV: 'FOREST_DEPT_NPV',
    CAMPA_CA: 'CAMPA_CA',
  } as const,

  // Order statuses
  orderStatuses: {
    DRAFT: 'DRAFT',
    CONVERGENCE_VERIFIED: 'CONVERGENCE_VERIFIED',
    FINANCE_APPROVED: 'FINANCE_APPROVED',
    RELEASED: 'RELEASED',
    SETTLED: 'SETTLED',
    EXECUTED: 'EXECUTED',
    RECONCILED: 'RECONCILED',
    FAILED_EXECUTION: 'FAILED_EXECUTION',
  } as const,

  // RTGS status
  rtgsStatuses: {
    PENDING: 'PENDING',
    RELEASED: 'RELEASED',
    SETTLED: 'SETTLED',
    CONFIRMED: 'CONFIRMED',
    FAILED: 'FAILED',
    REVERSED: 'REVERSED',
  } as const,

  // Source payroll modules
  sourceModules: {
    COMPENSATION_PAYROLL: 'payroll.compensation',
    RNR_PAYROLL: 'rnr.payroll',
  } as const,

  // Entitlement ledger delta types
  entitlementDeltaTypes: {
    AREA_CONSUMED: 'AREA_CONSUMED',
    JOB_CONSUMED: 'JOB_CONSUMED',
    AREA_EXHAUSTED_MONETARY: 'AREA_EXHAUSTED_MONETARY',
    QUOTA_REVISED: 'QUOTA_REVISED',
  } as const,

  // Annuity schedule statuses
  annuityStatuses: {
    ACTIVE: 'ACTIVE',
    EXHAUSTED: 'EXHAUSTED',
    SUCCESSION_PENDING: 'SUCCESSION_PENDING',
  } as const,

  // Annuity installment statuses
  installmentStatuses: {
    PENDING: 'PENDING',
    PAID: 'PAID',
    SKIPPED: 'SKIPPED',
  } as const,

  // Limits and thresholds
  limits: {
    maxOrderLinesPerOrder: 100,
    defaultPageSize: 20,
    maxPageSize: 100,
    minAmount: 0.01,
    maxAmount: 999999999.99,
    annuityMinMonths: 1,
    annuityMaxMonths: 360,
  },

  // Formatting & code prefixes
  formatting: {
    orderNoPrefix: 'DISB',
    genesisHash: 'GENESIS',
    hashAlgorithm: 'sha256',
  },

  // State machine transitions
  validOrderTransitions: {
    DRAFT: ['CONVERGENCE_VERIFIED'],
    CONVERGENCE_VERIFIED: ['RELEASED', 'FINANCE_APPROVED', 'DRAFT'],
    FINANCE_APPROVED: ['EXECUTED', 'RELEASED', 'FAILED_EXECUTION'],
    RELEASED: ['SETTLED', 'FAILED_EXECUTION'],
    SETTLED: ['RECONCILED'],
    FAILED_EXECUTION: ['FINANCE_APPROVED', 'CONVERGENCE_VERIFIED'],
    EXECUTED: ['RECONCILED'],
    RECONCILED: [],
  } as Record<string, readonly string[]>,
} as const

export type DisbursementOrderType = typeof disbursementConfig.orderTypes[keyof typeof disbursementConfig.orderTypes]
export type DisbursementPayeeType = typeof disbursementConfig.payeeTypes[keyof typeof disbursementConfig.payeeTypes]
export type DisbursementOrderStatus = typeof disbursementConfig.orderStatuses[keyof typeof disbursementConfig.orderStatuses]
export type DisbursementRtgsStatus = typeof disbursementConfig.rtgsStatuses[keyof typeof disbursementConfig.rtgsStatuses]
export type EntitlementDeltaType = typeof disbursementConfig.entitlementDeltaTypes[keyof typeof disbursementConfig.entitlementDeltaTypes]

export const VALID_ORDER_TRANSITIONS: Record<DisbursementOrderStatus, readonly DisbursementOrderStatus[]> = {
  [disbursementConfig.orderStatuses.DRAFT]: [disbursementConfig.orderStatuses.CONVERGENCE_VERIFIED],
  [disbursementConfig.orderStatuses.CONVERGENCE_VERIFIED]: [
    disbursementConfig.orderStatuses.RELEASED,
    disbursementConfig.orderStatuses.FINANCE_APPROVED,
    disbursementConfig.orderStatuses.DRAFT,
  ],
  [disbursementConfig.orderStatuses.FINANCE_APPROVED]: [
    disbursementConfig.orderStatuses.EXECUTED,
    disbursementConfig.orderStatuses.RELEASED,
    disbursementConfig.orderStatuses.FAILED_EXECUTION,
  ],
  [disbursementConfig.orderStatuses.RELEASED]: [
    disbursementConfig.orderStatuses.SETTLED,
    disbursementConfig.orderStatuses.FAILED_EXECUTION,
  ],
  [disbursementConfig.orderStatuses.SETTLED]: [disbursementConfig.orderStatuses.RECONCILED],
  [disbursementConfig.orderStatuses.FAILED_EXECUTION]: [
    disbursementConfig.orderStatuses.FINANCE_APPROVED,
    disbursementConfig.orderStatuses.CONVERGENCE_VERIFIED,
  ],
  [disbursementConfig.orderStatuses.EXECUTED]: [disbursementConfig.orderStatuses.RECONCILED],
  [disbursementConfig.orderStatuses.RECONCILED]: [],
} as const
