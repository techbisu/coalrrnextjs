import { describe, it, expect } from 'vitest'
import { ClaimTallyService } from '@/domain/services/claims/ClaimTallyService'

describe('ClaimTallyService', () => {
  it('evaluates exact khatian + exact acreage as Tier 1 MATCH', () => {
    const result = ClaimTallyService.evaluateMatch(
      {
        khatian_no: '101',
        own_share_acres: 0.5000,
        claimant_name: 'Ramesh Mahato',
        ownership_source: 'RECORDED_OWNER',
      },
      {
        khatian_no: '101',
        share_acres: 0.5000,
        owner_name: 'Ramesh Mahato',
        share_status: 'UNCLAIMED',
      }
    )

    expect(result.match_status).toBe('MATCH')
    expect(result.match_score).toBe(1.0000)
    expect(result.match_detail.tier).toBe(1)
    expect(result.match_detail.khatian).toBe('exact')
    expect(result.match_detail.acres).toBe('exact')
  })

  it('preserves Tier 1 MATCH even when name spelling differs (triage only)', () => {
    const result = ClaimTallyService.evaluateMatch(
      {
        khatian_no: '101',
        own_share_acres: 0.5000,
        claimant_name: 'Romesh Kumar Mahato',
        ownership_source: 'RECORDED_OWNER',
      },
      {
        khatian_no: '101',
        share_acres: 0.5000,
        owner_name: 'Ramesh Mahato',
        share_status: 'UNCLAIMED',
      }
    )

    expect(result.match_status).toBe('MATCH')
    expect(result.match_score).toBe(1.0000)
    expect(result.match_detail.tier).toBe(1)
    expect(result.match_detail.name_similarity).toBeGreaterThan(0.6)
  })

  it('routes INHERITED claims to Tier 2 PENDING_REVIEW', () => {
    const result = ClaimTallyService.evaluateMatch(
      {
        khatian_no: '102',
        own_share_acres: 0.3000,
        claimant_name: 'Mohan Mahato',
        ownership_source: 'INHERITED',
      },
      {
        khatian_no: '102',
        share_acres: 0.3000,
        owner_name: 'Sita Mahato',
        share_status: 'UNCLAIMED',
      }
    )

    expect(result.match_status).toBe('PENDING_REVIEW')
    expect(result.match_detail.tier).toBe(2)
    expect(result.match_detail.notes).toContain('BL&LRO authentication')
  })

  it('routes acreage mismatch to Tier 2 PENDING_REVIEW', () => {
    const result = ClaimTallyService.evaluateMatch(
      {
        khatian_no: '101',
        own_share_acres: 0.8000, // declared > slice
        claimant_name: 'Ramesh Mahato',
        ownership_source: 'RECORDED_OWNER',
      },
      {
        khatian_no: '101',
        share_acres: 0.5000,
        owner_name: 'Ramesh Mahato',
        share_status: 'UNCLAIMED',
      }
    )

    expect(result.match_status).toBe('PENDING_REVIEW')
    expect(result.match_detail.acres).toBe('excess')
    expect(result.match_detail.tier).toBe(2)
  })
})
