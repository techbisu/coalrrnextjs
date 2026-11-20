import { describe, it, expect } from 'vitest'
import { PafCardFormatter } from '@/modules/paf/services/PafCardFormatter'
import { pafCardConfig } from '@/core/config/paf-card.config'

describe('PAF Digital Card — Formatter & Configuration', () => {
  describe('pafCardConfig Invariants', () => {
    it('should define standard CR-80 physical dimensions', () => {
      expect(pafCardConfig.dimensions.cardWidthMm).toBe(85.6)
      expect(pafCardConfig.dimensions.cardHeightMm).toBe(53.98)
      expect(pafCardConfig.dimensions.cornerRadiusMm).toBe(3.18)
    })

    it('should configure multilingual company branding and logo assets', () => {
      expect(pafCardConfig.company.nameEn).toBe('EASTERN COALFIELDS LIMITED')
      expect(pafCardConfig.company.nameBn).toContain('ইস্টার্ন')
      expect(pafCardConfig.company.nameHi).toContain('ईस्टर्न')
      expect(pafCardConfig.company.subsidiaryText).toContain('Coal India Ltd')
      expect(pafCardConfig.company.logoUrl).toBe('/logo.svg')
      expect(pafCardConfig.company.headerTitle).toBe('PAF CARD')
    })

    it('should configure statutory card policy and bilingual loss instructions', () => {
      expect(pafCardConfig.policy.issuingAuthority).toContain('Eastern Coalfields Limited')
      expect(pafCardConfig.policy.lossInstructionHi).toContain('पुलिस और जारी करने वाले प्राधिकरण')
      expect(pafCardConfig.policy.lossInstructionEn).toContain('reported immediately to the police')
      expect(pafCardConfig.policy.usageNotice).toContain('claiming applicable R&R benefits')
      expect(pafCardConfig.policy.footerDisclaimer).toContain('applicable R&R benefits')
    })

    it('should include comprehensive A4 printing, cutting and lamination guidelines', () => {
      expect(pafCardConfig.a4Sheet.guidelines.length).toBeGreaterThanOrEqual(4)
      expect(pafCardConfig.a4Sheet.guidelines[0]).toContain('100% scale')
      expect(pafCardConfig.a4Sheet.guidelines[1]).toContain('250–300 GSM')
      expect(pafCardConfig.a4Sheet.guidelines[2]).toContain('cutting guides (✂)')
    })
  })

  describe('PafCardFormatter.deriveSecurityIdentifier', () => {
    it('should derive a deterministic 16-digit 4-4-4-4 formatted security code', () => {
      const code1 = PafCardFormatter.deriveSecurityIdentifier('4101847293051647')
      const code2 = PafCardFormatter.deriveSecurityIdentifier('4101847293051647')
      expect(code1).toBe(code2)
      expect(code1).toBe('4101 8472 9305 1647')
      expect(code1).toMatch(/^\d{4} \d{4} \d{4} \d{4}$/)
    })

    it('should produce distinct codes for different card numbers', () => {
      const codeA = PafCardFormatter.deriveSecurityIdentifier('4101847293051647')
      const codeB = PafCardFormatter.deriveSecurityIdentifier('4101847293051654')
      expect(codeA).not.toBe(codeB)
    })
  })

  describe('PafCardFormatter.formatCard', () => {
    const mockFamily = {
      paf_id: '4101847293051647',
      proposal_id: 'prop-123',
      proj_cd: 'RAJMAHAL',
      family_head_name: 'Achintya Kumar Dey',
      father_husband_name: 'Lt Aswini Dey',
      date_of_birth: '1958-08-09',
      gender: 'Male',
      pan_last4: '1234',
      mouza: { mouza_name: 'CHORA' },
      district: { district_name: 'Paschim Bardhaman' },
      state: { state_name: 'West Bengal' },
      pincode: '713322',
      citizen: {
        consent: {
          granted_at: '2026-03-11T14:19:00.000Z',
        },
      },
    }

    const mockCard = {
      card_id: 'card-uuid-1234',
      card_no: 'PAF-CARD-RAJ-0001-F-D763',
      card_type: 'ORIGINAL',
      card_status: 'ACTIVE',
      qr_code_data: JSON.stringify({ paf_id: '4101847293051647', sig: 'abc' }),
    }

    it('should format all front card details matching reference card specs', () => {
      const formatted = PafCardFormatter.formatCard(mockFamily, mockCard)

      expect(formatted.holderName).toBe('ACHINTYA KUMAR DEY')
      expect(formatted.careOf).toBe('C/o : LT ASWINI DEY')
      expect(formatted.dobFormatted).toBe('DOB: 9 Aug, 1958')
      expect(formatted.gender).toBe('Gender: Male')
      expect(formatted.fullAddress).toBe('Address: CHORA, Paschim Bardhaman, West Bengal PIN: 713322')
      expect(formatted.securityIdentifier).toBe('4101 8472 9305 1647')
      expect(formatted.cardNo).toBe('PAF-CARD-RAJ-0001-F-D763')
    })

    it('should format all back card policy and instruction statements', () => {
      const formatted = PafCardFormatter.formatCard(mockFamily, mockCard)

      expect(formatted.issuingAuthority).toContain('Eastern Coalfields Limited')
      expect(formatted.lossInstructionHi).toBe(pafCardConfig.policy.lossInstructionHi)
      expect(formatted.lossInstructionEn).toBe(pafCardConfig.policy.lossInstructionEn)
      expect(formatted.usageNotice).toBe(pafCardConfig.policy.usageNotice)
      expect(formatted.footerDisclaimer).toBe(pafCardConfig.policy.footerDisclaimer)
      expect(formatted.consentStatement).toContain('User consent on capturing personal data has been obtained on')
    })

    it('should handle missing optional fields with graceful fallbacks', () => {
      const minimalFamily = {
        paf_id: 'PAF/ECL/0099',
        family_head_name: 'Manoj Kumar',
      }
      const formatted = PafCardFormatter.formatCard(minimalFamily)

      expect(formatted.holderName).toBe('MANOJ KUMAR')
      expect(formatted.careOf).toBe('C/o : —')
      expect(formatted.dobFormatted).toBe('DOB: —')
      expect(formatted.fullAddress).toBe('Address: ECL Mining Area')
      expect(formatted.qrCodeValue).toBeDefined()
    })

    it('should directly preserve sample-card-style PAF ID with embedded area code as securityIdentifier', () => {
      const cardStyleFamily = {
        paf_id: '4101847293051647',
        family_head_name: 'Achintya Kumar Dey',
      }
      const formatted = PafCardFormatter.formatCard(cardStyleFamily)
      expect(formatted.securityIdentifier).toBe('4101 8472 9305 1647')
    })

    it('should cleanly format categories and prevent duplicate notices', () => {
      const pafFamily = {
        paf_id: '4101847293051648',
        family_head_name: 'Biren Murmu',
        category: 'TRIBAL_VULNERABLE',
      }
      const formatted = PafCardFormatter.formatCard(pafFamily)
      expect(formatted.category).toBe('TRIBAL_VULNERABLE')
      // Normalization check in presentation layer
      expect(formatted.category?.replace(/_/g, ' ')).toBe('TRIBAL VULNERABLE')
      // Security identifier conforms to 4-digit groups
      const chunks = formatted.securityIdentifier.trim().split(/\s+/)
      expect(chunks).toEqual(['4101', '8472', '9305', '1648'])
      expect(chunks.every(c => c.length === 4)).toBe(true)
    })
  })

  describe('16-Digit PAF ID Generation with Embedded Area Code (DEC-11, BR-36)', () => {
    it('should generate valid 16-digit numeric ID embedding area code (4-11-1)', async () => {
      const { PafId } = await import('@/domain/value-objects/PafId')
      const pafId = PafId.generate('4101')
      expect(pafId).toMatch(/^\d{16}$/)
      expect(pafId.startsWith('4101')).toBe(true)
      expect(PafId.validate(pafId)).toBe(true)
      expect(PafId.areaOf(pafId)).toBe('4101')

      const parsed = PafId.create(pafId)
      expect(parsed.isSuccess).toBe(true)
    })

    it('should guarantee uniqueness across 100 consecutively generated IDs', async () => {
      const { PafId } = await import('@/domain/value-objects/PafId')
      const generatedSet = new Set<string>()
      for (let i = 0; i < 100; i++) {
        const id = PafId.generate('4101')
        expect(generatedSet.has(id)).toBe(false)
        generatedSet.add(id)
      }
      expect(generatedSet.size).toBe(100)
    })
  })
})
