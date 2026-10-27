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
  DRAFTING: 'Drafting',
  UNIT_SUBMITTED: 'UnitSubmitted',
  AREA_VETTING: 'AreaVetting',
  HQ_VETTING: 'HqVetting',
  DIRECTOR_CONSENT: 'DirectorConsent',
  CMD_SANCTION: 'CmdSanction',
  RNR_AWARD_APPROVED: 'RnRAwardApproved',
  REJECTED: 'Rejected',
} as const

export type RnrPayrollState = (typeof payrollStates)[keyof typeof payrollStates]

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
    VULNERABILITY_GRANT: 50000,
  },
} as const
