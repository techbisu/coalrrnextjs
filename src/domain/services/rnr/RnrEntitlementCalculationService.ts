/**
 * R&R Entitlement Domain Calculation Service
 *
 * Implements pure domain calculations based on:
 * - CIL Rehabilitation & Resettlement Policy 2012
 * - RFCTLARR Act 2013 Schedule II
 *
 * All monetary calculations use arbitrary-precision Decimal.js with Banker's Rounding (ROUND_HALF_EVEN).
 */
import Decimal from 'decimal.js';
import { rnrConfig, EntitlementBaseRates } from '@/core/config/rnr.config';
import { ACQ_MODE_ID } from '@/core/config/module-codes.config';

export interface PafAssetInput {
  asset_id?: string;
  asset_class?: string;
  asset_type?: string;
  description?: string | null;
  quantity?: number | string | Decimal;
  unit?: string;
  freeze_status?: string;
  asset_state?: string;
}

export interface PafFamilyInput {
  paf_id: string;
  proposal_id?: string;
  proj_cd?: string;
  family_head_name?: string;
  pan_hash?: string;
  pan_last4?: string;
  pan_no?: string;
  category?: string;
  is_bpl?: boolean | null;
  is_sc?: boolean | null;
  is_st?: boolean | null;
  sc_st_obc?: string | null;
  is_female_headed?: boolean | null;
  is_disabled?: boolean | null;
  has_disabled_member?: boolean | null;
  socioeconomic?: any;
  is_displaced?: boolean | null;
  is_urban?: boolean | null;
  housing_option?: 'PLOT' | 'CASH_IN_LIEU';
  supersedes_id?: string | null;
  paf_assets?: PafAssetInput[];
  /** Whether the family holds Forest Rights under FRA (ST Sec 41 rehabilitation). */
  is_fra_holder?: boolean | null;
  /** Livelihood category for artisan grants (Fix 5). */
  livelihood_category?: 'ARTISAN' | 'AGRICULTURIST' | 'OTHER' | null;
  /** Valuation cutoff date for CPI indexation (RFCTLARR Act Sec 23(1)(e)). ISO date string. */
  valuation_cutoff_date?: string | null;
  /** Whether the family head has died and the family has been subrogated to a surviving spouse/heir. */
  is_subrogated?: boolean | null;
  /** Reason for subrogation (e.g. 'HOF_DEMISE'). */
  subrogation_reason?: string | null;
}

/**
 * Entitlement input: the census fields PLUS the acquisition mode, which is
 * required only where statutory entitlements are actually computed. Callers that
 * merely classify displacement (routes, PAF detail) take `PafFamilyInput` — they
 * must never fabricate a mode they did not read from `acquisition.acq_proposal`.
 */
export interface PafFamilyCensusInput extends PafFamilyInput {
  /** Acquisition mode — determines the statutory entitlement framework applied. */
  acq_mode_id: 'CBA' | 'RFCTLARR' | 'DP';
}

export interface RnrEntitlementItem {
  code:
    | 'HOUSE_CASH_IN_LIEU'
    | 'HOUSE_PLOT'
    | 'SHIFTING'
    | 'SUBSISTENCE'
    | 'CATTLE_SHED'
    | 'ARTISAN_TOOLKIT'
    | 'LIVELIHOOD_DISRUPTION'
    | 'SC_ST_ADDITIONAL'
    | 'RESETTLEMENT_ALLOWANCE'
    | 'CASH_IN_LIEU_EMPLOYMENT'
    | 'ST_SPECIAL_REHAB_LAND'
    | 'WIDOW_TOPUP'
    | 'CPI_ADJUSTMENT';
  name: string;
  amount: Decimal;
  description: string;
  area_sqm?: number;
  statutory_ref: string;
}

export interface RnrEntitlementPackage {
  paf_id: string;
  family_head_name?: string;
  is_displaced: boolean;
  is_vulnerable: boolean;
  is_urban: boolean;
  housing_option: 'PLOT' | 'CASH_IN_LIEU';
  items: RnrEntitlementItem[];
  total_cash_entitlement: Decimal;
  plot_entitlement?: {
    allocated: boolean;
    area_sqm: number;
    location_type: 'RURAL' | 'URBAN';
  } | null;
}

export type ResettlementOptionValue = 'PLOT' | 'CASH_IN_LIEU' | 'UNDECIDED';

export class RnrEntitlementCalculationService {
  /**
   * Normalizes raw resettlement_option / housing_option values across DB columns and
   * socioeconomic JSON payloads ('PLOT' | 'CASH_IN_LIEU' | 'UNDECIDED' | null).
   * Maps legacy 'LUMP_SUM' to 'CASH_IN_LIEU'.
   */
  static normalizeResettlementOption(
    resettlementOption?: unknown,
    housingOption?: unknown,
    socioeconomic?: unknown
  ): ResettlementOptionValue | null {
    const socioObj =
      socioeconomic && typeof socioeconomic === 'object' && !Array.isArray(socioeconomic)
        ? (socioeconomic as Record<string, unknown>)
        : null;

    const raw =
      resettlementOption ??
      housingOption ??
      socioObj?.resettlement_option ??
      socioObj?.housing_option;

    if (typeof raw !== 'string') return null;
    const upper = raw.trim().toUpperCase();
    if (!upper) return null;
    if (upper === 'PLOT') return 'PLOT';
    if (upper === 'CASH_IN_LIEU' || upper === 'LUMP_SUM') return 'CASH_IN_LIEU';
    if (upper === 'UNDECIDED') return 'UNDECIDED';
    return null;
  }

  /**
   * Resolves canonical entitlement housing_option ('PLOT' | 'CASH_IN_LIEU')
   * defaulting to 'CASH_IN_LIEU' unless the family explicitly opted for 'PLOT'.
   */
  static resolveHousingOption(
    resettlementOption?: unknown,
    housingOption?: unknown,
    socioeconomic?: unknown
  ): 'PLOT' | 'CASH_IN_LIEU' {
    return this.normalizeResettlementOption(resettlementOption, housingOption, socioeconomic) === 'PLOT'
      ? 'PLOT'
      : 'CASH_IN_LIEU';
  }
  private static readonly DWELLING_TYPE_PATTERN =
    /(HOMESTEAD|RESIDENTIAL|HOUSE|DWELLING|PUCCA_HOUSE|KUTCHA_HOUSE|RESIDENCE|BUILDING)/i;

  private static readonly CATTLE_SHED_PATTERN =
    /(CATTLE_SHED|CATTLESHED|LIVESTOCK|ARTISAN|DAIRY|ANIMAL_SHED|SHED_CATTLE|ARTISAN_EQUIPMENT)/i;

  /**
   * Evaluates whether family is displaced (lost homestead/residential dwelling).
   *
   * Hardened per BR-46 statutory requirement:
   * A family is Displaced ONLY if they have an active STRUCTURE or HOMESTEAD asset
   * matching residential dwelling patterns (residential building, pucca/kutcha house, dwelling).
   * If the family only has agricultural land, trees, crops, or other non-residential assets,
   * they are strictly classified as Affected (isDisplaced = false), regardless of any
   * family.is_displaced flag or category metadata.
   */
  static isDisplaced(family: PafFamilyInput): boolean {
    if (!Array.isArray(family.paf_assets) || family.paf_assets.length === 0) {
      return false;
    }

    let hasResidentialDwelling = false;

    for (const asset of family.paf_assets) {
      if (asset.asset_state && asset.asset_state !== 'ACTIVE') continue;

      const assetClass = (asset.asset_class || '').toUpperCase().trim();
      const assetType = (asset.asset_type || '').toUpperCase().trim();
      const desc = (asset.description || '').toUpperCase().trim();

      // Must be STRUCTURE or HOMESTEAD asset class
      if (assetClass === 'STRUCTURE' || assetClass === 'HOMESTEAD') {
        if (
          this.DWELLING_TYPE_PATTERN.test(assetType) ||
          this.DWELLING_TYPE_PATTERN.test(desc) ||
          assetClass === 'HOMESTEAD'
        ) {
          hasResidentialDwelling = true;
          break;
        }
      }
    }

    return hasResidentialDwelling;
  }

  /**
   * Evaluates vulnerability (SC, ST, BPL, female-headed, or disabled).
   */
  static isVulnerable(family: PafFamilyInput): boolean {
    if (family.is_female_headed === true) return true;
    if (family.is_disabled === true || family.has_disabled_member === true) return true;
    if (family.is_bpl === true) return true;
    if (family.is_sc === true || family.is_st === true) return true;

    const caste = (family.sc_st_obc || '').toUpperCase().trim();
    if (caste === 'SC' || caste === 'ST') return true;

    const cat = (family.category || '').toUpperCase().trim();
    if (
      cat === 'SC' ||
      cat === 'ST' ||
      cat === 'BPL'
    ) {
      return true;
    }

    return false;
  }

  /**
   * Evaluates if family owns livestock, cattle shed, or artisan equipment assets.
   */
  static hasCattleShedOrArtisanAsset(family: PafFamilyInput): boolean {
    if (!Array.isArray(family.paf_assets)) return false;

    for (const asset of family.paf_assets) {
      if (asset.asset_state && asset.asset_state !== 'ACTIVE') continue;

      const assetType = (asset.asset_type || '').toUpperCase().trim();
      const desc = (asset.description || '').toUpperCase().trim();
      const assetClass = (asset.asset_class || '').toUpperCase().trim();

      if (
        this.CATTLE_SHED_PATTERN.test(assetType) ||
        this.CATTLE_SHED_PATTERN.test(desc) ||
        this.CATTLE_SHED_PATTERN.test(assetClass)
      ) {
        return true;
      }
    }

    return false;
  }

  /**
   * Computes statutory R&R entitlements based on Acquisition Mode.
   *
   * Branches by acq_mode_id per the manual §4 per-mode grant architecture:
   *   - CBA (CIL 2012): subsistence ₹3,000/mo×12=₹36,000; shifting ₹50,000;
   *     house cash ₹1.5L–₹3L; cash-in-lieu-of-employment ₹5L–₹15L (BR-02).
   *   - RFCTLARR (Sch II): subsistence + SC/ST additional ₹50,000;
   *     resettlement allowance ₹50,000; cattle shed ₹25,000; CPI indexation
   *     (annual); ST Sec 41 multiplier 1.25× + 1-acre land allotment.
   *   - DP: consolidated commercial package (no standard breakdown).
   */
  static calculateEntitlements(family: PafFamilyCensusInput): RnrEntitlementPackage {
    const mode = rnrConfig.modes[family.acq_mode_id];
    if (!mode) {
      throw new Error(`Unsupported acquisition mode: ${family.acq_mode_id}`);
    }

    const isDisplaced = this.isDisplaced(family);
    const isVulnerable = this.isVulnerable(family);
    const isUrban = Boolean(family.is_urban);
    const housingOption = family.housing_option || 'CASH_IN_LIEU';
    const isSC = family.is_sc === true;
    const isST = family.is_st === true;
    const isFRAHolder = family.is_fra_holder === true;
    const isArtisan = family.livelihood_category === 'ARTISAN';

    const items: RnrEntitlementItem[] = [];
    let plotEntitlement: RnrEntitlementPackage['plot_entitlement'] = null;

    const cfg = { ...rnrConfig.entitlements, ...mode.baseRates } as EntitlementBaseRates;

    if (isDisplaced) {
      // 1. Housing Entitlement (common across modes)
      if (housingOption === 'PLOT') {
        const areaSqm: number = isUrban
          ? cfg.housePlotAreaUrbanSqm ??
            rnrConfig.entitlements.HOUSE_PLOT_AREA_URBAN_SQM
          : cfg.housePlotAreaRuralSqm ??
            rnrConfig.entitlements.HOUSE_PLOT_AREA_RURAL_SQM;

        plotEntitlement = {
          allocated: true,
          area_sqm: areaSqm,
          location_type: isUrban ? 'URBAN' : 'RURAL',
        };

        items.push({
          code: 'HOUSE_PLOT',
          name: 'Resettlement Colony House Plot',
          amount: new Decimal(0),
          area_sqm: areaSqm,
          description: `Constructed house or house plot of ${areaSqm} sqm in resettlement colony (${isUrban ? 'urban' : 'rural'}).`,
          statutory_ref: 'RFCTLARR Act 2013 Schedule II, Para 1; CIL R&R Policy 2012',
        });
      } else {
        const cashAmountNum = isUrban
          ? cfg.houseCashInLieuUrban ?? 500000
          : cfg.houseCashInLieuRural ?? 300000;
        const cashAmount = new Decimal(cashAmountNum).toDecimalPlaces(
          2,
          Decimal.ROUND_HALF_EVEN
        );

        items.push({
          code: 'HOUSE_CASH_IN_LIEU',
          name: 'Lump-sum Cash-in-Lieu of House',
          amount: cashAmount,
          description: `One-time financial assistance in lieu of house (${isUrban ? 'Urban ₹5,00,000' : 'Rural ₹3,00,000'}).`,
          statutory_ref: 'RFCTLARR Act 2013 Schedule II, Para 1; CIL R&R Policy 2012',
        });
      }

      // 2. Transportation / Shifting Allowance
      const shiftingAmount = new Decimal(cfg.shiftingAllowance ?? 50000).toDecimalPlaces(
        2,
        Decimal.ROUND_HALF_EVEN
      );
      items.push({
        code: 'SHIFTING',
        name: 'Transportation / Shifting Allowance',
        amount: shiftingAmount,
        description: 'Mandatory transportation allowance for shifting family, personal effects, and cattle.',
        statutory_ref: 'RFCTLARR Act 2013 Schedule II, Para 6; CIL R&R Policy 2012',
      });

      // 3. Subsistence Allowance
      const subsistenceAmount = new Decimal((cfg.subsistencePerMonth ?? 3000) * (cfg.subsistenceMonths ?? 12)).toDecimalPlaces(
        2,
        Decimal.ROUND_HALF_EVEN
      );
      items.push({
        code: 'SUBSISTENCE',
        name: 'Subsistence Allowance',
        amount: subsistenceAmount,
        description: 'Mandatory statutory subsistence grant (₹3,000/mo for 12 months = ₹36,000).',
        statutory_ref: 'RFCTLARR Act 2013 Schedule II, Para 5; CIL R&R Policy 2012',
      });

      // 4. Cattle Shed / Artisan Grant (if family owns cattle shed or artisan asset)
      if (this.hasCattleShedOrArtisanAsset(family)) {
        const cattleAmount = new Decimal(cfg.cattleShedCompensation ?? 25000).toDecimalPlaces(
          2,
          Decimal.ROUND_HALF_EVEN
        );
        items.push({
          code: 'CATTLE_SHED',
          name: 'Cattle Shed / Artisan Grant',
          amount: cattleAmount,
          description: 'One-time financial grant of ₹25,000 for construction of cattle shed / working shed for artisan.',
          statutory_ref: 'RFCTLARR Act 2013 Schedule II, Para 7; CIL R&R Policy 2012',
        });
      }
    }

    // ── Mode-specific grants ──
    // SC/ST Additional Grant (RFCTLARR only, per Schedule II)
    if (isSC && mode.flags.scStAdditional && (cfg.scStAdditionalGrant ?? 0) > 0) {
      items.push({
        code: 'SC_ST_ADDITIONAL',
        name: 'SC/ST Additional Grant',
        amount: new Decimal(cfg.scStAdditionalGrant ?? 0).toDecimalPlaces(2, Decimal.ROUND_HALF_EVEN),
        description: 'Additional grant for SC/ST families under RFCTLARR Schedule II.',
        statutory_ref: 'RFCTLARR Act 2013, Section 41 & Schedule II',
      });
    }

    // Resettlement Allowance (RFCTLARR only)
    if ((cfg.resettlementAllowance ?? 0) > 0) {
      items.push({
        code: 'RESETTLEMENT_ALLOWANCE',
        name: 'Resettlement Allowance',
        amount: new Decimal(cfg.resettlementAllowance ?? 0).toDecimalPlaces(2, Decimal.ROUND_HALF_EVEN),
        description: 'One-time resettlement allowance for displaced families under RFCTLARR Schedule II.',
        statutory_ref: 'RFCTLARR Act 2013 Schedule II, Para 1',
      });
    }

    // Cattle Shed compensation (RFCTLARR specific, separate from generic CATTLE_SHED above)
    if ((cfg.cattleShedCompensation ?? 0) > 0 && this.hasCattleShedOrArtisanAsset(family)) {
      items.push({
        code: 'CATTLE_SHED',
        name: 'Cattle Shed Compensation',
        amount: new Decimal(cfg.cattleShedCompensation ?? 0).toDecimalPlaces(2, Decimal.ROUND_HALF_EVEN),
        description: 'Cattle shed compensation under RFCTLARR Schedule II.',
        statutory_ref: 'RFCTLARR Act 2013 Schedule II, Para 7',
      });
    }

    // Artisan Toolkit + Livelihood Disruption (Fix 5 — rural artisans)
    if (isArtisan) {
      items.push({
        code: 'ARTISAN_TOOLKIT',
        name: 'Artisan Toolkit',
        amount: new Decimal(25000).toDecimalPlaces(2, Decimal.ROUND_HALF_EVEN),
        description: 'Artisan toolkit grant for rural artisans.',
        statutory_ref: 'R&R Manual §4.2 — Artisan Toolkit ₹25,000',
      });
      items.push({
        code: 'LIVELIHOOD_DISRUPTION',
        name: 'Livelihood Disruption Transition',
        amount: new Decimal(50000).toDecimalPlaces(2, Decimal.ROUND_HALF_EVEN),
        description: 'Livelihood disruption transition grant for rural artisans.',
        statutory_ref: 'R&R Manual §4.2 — Livelihood Disruption Transition ₹50,000',
      });
    }

    // Cash-in-Lieu-of-Employment (BR-02 XOR) — CBA mode only
    // Family opts for ₹5L–₹15L lump-sum instead of employment nomination.
    // Requires notarized Affidavit of Employment Relinquishment.
    if (
      family.acq_mode_id === 'CBA' &&
      mode.flags.allowCashInLieuOfEmployment &&
      family.housing_option === 'CASH_IN_LIEU' &&
      family.is_displaced === true
    ) {
      const cashInLieuEmploymentMin = cfg.cashInLieuOfEmploymentMin ?? 500000;
      const cashInLieuEmploymentMax = cfg.cashInLieuOfEmploymentMax ?? 1500000;
      // Default to midpoint of range; caller can override with specific amount
      const cashInLieuEmploymentAmount = new Decimal(
        (cashInLieuEmploymentMin + cashInLieuEmploymentMax) / 2
      ).toDecimalPlaces(2, Decimal.ROUND_HALF_EVEN);
      items.push({
        code: 'CASH_IN_LIEU_EMPLOYMENT',
        name: 'Cash-in-Lieu of Employment (BR-02)',
        amount: cashInLieuEmploymentAmount,
        description: `Lump-sum cash-in-lieu of employment (₹${cashInLieuEmploymentMin.toLocaleString('en-IN')}–₹${cashInLieuEmploymentMax.toLocaleString('en-IN')}) in exchange for irrevocably relinquishing employment nomination rights. Requires notarized Affidavit of Employment Relinquishment.`,
        statutory_ref: 'CIL R&R Policy 2012 — BR-02',
      });
    }

    // ST Sec 41 multiplier: ST FRA-holder families get 1.25× total + 1-acre land allotment
    // ST Sec 41 multiplier is declared only on the RFCTLARR flag set — narrow it
    // instead of reading an optional flag off the whole mode union.
    const stRehabMultiplier =
      'stSpecialRehabMultiplier' in mode.flags
        ? mode.flags.stSpecialRehabMultiplier
        : 1;
    let multiplier = 1;
    if (isST && isFRAHolder) {
      multiplier = stRehabMultiplier;
    }

    // Total Cash Entitlement with Banker's Rounding, then apply ST Sec 41 multiplier
    let totalCash = new Decimal(0);
    for (const item of items) {
      totalCash = totalCash.plus(item.amount);
    }
    totalCash = totalCash.mul(multiplier).toDecimalPlaces(2, Decimal.ROUND_HALF_EVEN);

    // ST Sec 41 land allotment entry (1 acre, tagged for Area Land Officer)
    if (isST && isFRAHolder && multiplier > 1) {
      items.push({
        code: 'ST_SPECIAL_REHAB_LAND',
        name: 'ST Sec 41 Land Allotment (1 Acre)',
        amount: new Decimal(0),
        area_sqm: 4047, // 1 acre = 4047 sqm
        description: 'One acre alternative fuel/fodder land allotment for ST Forest Rights holder under RFCTLARR Section 41.',
        statutory_ref: 'RFCTLARR Act 2013, Section 41',
      });
    }

    // ── CPI Indexation (RFCTLARR Act Sec 23(1)(e)) ──
    // Applies annual CPI-AL indexation to RFCTLARR-mode cash entitlements based on
    // valuation cutoff date. Multiplier = CPI at valuation date / CPI at baseline.
    let cpiMultiplier = 1;
    let cpiAdjustmentAmount = new Decimal(0);
    if (
      family.acq_mode_id === 'RFCTLARR' &&
      mode.flags.cpiIndexed &&
      rnrConfig.cpiIndexation.enabled &&
      family.valuation_cutoff_date
    ) {
      const cutoffDate = new Date(family.valuation_cutoff_date);
      const series = rnrConfig.cpiIndexation.series;
      // Find the latest series entry with cutoffDate <= valuation cutoff date
      let applicable: (typeof series)[number] = series[0];
      for (const entry of series) {
        if (new Date(entry.cutoffDate) <= cutoffDate) {
          applicable = entry;
        } else {
          break;
        }
      }
      cpiMultiplier = applicable.multiplier;
      if (cpiMultiplier > 1) {
        // Apply CPI to the cash subtotal (before ST Sec 41 multiplier, which is separate)
        const cashSubtotal = totalCash.mul(new Decimal(1).div(multiplier || 1));
        const cpiAdjustedSubtotal = cashSubtotal.mul(cpiMultiplier);
        cpiAdjustmentAmount = cpiAdjustedSubtotal.minus(cashSubtotal).toDecimalPlaces(
          2,
          Decimal.ROUND_HALF_EVEN
        );
        // Recompute total: cash subtotal × CPI × ST Sec 41 multiplier
        totalCash = cpiAdjustedSubtotal.mul(multiplier).toDecimalPlaces(2, Decimal.ROUND_HALF_EVEN);

        items.push({
          code: 'CPI_ADJUSTMENT',
          name: 'CPI Indexation Adjustment',
          amount: cpiAdjustmentAmount,
          description: `CPI-AL indexation applied at ${applicable.multiplier}× for valuation cutoff date ${family.valuation_cutoff_date} (RFCTLARR Act 2013, Section 23(1)(e)).`,
          statutory_ref: 'RFCTLARR Act 2013, Section 23(1)(e)',
        });
      }
    }

    // ── Widow Vulnerability Top-up (HoF Demise Subrogation) ──
    // When a family head dies and the family is subrogated to a surviving
    // spouse/heir who is female-headed, apply a Widow Vulnerability Top-up
    // of ₹50,000 per the R&R Manual §4.2 edge case 7.5.
    if (
      family.is_subrogated === true &&
      family.subrogation_reason === 'HOF_DEMISE' &&
      family.is_female_headed === true
    ) {
      items.push({
        code: 'WIDOW_TOPUP',
        name: 'Widow Vulnerability Top-up',
        amount: new Decimal(50000).toDecimalPlaces(2, Decimal.ROUND_HALF_EVEN),
        description: 'Widow vulnerability top-up grant of ₹50,000 for subrogated family head demise (R&R Manual §4.2, Edge 7.5).',
        statutory_ref: 'R&R Manual §4.2 — Widow Vulnerability Top-up ₹50,000',
      });
      totalCash = totalCash.plus(new Decimal(50000)).toDecimalPlaces(2, Decimal.ROUND_HALF_EVEN);
    }

    return {
      paf_id: family.paf_id,
      family_head_name: family.family_head_name,
      is_displaced: isDisplaced,
      is_vulnerable: isVulnerable,
      is_urban: isUrban,
      housing_option: housingOption,
      items,
      total_cash_entitlement: totalCash,
      plot_entitlement: plotEntitlement,
    };
  }
}
