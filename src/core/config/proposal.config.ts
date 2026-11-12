export const proposalConfig = {
  // Mapping of Acquisition Mode string keys to their corresponding acq_mode_id in the database
  acquisitionModeIdMap: {
    cba_act: 1,
    rfctlarr: 2,
    lts_govt: 3,
    lease_govt: 4,
    forest_diversion: 5,
    direct_purchase: 6,
    inherited_land: 7,
    la_act: 8,
    lease_tenancy: 9,
  } as const,

  acquisitionModeShortCode: {
    cba_act: 'CBA',
    rfctlarr: 'RFCTLARR',
    lts_govt: 'LTS',
    lease_govt: 'LGOVT',
    forest_diversion: 'FD',
    direct_purchase: 'DP',
    inherited_land: 'INH',
    la_act: 'LA',
    lease_tenancy: 'LT',
    patta: 'PATTA',
  } as Record<string, string>,

  primaryCreationModes: [
    { key: 'DIRECT_PURCHASE', acqModeId: 6, label: 'Direct Purchase', sopActivity: '1.2' },
    { key: 'RFCTLARR', acqModeId: 2, label: 'RFCTLARR Act 2013', sopActivity: '1.3' },
    { key: 'CBA', acqModeId: 1, label: 'CBA (A&D) Act 1957', sopActivity: '1.1' },
    { key: 'DRAFT_PR_STAGE', acqModeId: 6, label: 'Draft PR Stage (Checklist 1.4)', sopActivity: '1.4', proposalType: 'DRAFT_PR_CHECKLIST_1_4' },
  ],

  // Fallback values used when proposal_no or mine/area codes are not yet provided
  fallbackProposalNoPrefix: 'PROP-',
  fallbackMineCode: 'UNK',
  fallbackAreaCode: 'UNK',

  defaultLimits: {
    warningThresholdPercent: 80,
    criticalThresholdPercent: 100,
  },

  /**
   * Financial delegation limits for Board Approval auto-computation.
   * If the estimated acquisition cost EXCEEDS the Area GM delegation limit,
   * requires_board_approval is automatically set to true.
   * All values are in INR Lakhs (₹ Lakhs).
   *
   * Source: ECL Standard Financial Delegation Rules
   * - Area GM can approve up to ₹500 Lakhs without Board
   * - CIL/Board approval required above ₹500 Lakhs
   */
  boardApprovalThresholds: {
    // Area GM financial delegation limit in INR Lakhs
    areaGmDelegationLimitLakhs: 500,
  },

  // Rules for auto-setting optional plot fields based on State LGD and Primary Plot Type
  plotAutoSetRules: [
    {
      stateLgd: '19', // West Bengal
      primaryPlotTypes: ['1', '2'], // LR, RS
      autoSetOptPlotType: '2', // RS
      copyPlotNumber: true
    },
    {
      stateLgd: '20', // Jharkhand
      primaryPlotTypes: ['3'], // CS
      autoSetOptPlotType: '3', // CS
      copyPlotNumber: true
    },
    {
      stateLgd: '20', // Jharkhand
      primaryPlotTypes: ['1', '2'], // LR, RS
      autoSetOptPlotType: '3', // CS
      copyPlotNumber: false
    }
  ],

  /**
   * Statutory plot schedule lifecycle statuses matching PostgreSQL CHECK constraint `chk_acq_status`:
   * ('PROPOSED', 'VERIFIED', 'APPROVED', 'NOTIFIED', 'CLOSED', 'DROPPED')
   */
  plotScheduleStatuses: {
    PROPOSED: 'PROPOSED',
    VERIFIED: 'VERIFIED',
    APPROVED: 'APPROVED',
    NOTIFIED: 'NOTIFIED',
    CLOSED: 'CLOSED',
    DROPPED: 'DROPPED',
  } as const,

  /**
   * Terminal or inactive plot schedule statuses that must be excluded from active acquisition
   * aggregation, capacity limits, duplicate checks, and abstract calculations.
   */
  inactivePlotStatuses: ['DROPPED', 'CLOSED'] as const,

  /**
   * Statutory baseline compensation rates and normative estimation parameters
   * Source: CIL / ECL Land SOP § 4 Financial Estimation
   */
  defaultCompensationRates: {
    privateRaiyatiRatePerAcre: 1500000, // ₹15 Lakhs / Acre (Tenancy / Raiyati with employment)
    govtLandRatePerAcre: 500000,        // ₹5 Lakhs / Acre (Govt Transfer Fee)
    forestLandRatePerAcre: 1200000,     // ₹12 Lakhs / Acre (Forest NPV & CA)
    rehabRatePerAcre: 200000,           // ₹2 Lakhs / Acre (Normative R&R provision)
    resettlementGrantPerNominee: 5000000, // ₹50 Lakhs / Nominee (Employment liability provision)
    stampDutyRegistrationRate: 0.06,    // 6% stamp duty & registration
    mutationProcessingRate: 0.01,       // 1% mutation & record processing
    solatiumContingencyRate: 0.10,      // 10% solatium & statutory contingency
  } as const,
} as const

export interface DefaultCompensationRates {
  readonly privateRaiyatiRatePerAcre: number
  readonly govtLandRatePerAcre: number
  readonly forestLandRatePerAcre: number
  readonly rehabRatePerAcre: number
  readonly resettlementGrantPerNominee: number
  readonly stampDutyRegistrationRate: number
  readonly mutationProcessingRate: number
  readonly solatiumContingencyRate: number
}

export const defaultCompensationRates: DefaultCompensationRates = proposalConfig.defaultCompensationRates

