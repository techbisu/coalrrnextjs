import { describe, it, expect } from 'vitest'
import {
  isCodeLike,
  cleanProjectName,
  resolveProposalTitle,
  resolveProposalDescription,
  deduplicateAreaAndMine,
  resolveProposalSubtitle,
  getProposalValuationRateRows,
  parseCrossCollieryCodes,
} from '@/shared/utils/proposal.utils'

describe('proposal.utils', () => {
  describe('isCodeLike', () => {
    it('detects statutory proposal reference numbers as code-like', () => {
      expect(isCodeLike('ECL/4101/4103/0001/ACQ/0002')).toBe(true)
      expect(isCodeLike('PROP-2026-M2')).toBe(true)
      expect(isCodeLike('CLM_001')).toBe(true)
      expect(isCodeLike('4103')).toBe(true)
    })

    it('identifies descriptive human text as non-code', () => {
      expect(isCodeLike('Bankola Land Acquisition')).toBe(false)
      expect(isCodeLike('For coal mining purpose')).toBe(false)
      expect(isCodeLike('Direct Purchase of Tenancy Land')).toBe(false)
    })

    it('handles empty or null values', () => {
      expect(isCodeLike(null)).toBe(true)
      expect(isCodeLike('')).toBe(true)
      expect(isCodeLike('   ')).toBe(true)
    })
  })

  describe('cleanProjectName', () => {
    it('strips bracketed codes at the end of project names', () => {
      expect(cleanProjectName('Bankola CoalMine OCP Phase-I (ECL/4101/4103/0001)')).toBe('Bankola CoalMine OCP Phase-I')
      expect(cleanProjectName('Salanpur Project (PRJ-01)')).toBe('Salanpur Project')
      expect(cleanProjectName('Project Without Code')).toBe('Project Without Code')
    })

    it('falls back to Project for empty inputs', () => {
      expect(cleanProjectName('')).toBe('Project')
      expect(cleanProjectName(null)).toBe('Project')
    })
  })

  describe('resolveProposalTitle', () => {
    it('falls back to project land acquisition title when purpose is identical to proposal_no', () => {
      const title = resolveProposalTitle(
        'ECL/4101/4103/0001/ACQ/0002',
        'Bankola CoalMine OCP Phase-I (ECL/4101/4103/0001)',
        'ECL/4101/4103/0001/ACQ/0002'
      )
      expect(title).toBe('Bankola CoalMine OCP Phase-I Land Acquisition Proposal')
    })

    it('falls back when purpose is code-like even if proposal_no is omitted', () => {
      const title = resolveProposalTitle(
        'ECL/4101/4103/0001/ACQ/0002',
        'Bankola CoalMine OCP Phase-I'
      )
      expect(title).toBe('Bankola CoalMine OCP Phase-I Land Acquisition Proposal')
    })

    it('preserves genuine descriptive purpose as title', () => {
      const title = resolveProposalTitle(
        'Direct Purchase of Tenancy Land for Siding',
        'Bankola CoalMine OCP Phase-I',
        'ECL/4101/4103/0001/ACQ/0002'
      )
      expect(title).toBe('Direct Purchase of Tenancy Land for Siding')
    })
  })

  describe('resolveProposalDescription', () => {
    it('suppresses description when it matches proposal_no or is code-like', () => {
      expect(
        resolveProposalDescription('ECL/4101/4103/0001/ACQ/0002', 'ECL/4101/4103/0001/ACQ/0002')
      ).toBe('')
      expect(
        resolveProposalDescription('PROP-001', 'OTHER')
      ).toBe('')
    })

    it('retains genuine description', () => {
      expect(
        resolveProposalDescription('Acquisition for overburden dumping', 'ECL/4101/4103/0001/ACQ/0002')
      ).toBe('Acquisition for overburden dumping')
    })
  })

  describe('deduplicateAreaAndMine', () => {
    it('eliminates redundant Area Office labels', () => {
      expect(deduplicateAreaAndMine('BANKOLA AREA', 'BANKOLA AO')).toEqual(['BANKOLA AREA'])
      expect(deduplicateAreaAndMine('Bankola Area', 'Bankola Area Office')).toEqual(['Bankola Area'])
    })

    it('preserves distinct colliery names', () => {
      expect(deduplicateAreaAndMine('Bankola Area', 'Moira Colliery')).toEqual(['Bankola Area', 'Moira Colliery'])
    })

    it('handles UNK or empty mine codes', () => {
      expect(deduplicateAreaAndMine('Bankola Area', 'UNK')).toEqual(['Bankola Area'])
      expect(deduplicateAreaAndMine('Bankola Area', '')).toEqual(['Bankola Area'])
    })
  })

  describe('resolveProposalSubtitle', () => {
    it('produces clean non-redundant subtitle without duplicating title project name or area/mine', () => {
      const subtitle = resolveProposalSubtitle({
        title: 'Bankola CoalMine OCP Phase-I Land Acquisition Proposal',
        description: 'ECL/4101/4103/0001/ACQ/0002',
        proposalNo: 'ECL/4101/4103/0001/ACQ/0002',
        projectName: 'Bankola CoalMine OCP Phase-I (ECL/4101/4103/0001)',
        areaOffice: 'BANKOLA AREA',
        mineCd: 'BANKOLA AO',
        totalAreaAcres: '7.388999999999999',
        plotsCount: 4,
      })

      // Must not repeat project name since it is in title
      expect(subtitle).not.toContain('Bankola CoalMine OCP Phase-I')
      // Must not have floating point noise
      expect(subtitle).not.toContain('7.388999999999999')
      expect(subtitle).toContain('7.389 Acres')
      // Must not repeat BANKOLA AO when BANKOLA AREA is present
      expect(subtitle).not.toContain('BANKOLA AO')
      expect(subtitle).toContain('BANKOLA AREA')
      // Expected clean result
      expect(subtitle).toBe('BANKOLA AREA • 7.389 Acres • 4 Plots')
    })

    it('includes genuine purpose description if available', () => {
      const subtitle = resolveProposalSubtitle({
        title: 'Bankola CoalMine OCP Phase-I Land Acquisition Proposal',
        description: 'Direct Purchase for Quarry Expansion',
        proposalNo: 'ECL/4101/4103/0001/ACQ/0002',
        projectName: 'Bankola CoalMine OCP Phase-I',
        areaOffice: 'BANKOLA AREA',
        mineCd: 'BANKOLA AO',
        totalAreaAcres: '5.20',
      })

      expect(subtitle).toBe('Direct Purchase for Quarry Expansion • BANKOLA AREA • 5.2 Acres')
    })
  })

  describe('getProposalValuationRateRows', () => {
    it('returns all 4 valuation rate rows from proposal detail fields (string or number)', () => {
      const rows = getProposalValuationRateRows({
        rate_tenancy_with_emp: '1500000',
        rate_tenancy_no_emp: '3000000',
        rate_govt_land: 500000,
        rate_forest_land: 1200000,
      })

      expect(rows).toHaveLength(4)
      expect(rows.map((r) => ({ key: r.key, labelKey: r.labelKey, value: r.value }))).toEqual([
        { key: 'tenancy_with_emp', labelKey: 'rates.tenancy_with_emp', value: 1500000 },
        { key: 'tenancy_no_emp', labelKey: 'rates.tenancy_no_emp', value: 3000000 },
        { key: 'govt', labelKey: 'rates.govt', value: 500000 },
        { key: 'forest', labelKey: 'rates.forest', value: 1200000 },
      ])
    })

    it('falls back to DB rate_tenancy_land_* fields and normalizes null/negative to 0', () => {
      const rows = getProposalValuationRateRows({
        rate_tenancy_land_with_emp: 1250000,
        rate_tenancy_land_no_emp: null,
        rate_govt_land: -10,
        rate_forest_land: undefined,
      })

      expect(rows.map((r) => r.value)).toEqual([1250000, 0, 0, 0])
    })
  })

  describe('parseCrossCollieryCodes', () => {
    it('normalizes arrays, JSON strings, comma-delimited strings, and deduplicates codes', () => {
      expect(parseCrossCollieryCodes([' M01 ', 'M02', 'M01', ''])).toEqual(['M01', 'M02'])
      expect(parseCrossCollieryCodes('["M01", "M02", "M01"]')).toEqual(['M01', 'M02'])
      expect(parseCrossCollieryCodes('M01, M02, M01')).toEqual(['M01', 'M02'])
      expect(parseCrossCollieryCodes(null)).toEqual([])
      expect(parseCrossCollieryCodes('')).toEqual([])
    })
  })
})
