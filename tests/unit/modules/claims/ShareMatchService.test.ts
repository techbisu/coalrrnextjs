import { describe, it, expect } from 'vitest'
import Decimal from 'decimal.js'
import {
  ShareMatchService,
  NameNormalizer,
  JaroWinkler,
  ClaimPlotInput,
  ShareCandidate,
} from '@/modules/claims/services/ShareMatchService'

describe('ShareMatchService & Claim Tally Engine', () => {
  describe('NameNormalizer & JaroWinkler', () => {
    it('strips honorifics, titles, and relationship prefixes', () => {
      expect(NameNormalizer.normalize('Shri Ramesh Kumar Mahato')).toBe('ramesh mahato')
      expect(NameNormalizer.normalize('Smt. Sita Devi W/o Late Ramesh')).toBe('sita devi ramesh')
      expect(NameNormalizer.normalize('Mohd. Altaf S/O Late Karim')).toBe('altaf karim')
      expect(NameNormalizer.normalize('Dr. Bimal Chandra Roy')).toBe('bimal chandra roy')
    })

    it('computes exact Jaro-Winkler similarity for identical strings', () => {
      expect(JaroWinkler.similarity('subhash chandra', 'subhash chandra')).toBe(1.0)
      expect(JaroWinkler.similarity('', 'subhash')).toBe(0.0)
    })

    it('tolerates minor transliteration differences with high similarity (>= 0.90)', () => {
      // Subhash vs Shubhash
      const sim1 = JaroWinkler.nameSimilarity('subhash chandra', 'shubhash chandra')
      expect(sim1).toBeGreaterThanOrEqual(0.9)

      // Ramesh vs Romesh
      const sim2 = JaroWinkler.similarity('ramesh', 'romesh')
      expect(sim2).toBeGreaterThanOrEqual(0.89)
    })
  })

  describe('Scenario 1: Exact Match (Tier 1 MATCH)', () => {
    it('evaluates exact khatian, exact acreage, and matching name to MATCH', () => {
      const claim: ClaimPlotInput = {
        plot_schedule_id: 'SCHED-101',
        khatian_no: '101',
        claimed_area: 1.2500,
        claimant_name: 'Subhash Chandra',
        ownership_source: 'RECORDED_OWNER',
      }

      const candidate: ShareCandidate = {
        share_reg_id: 'SRG-001',
        schedule_id: 'SCHED-101',
        khatian_no: '101',
        share_area: 1.2500,
        owner_name: 'Subhash Chandra',
        share_status: 'UNCLAIMED',
      }

      const result = ShareMatchService.match(claim, [candidate])

      expect(result.tally_status).toBe('MATCH')
      expect(result.tally_score).toBe(1.0)
      expect(result.matched_share_id).toBe('SRG-001')
      expect(result.discrepancy_reasons).toHaveLength(0)
      expect(result.match_detail.tier).toBe(1)
      expect(result.match_detail.khatian).toBe('exact')
      expect(result.match_detail.acres).toBe('exact')
      expect(result.match_detail.name_similarity).toBe(1.0)
    })

    it('evaluates exact match even with honorific differences in name', () => {
      const claim: ClaimPlotInput = {
        plot_schedule_id: 'SCHED-101',
        khatian_no: '101',
        claimed_area: '0.8500',
        claimant_name: 'Shri Ramesh Kumar Mahato',
        ownership_source: 'RECORDED_OWNER',
      }

      const candidate: ShareCandidate = {
        share_reg_id: 'SRG-002',
        schedule_id: 'SCHED-101',
        khatian_no: '101',
        share_area: new Decimal('0.8500'),
        owner_name: 'Ramesh Mahato',
        share_status: 'UNCLAIMED',
      }

      const result = ShareMatchService.match(claim, [candidate])

      expect(result.tally_status).toBe('MATCH')
      expect(result.tally_score).toBe(1.0)
      expect(result.matched_share_id).toBe('SRG-002')
      expect(result.match_detail.tier).toBe(1)
    })
  })

  describe('Scenario 2: Slight Name Variation & Transliteration (MATCH vs PENDING_REVIEW)', () => {
    it('evaluates minor transliteration as MATCH when name score >= 0.90', () => {
      const claim: ClaimPlotInput = {
        plot_schedule_id: 'SCHED-101',
        khatian_no: '105',
        claimed_area: 2.0000,
        claimant_name: 'Romesh Chandra Roy',
        ownership_source: 'RECORDED_OWNER',
      }

      const candidate: ShareCandidate = {
        share_reg_id: 'SRG-003',
        schedule_id: 'SCHED-101',
        khatian_no: '105',
        share_area: 2.0000,
        owner_name: 'Ramesh Chandra Roy',
        share_status: 'UNCLAIMED',
      }

      const result = ShareMatchService.match(claim, [candidate])

      expect(result.tally_status).toBe('MATCH')
      expect(result.tally_score).toBeGreaterThanOrEqual(0.9)
      expect(result.matched_share_id).toBe('SRG-003')
      expect(result.match_detail.tier).toBe(1)
    })

    it('routes moderate name difference (0.70 - 0.89) to PENDING_REVIEW', () => {
      const claim: ClaimPlotInput = {
        plot_schedule_id: 'SCHED-101',
        khatian_no: '105',
        claimed_area: 2.0000,
        claimant_name: 'Subhash Chandra Mahato',
        ownership_source: 'RECORDED_OWNER',
      }

      const candidate: ShareCandidate = {
        share_reg_id: 'SRG-004',
        schedule_id: 'SCHED-101',
        khatian_no: '105',
        share_area: 2.0000,
        owner_name: 'Subhash Mahato',
        share_status: 'UNCLAIMED',
      }

      const result = ShareMatchService.match(claim, [candidate])

      expect(result.tally_status).toBe('PENDING_REVIEW')
      expect(result.tally_score).toBeGreaterThanOrEqual(0.7)
      expect(result.tally_score).toBeLessThan(0.9)
      // Must remain unlinked during PENDING_REVIEW!
      expect(result.matched_share_id).toBeNull()
      expect(result.candidate_share_id).toBe('SRG-004')
      expect(result.match_detail.tier).toBe(2)
      expect(result.discrepancy_reasons.some((r) => r.includes('requires review'))).toBe(true)
    })
  })

  describe('Scenario 3: Acreage Discrepancy (PENDING_REVIEW vs MISMATCH)', () => {
    it('routes acreage discrepancy within 10% tolerance to PENDING_REVIEW', () => {
      const claim: ClaimPlotInput = {
        plot_schedule_id: 'SCHED-101',
        khatian_no: '201',
        claimed_area: 1.0500, // 5% discrepancy from 1.0000
        claimant_name: 'Anil Soren',
        ownership_source: 'RECORDED_OWNER',
      }

      const candidate: ShareCandidate = {
        share_reg_id: 'SRG-005',
        schedule_id: 'SCHED-101',
        khatian_no: '201',
        share_area: 1.0000,
        owner_name: 'Anil Soren',
        share_status: 'UNCLAIMED',
      }

      const result = ShareMatchService.match(claim, [candidate])

      expect(result.tally_status).toBe('PENDING_REVIEW')
      expect(result.matched_share_id).toBeNull()
      expect(result.match_detail.tier).toBe(2)
      expect(result.match_detail.acres).toBe('excess')
      expect(
        result.discrepancy_reasons.some((r) => r.includes('within 10% threshold'))
      ).toBe(true)
    })

    it('routes acreage discrepancy exceeding 10% threshold to MISMATCH', () => {
      const claim: ClaimPlotInput = {
        plot_schedule_id: 'SCHED-101',
        khatian_no: '201',
        claimed_area: 1.2500, // 25% discrepancy from 1.0000
        claimant_name: 'Anil Soren',
        ownership_source: 'RECORDED_OWNER',
      }

      const candidate: ShareCandidate = {
        share_reg_id: 'SRG-005',
        schedule_id: 'SCHED-101',
        khatian_no: '201',
        share_area: 1.0000,
        owner_name: 'Anil Soren',
        share_status: 'UNCLAIMED',
      }

      const result = ShareMatchService.match(claim, [candidate])

      expect(result.tally_status).toBe('MISMATCH')
      expect(result.matched_share_id).toBeNull()
      expect(result.match_detail.tier).toBe(3)
      expect(result.tally_score).toBeLessThan(0.7)
      expect(
        result.discrepancy_reasons.some((r) => r.includes('exceeds 10% threshold'))
      ).toBe(true)
    })

    it('routes inherited partial share claims to PENDING_REVIEW (not MISMATCH)', () => {
      const claim: ClaimPlotInput = {
        plot_schedule_id: 'SCHED-101',
        khatian_no: '202',
        claimed_area: 0.5000, // Claiming 0.5 out of 1.5 acres of deceased ancestor
        claimant_name: 'Prakash Besra',
        ownership_source: 'INHERITED',
      }

      const candidate: ShareCandidate = {
        share_reg_id: 'SRG-006',
        schedule_id: 'SCHED-101',
        khatian_no: '202',
        share_area: 1.5000,
        owner_name: 'Late Somai Besra',
        share_status: 'UNCLAIMED',
      }

      const result = ShareMatchService.match(claim, [candidate])

      expect(result.tally_status).toBe('PENDING_REVIEW')
      expect(result.matched_share_id).toBeNull()
      expect(result.match_detail.tier).toBe(2)
      expect(result.match_detail.acres).toBe('partial')
      expect(
        result.discrepancy_reasons.some((r) => r.includes('BL&LRO authentication'))
      ).toBe(true)
    })
  })

  describe('Scenario 4: Completely Unmapped Khatian / Plot Scenario (MISMATCH)', () => {
    it('evaluates unmapped khatian to MISMATCH with score 0.0000', () => {
      const claim: ClaimPlotInput = {
        plot_schedule_id: 'SCHED-101',
        khatian_no: '999', // Not in register
        claimed_area: 1.0000,
        claimant_name: 'Ramesh Mahato',
      }

      const candidate: ShareCandidate = {
        share_reg_id: 'SRG-007',
        schedule_id: 'SCHED-101',
        khatian_no: '101',
        share_area: 1.0000,
        owner_name: 'Ramesh Mahato',
      }

      const result = ShareMatchService.match(claim, [candidate])

      expect(result.tally_status).toBe('MISMATCH')
      expect(result.tally_score).toBe(0.0)
      expect(result.matched_share_id).toBeNull()
      expect(result.discrepancy_reasons).toContain(
        'Khatian not found in share register for this plot'
      )
      expect(result.match_detail.tier).toBe(3)
      expect(result.match_detail.khatian).toBe('mismatch')
    })

    it('evaluates empty candidate list to MISMATCH with score 0.0000', () => {
      const claim: ClaimPlotInput = {
        plot_schedule_id: 'SCHED-101',
        khatian_no: '101',
        claimed_area: 1.0000,
        claimant_name: 'Ramesh Mahato',
      }

      const result = ShareMatchService.match(claim, [])

      expect(result.tally_status).toBe('MISMATCH')
      expect(result.tally_score).toBe(0.0)
      expect(result.matched_share_id).toBeNull()
      expect(result.discrepancy_reasons).toContain(
        'No share register records found for this plot schedule'
      )
    })
  })

  describe('Scenario 5: Decimal.js Precision with 4 Decimal Places (± 0.0001 Tolerance)', () => {
    it('accepts area difference exactly equal to 0.0001 acres as exact MATCH', () => {
      const claim: ClaimPlotInput = {
        khatian_no: '301',
        claimed_area: new Decimal('1.2345'),
        claimant_name: 'Mohan Lal',
      }

      const candidate: ShareCandidate = {
        share_reg_id: 'SRG-008',
        khatian_no: '301',
        share_area: new Decimal('1.2346'), // diff = 0.0001 (within tolerance)
        owner_name: 'Mohan Lal',
      }

      const result = ShareMatchService.match(claim, [candidate])

      expect(result.tally_status).toBe('MATCH')
      expect(result.matched_share_id).toBe('SRG-008')
      expect(result.match_detail.acres).toBe('exact')
      expect(result.discrepancy_reasons).toHaveLength(0)
    })

    it('triggers PENDING_REVIEW when area difference is 0.0002 acres (exceeds 0.0001 tolerance)', () => {
      const claim: ClaimPlotInput = {
        khatian_no: '301',
        claimed_area: new Decimal('1.2345'),
        claimant_name: 'Mohan Lal',
      }

      const candidate: ShareCandidate = {
        share_reg_id: 'SRG-009',
        khatian_no: '301',
        share_area: new Decimal('1.2347'), // diff = 0.0002 (exceeds 0.0001 tolerance, but within 10%)
        owner_name: 'Mohan Lal',
      }

      const result = ShareMatchService.match(claim, [candidate])

      expect(result.tally_status).toBe('PENDING_REVIEW')
      expect(result.matched_share_id).toBeNull()
      expect(result.match_detail.acres).toBe('partial')
      expect(
        result.discrepancy_reasons.some((r) => r.includes('within 10% threshold'))
      ).toBe(true)
    })

    it('avoids IEEE-754 floating-point drift on repeated additions', () => {
      // 0.1 + 0.2 in standard JS float is 0.30000000000000004
      const d1 = new Decimal('0.1000')
      const d2 = new Decimal('0.2000')
      const sum = d1.plus(d2)

      const claim: ClaimPlotInput = {
        khatian_no: '302',
        claimed_area: sum, // Exactly 0.3000
        claimant_name: 'Suresh Das',
      }

      const candidate: ShareCandidate = {
        share_reg_id: 'SRG-010',
        khatian_no: '302',
        share_area: '0.3000',
        owner_name: 'Suresh Das',
      }

      const result = ShareMatchService.match(claim, [candidate])

      expect(result.tally_status).toBe('MATCH')
      expect(result.match_detail.acres).toBe('exact')
    })
  })
})
