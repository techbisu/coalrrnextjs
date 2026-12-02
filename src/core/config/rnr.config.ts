/**
 * R&R Asset Payroll Module Configuration (M7).
 *
 * Single source of truth for the R&R payroll workflow machine — mirrors the
 * `employment.config.ts appStates` pattern (CR4 / M7-9).
 *
 * Canonical states are the DB-seeded `public.workflow_states` rows for
 * `workflow_code = 'RNR_PAYROLL'` (8 states) and are further enforced by the
 * `rnr.payroll.state` CHECK constraint. NEVER hand-list state literals in Zod
 * schemas or transition maps — derive them from here; the CI guard in
 * `tests/unit/config/config-consistency.test.ts` asserts the derivation
 * against `workflow_states` on every run (BR-20 / BR-26).
 *
 * The legacy M37 vocabulary (Submitted, UnderReview, Approved, Returned,
 * Cancelled, Published) was remapped to canonical states by migration M37 and
 * is deliberately ABSENT here — accepting it re-opens the M7-9 bypass where
 * callers PUT states that violate the machine.
 */
const payrollStates = {
  DRAFTING: 'DRAFTING',
  UNIT_SUBMITTED: 'UNIT_SUBMITTED',
  AREA_VETTING: 'AREA_VETTING',
  HQ_VETTING: 'HQ_VETTING',
  DIRECTOR_CONSENT: 'DIRECTOR_CONSENT',
  CMD_SANCTION: 'CMD_SANCTION',
  RNR_AWARD_APPROVED: 'RNR_AWARD_APPROVED',
  REJECTED: 'REJECTED',
} as const

export type RnrPayrollState = (typeof payrollStates)[keyof typeof payrollStates]

export type EntitlementBaseRates = {
  subsistencePerMonth?: number;
  subsistenceMonths?: number;
  shiftingAllowance?: number;
  housePlotAreaUrbanSqm?: number;
  housePlotAreaRuralSqm?: number;
  houseCashInLieuRural?: number;
  houseCashInLieuUrban?: number;
  cashInLieuOfEmploymentMin?: number;
  cashInLieuOfEmploymentMax?: number;
  resettlementAllowance?: number;
  cattleShedCompensation?: number;
  scStAdditionalGrant?: number;
  consolidatedCommercialPackage?: number;
};

export const rnrConfig = {
  payrollStates,

  /**
   * Tuple derivation for `z.enum(...)` — the ONLY sanctioned way to build a
   * state enum for this module. Single hand-list lives in `payrollStates`.
   */
  payrollStateValues: Object.values(payrollStates) as unknown as readonly [
    RnrPayrollState,
    ...RnrPayrollState[],
  ],

  /** Terminal states — no further transitions permitted. */
  terminalStates: [payrollStates.RNR_AWARD_APPROVED, payrollStates.REJECTED] as const,

  /**
   * Canonical transition matrix (forward + return-to-previous-stage).
   * Mirrors the seeded COMPENSATION_PAYROLL return semantics: a "return"
   * moves BACK to the prior stage — there is no standalone `Returned` state
   * in this machine (M37 remapped it away).
   * `CmdSanction -> RnRAwardApproved` is reached either by the sanction
   * transition (rr_award_no supplied) or by PublishRnrAwardUseCase, which is
   * gated to run ONLY from CmdSanction (M7-5: no publish-from-any-state).
   */
  transitions: {
    [payrollStates.DRAFTING]: [payrollStates.UNIT_SUBMITTED],
    [payrollStates.UNIT_SUBMITTED]: [payrollStates.AREA_VETTING, payrollStates.DRAFTING],
    [payrollStates.AREA_VETTING]: [payrollStates.HQ_VETTING, payrollStates.UNIT_SUBMITTED],
    [payrollStates.HQ_VETTING]: [payrollStates.DIRECTOR_CONSENT, payrollStates.AREA_VETTING],
    [payrollStates.DIRECTOR_CONSENT]: [payrollStates.CMD_SANCTION, payrollStates.HQ_VETTING],
    [payrollStates.CMD_SANCTION]: [
      payrollStates.RNR_AWARD_APPROVED,
      payrollStates.DIRECTOR_CONSENT,
      payrollStates.REJECTED,
    ],
    [payrollStates.RNR_AWARD_APPROVED]: [],
    [payrollStates.REJECTED]: [],
  } as Readonly<Record<RnrPayrollState, readonly RnrPayrollState[]>>,

  /** Stage immediately preceding statutory publication (M7-5 gate). */
  publishPreconditionState: payrollStates.CMD_SANCTION,

  /**
   * Mode-Specific Entitlement Rulesets
   * Keys correspond to acq_mode_id enum values from master.acquisition_mode
   */
  modes: {
    CBA: {
      label: 'Consolidated Bill Agreement (CIL 2012)',
      baseRates: {
        subsistencePerMonth: 3000,
        subsistenceMonths: 12,
        shiftingAllowance: 50000,
        houseCashInLieuRural: 300000,
        houseCashInLieuUrban: 500000,
        cashInLieuOfEmploymentMin: 500000,
        cashInLieuOfEmploymentMax: 1500000,
      } satisfies EntitlementBaseRates,
      flags: {
        allowCashInLieuOfEmployment: true,
        cpiIndexed: false,
        scStAdditional: false,
      },
    },
    RFCTLARR: {
      label: 'RFCTLARR Act 2013 Schedule II',
      baseRates: {
        subsistencePerMonth: 3000,
        subsistenceMonths: 12,
        shiftingAllowance: 50000,
        resettlementAllowance: 50000,
        cattleShedCompensation: 25000,
        scStAdditionalGrant: 50000,
        houseCashInLieuRural: 300000,
        houseCashInLieuUrban: 500000,
        housePlotAreaUrbanSqm: 50,
        housePlotAreaRuralSqm: 100,
      } satisfies EntitlementBaseRates,
      flags: {
        allowCashInLieuOfEmployment: false,
        cpiIndexed: true,
        scStAdditional: true,
        stSpecialRehabMultiplier: 1.25,
      },
    },
    DP: {
      label: 'Direct Purchase',
      baseRates: {
        consolidatedCommercialPackage: 0,
      } satisfies EntitlementBaseRates,
      flags: {
        allowCashInLieuOfEmployment: false,
        cpiIndexed: false,
        scStAdditional: false,
      },
    },
  } as const,

  /**
   * Statutory Entitlements (CIL R&R Policy 2012 & RFCTLARR Act 2013 Schedule II).
   */
  entitlements: {
    HOUSE_CASH_IN_LIEU_RURAL: 300000,
    HOUSE_CASH_IN_LIEU_URBAN: 500000,
    HOUSE_PLOT_AREA_RURAL_SQM: 100,
    HOUSE_PLOT_AREA_URBAN_SQM: 50,
    SHIFTING_ALLOWANCE: 50000,
    SUBSISTENCE_ALLOWANCE: 36000, // ₹3,000/mo x 12 months
    CATTLE_SHED_ARTISAN_GRANT: 25000,
  },

  /**
   * CPI Indexation Series (RFCTLARR Act 2013, Section 23(1)(e)).
   * Rates index annually to All-India CPI for Agricultural Labourers (CPI-AL).
   * Each entry maps a valuation cutoff date to a CPI multiplier applied to
   * RFCTLARR-mode entitlement amounts.
   */
  cpiIndexation: {
    enabled: true,
    baseIndex: 100,
    series: [
      { cutoffDate: '2014-01-01', multiplier: 1.00 },
      { cutoffDate: '2015-01-01', multiplier: 1.07 },
      { cutoffDate: '2016-01-01', multiplier: 1.14 },
      { cutoffDate: '2017-01-01', multiplier: 1.22 },
      { cutoffDate: '2018-01-01', multiplier: 1.31 },
      { cutoffDate: '2019-01-01', multiplier: 1.41 },
      { cutoffDate: '2020-01-01', multiplier: 1.52 },
      { cutoffDate: '2021-01-01', multiplier: 1.64 },
      { cutoffDate: '2022-01-01', multiplier: 1.78 },
      { cutoffDate: '2023-01-01', multiplier: 1.93 },
      { cutoffDate: '2024-01-01', multiplier: 2.09 },
      { cutoffDate: '2025-01-01', multiplier: 2.27 },
      { cutoffDate: '2026-01-01', multiplier: 2.46 },
    ] as const,
  } as const,
} as const
