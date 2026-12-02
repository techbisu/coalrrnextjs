import { describe, it, expect } from 'vitest';
import Decimal from 'decimal.js';
import {
  RnrEntitlementCalculationService,
  PafFamilyCensusInput,
} from '@/domain/services/rnr/RnrEntitlementCalculationService';

describe('R&R Entitlement Domain Calculation Service (CIL Policy 2012 & RFCTLARR Act 2013)', () => {
  it('displaced family with rural homestead gets ₹3,00,000 house cash-in-lieu + shifting ₹50,000 + subsistence ₹36,000', () => {
    const family: PafFamilyCensusInput = {
      paf_id: 'PAF_RURAL_001',
      acq_mode_id: 'CBA',
      family_head_name: 'Ramesh Mahto',
      is_urban: false,
      housing_option: 'CASH_IN_LIEU',
      paf_assets: [
        {
          asset_id: 'AST_001',
          asset_class: 'STRUCTURE',
          asset_type: 'HOMESTEAD_PUCCA',
          description: 'Residential pucca dwelling house',
        },
      ],
    };

    expect(RnrEntitlementCalculationService.isDisplaced(family)).toBe(true);
    expect(RnrEntitlementCalculationService.isVulnerable(family)).toBe(false);

    const entitlement = RnrEntitlementCalculationService.calculateEntitlements(family);

    expect(entitlement.is_displaced).toBe(true);
    expect(entitlement.is_vulnerable).toBe(false);

    // Items check
    const houseItem = entitlement.items.find((i) => i.code === 'HOUSE_CASH_IN_LIEU');
    expect(houseItem).toBeDefined();
    expect(houseItem?.amount.toNumber()).toBe(300000);

    const shiftingItem = entitlement.items.find((i) => i.code === 'SHIFTING');
    expect(shiftingItem).toBeDefined();
    expect(shiftingItem?.amount.toNumber()).toBe(50000);

    const subsistenceItem = entitlement.items.find((i) => i.code === 'SUBSISTENCE');
    expect(subsistenceItem).toBeDefined();
    expect(subsistenceItem?.amount.toNumber()).toBe(36000);

    // No cattle shed, no vulnerability
    expect(entitlement.items.find((i) => i.code === 'CATTLE_SHED')).toBeUndefined();
    expect(entitlement.items.find((i) => i.code === ('VULNERABLE' as string))).toBeUndefined();

    // Total = 300,000 + 50,000 + 36,000 = 386,000
    expect(entitlement.total_cash_entitlement.toNumber()).toBe(386000);
  });

  it('affected non-displaced family (land only, no dwelling) gets ₹0 house/shifting grants', () => {
    const family: PafFamilyCensusInput = {
      paf_id: 'PAF_LAND_ONLY_002',
      acq_mode_id: 'CBA',
      family_head_name: 'Suresh Soren',
      category: 'LAND_LOSER',
      paf_assets: [
        {
          asset_id: 'AST_LAND_01',
          asset_class: 'LAND',
          asset_type: 'AGRICULTURAL_LAND',
          description: 'Paddy field slice',
        },
      ],
    };

    expect(RnrEntitlementCalculationService.isDisplaced(family)).toBe(false);

    const entitlement = RnrEntitlementCalculationService.calculateEntitlements(family);

    expect(entitlement.is_displaced).toBe(false);
    expect(entitlement.items.find((i) => i.code === 'HOUSE_CASH_IN_LIEU')).toBeUndefined();
    expect(entitlement.items.find((i) => i.code === 'SHIFTING')).toBeUndefined();
    expect(entitlement.items.find((i) => i.code === 'SUBSISTENCE')).toBeUndefined();
    expect(entitlement.total_cash_entitlement.toNumber()).toBe(0);
  });

  it('displaced family with cattle shed asset gets additional ₹25,000 cattle shed grant', () => {
    const family: PafFamilyCensusInput = {
      paf_id: 'PAF_CATTLE_003',
      acq_mode_id: 'CBA',
      family_head_name: 'Dinesh Yadav',
      category: 'HOMESTEAD_LOSER',
      is_urban: false,
      paf_assets: [
        {
          asset_id: 'AST_DWELLING',
          asset_class: 'STRUCTURE',
          asset_type: 'RESIDENTIAL',
          description: 'Kutcha mud house',
        },
        {
          asset_id: 'AST_SHED',
          asset_class: 'STRUCTURE',
          asset_type: 'CATTLE_SHED',
          description: 'Livestock cattle shed with 4 cows',
        },
      ],
    };

    expect(RnrEntitlementCalculationService.isDisplaced(family)).toBe(true);
    expect(RnrEntitlementCalculationService.hasCattleShedOrArtisanAsset(family)).toBe(true);

    const entitlement = RnrEntitlementCalculationService.calculateEntitlements(family);

    const cattleItem = entitlement.items.find((i) => i.code === 'CATTLE_SHED');
    expect(cattleItem).toBeDefined();
    expect(cattleItem?.amount.toNumber()).toBe(25000);

    // Total = 300,000 + 50,000 + 36,000 + 25,000 = 411,000
    expect(entitlement.total_cash_entitlement.toNumber()).toBe(411000);
  });

  it('vulnerable family (SC/ST/BPL/female-headed) is detected as vulnerable but receives no flat grant from domain service', () => {
    const criteriaCases: Array<Partial<PafFamilyCensusInput>> = [
      { is_female_headed: true },
      { has_disabled_member: true },
      { is_sc: true },
      { is_st: true },
      { sc_st_obc: 'SC' },
      { sc_st_obc: 'ST' },
      { is_bpl: true },
    ];

    for (const criteria of criteriaCases) {
      const family: PafFamilyCensusInput = {
        paf_id: 'PAF_VULN_TEST',
        acq_mode_id: 'CBA',
        family_head_name: 'Vulnerable Head',
        ...criteria,
      };

      expect(RnrEntitlementCalculationService.isVulnerable(family)).toBe(true);

      const entitlement = RnrEntitlementCalculationService.calculateEntitlements(family);
      expect(entitlement.is_vulnerable).toBe(true);

      // Domain service no longer emits a flat VULNERABLE line.
      // Per-flag vulnerability grants come from rnr.vulnerability_rate via the DB-backed generator.
      const vulnItem = entitlement.items.find((i) => i.code === ('VULNERABLE' as string));
      expect(vulnItem).toBeUndefined();
      expect(entitlement.total_cash_entitlement.toNumber()).toBe(0);
    }
  });

  it('displaced vulnerable urban family receives urban house cash-in-lieu ₹5,00,000 + all statutory grants', () => {
    const family: PafFamilyCensusInput = {
      paf_id: 'PAF_URBAN_VULN',
      acq_mode_id: 'CBA',
      family_head_name: 'Anita Devi',
      is_urban: true,
      is_female_headed: true,
      paf_assets: [
        {
          asset_id: 'AST_URBAN_HOUSE',
          asset_class: 'STRUCTURE',
          asset_type: 'RESIDENTIAL',
          description: 'Urban 2-story building',
        },
      ],
    };

    const entitlement = RnrEntitlementCalculationService.calculateEntitlements(family);

    expect(entitlement.is_displaced).toBe(true);
    expect(entitlement.is_vulnerable).toBe(true);

    const houseItem = entitlement.items.find((i) => i.code === 'HOUSE_CASH_IN_LIEU');
    expect(houseItem?.amount.toNumber()).toBe(500000);

    const shiftingItem = entitlement.items.find((i) => i.code === 'SHIFTING');
    expect(shiftingItem?.amount.toNumber()).toBe(50000);

    const subsistenceItem = entitlement.items.find((i) => i.code === 'SUBSISTENCE');
    expect(subsistenceItem?.amount.toNumber()).toBe(36000);

    const vulnItem = entitlement.items.find((i) => i.code === ('VULNERABLE' as string));
    expect(vulnItem).toBeUndefined();

    // Total = 500,000 + 50,000 + 36,000 = 586,000 (no flat vulnerability grant)
    expect(entitlement.total_cash_entitlement.toNumber()).toBe(586000);
  });

  it('displaced family opting for house plot receives plot entitlement instead of cash-in-lieu', () => {
    const family: PafFamilyCensusInput = {
      paf_id: 'PAF_PLOT_OPT',
      acq_mode_id: 'CBA',
      family_head_name: 'Birsa Munda',
      is_urban: false,
      housing_option: 'PLOT',
      paf_assets: [
        {
          asset_id: 'AST_HOMESTEAD',
          asset_class: 'HOMESTEAD',
          asset_type: 'RESIDENTIAL',
        },
      ],
    };

    const entitlement = RnrEntitlementCalculationService.calculateEntitlements(family);

    expect(entitlement.plot_entitlement).toEqual({
      allocated: true,
      area_sqm: 100,
      location_type: 'RURAL',
    });

    // Cash in lieu should not be present
    expect(entitlement.items.find((i) => i.code === 'HOUSE_CASH_IN_LIEU')).toBeUndefined();

    // Shifting (50,000) + Subsistence (36,000) = 86,000
    expect(entitlement.total_cash_entitlement.toNumber()).toBe(86000);
  });

  it('Banker\'s rounding precision verification (ROUND_HALF_EVEN)', () => {
    // Banker's rounding tests:
    // Round half to nearest even digit:
    // 2.505 with precision 2 -> 2.50 (0 is even)
    // 2.515 with precision 2 -> 2.52 (1 is odd, rounds up to even 2)
    const valEven = new Decimal('2.505').toDecimalPlaces(2, Decimal.ROUND_HALF_EVEN);
    expect(valEven.toString()).toBe('2.5');

    const valOdd = new Decimal('2.515').toDecimalPlaces(2, Decimal.ROUND_HALF_EVEN);
    expect(valOdd.toString()).toBe('2.52');

    const valOddDown = new Decimal('2.525').toDecimalPlaces(2, Decimal.ROUND_HALF_EVEN);
    expect(valOddDown.toString()).toBe('2.52');
  });
});
