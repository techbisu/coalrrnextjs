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
import { rnrConfig } from '@/core/config/rnr.config';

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

export interface PafFamilyCensusInput {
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
}

export interface RnrEntitlementItem {
  code:
    | 'HOUSE_CASH_IN_LIEU'
    | 'HOUSE_PLOT'
    | 'SHIFTING'
    | 'SUBSISTENCE'
    | 'CATTLE_SHED'
    | 'VULNERABLE';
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

export class RnrEntitlementCalculationService {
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
  static isDisplaced(family: PafFamilyCensusInput): boolean {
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
  static isVulnerable(family: PafFamilyCensusInput): boolean {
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
      cat === 'BPL' ||
      cat === 'VULNERABLE' ||
      cat.startsWith('SC_') ||
      cat.endsWith('_SC') ||
      cat.startsWith('ST_') ||
      cat.endsWith('_ST') ||
      cat.includes('VULNERABLE')
    ) {
      return true;
    }

    return false;
  }

  /**
   * Evaluates if family owns livestock, cattle shed, or artisan equipment assets.
   */
  static hasCattleShedOrArtisanAsset(family: PafFamilyCensusInput): boolean {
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
   * Computes statutory R&R entitlements with Banker's Rounding (ROUND_HALF_EVEN).
   */
  static calculateEntitlements(family: PafFamilyCensusInput): RnrEntitlementPackage {
    const isDisplaced = this.isDisplaced(family);
    const isVulnerable = this.isVulnerable(family);
    const isUrban = Boolean(family.is_urban);
    const housingOption = family.housing_option || 'CASH_IN_LIEU';

    const items: RnrEntitlementItem[] = [];
    let plotEntitlement: RnrEntitlementPackage['plot_entitlement'] = null;

    const cfg = rnrConfig.entitlements;

    if (isDisplaced) {
      // 1. Housing Entitlement
      if (housingOption === 'PLOT') {
        const areaSqm = isUrban
          ? cfg.HOUSE_PLOT_AREA_URBAN_SQM
          : cfg.HOUSE_PLOT_AREA_RURAL_SQM;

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
          ? cfg.HOUSE_CASH_IN_LIEU_URBAN
          : cfg.HOUSE_CASH_IN_LIEU_RURAL;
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
      const shiftingAmount = new Decimal(cfg.SHIFTING_ALLOWANCE).toDecimalPlaces(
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
      const subsistenceAmount = new Decimal(cfg.SUBSISTENCE_ALLOWANCE).toDecimalPlaces(
        2,
        Decimal.ROUND_HALF_EVEN
      );
      items.push({
        code: 'SUBSISTENCE',
        name: 'Subsistence Allowance',
        amount: subsistenceAmount,
        description: 'Mandatory statutory subsistence grant (₹3,00,000 for 12 months = ₹36,000).',
        statutory_ref: 'RFCTLARR Act 2013 Schedule II, Para 5; CIL R&R Policy 2012',
      });

      // 4. Cattle Shed / Artisan Grant (if family owns cattle shed or artisan asset)
      if (this.hasCattleShedOrArtisanAsset(family)) {
        const cattleAmount = new Decimal(cfg.CATTLE_SHED_ARTISAN_GRANT).toDecimalPlaces(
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

    // 5. Vulnerability Grant (for vulnerable families: SC, ST, BPL, female-headed, disabled)
    if (isVulnerable) {
      const vulnAmount = new Decimal(cfg.VULNERABILITY_GRANT).toDecimalPlaces(
        2,
        Decimal.ROUND_HALF_EVEN
      );
      items.push({
        code: 'VULNERABLE',
        name: 'Additional Vulnerability Grant',
        amount: vulnAmount,
        description: 'Statutory additional one-time grant for vulnerable families (SC/ST/BPL/female-headed/disabled).',
        statutory_ref: 'RFCTLARR Act 2013 Schedule II, Para 5(2); CIL R&R Policy 2012',
      });
    }

    // Total Cash Entitlement with Banker's Rounding
    let totalCash = new Decimal(0);
    for (const item of items) {
      totalCash = totalCash.plus(item.amount);
    }
    const finalTotalCash = totalCash.toDecimalPlaces(2, Decimal.ROUND_HALF_EVEN);

    return {
      paf_id: family.paf_id,
      family_head_name: family.family_head_name,
      is_displaced: isDisplaced,
      is_vulnerable: isVulnerable,
      is_urban: isUrban,
      housing_option: housingOption,
      items,
      total_cash_entitlement: finalTotalCash,
      plot_entitlement: plotEntitlement,
    };
  }
}
