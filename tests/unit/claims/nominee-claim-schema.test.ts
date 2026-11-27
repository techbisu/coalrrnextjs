import { describe, it, expect } from 'vitest'
import { nomineeClaimSchema } from '@/shared/schemas/nominee-claim.schema'

describe('nomineeClaimSchema', () => {
  const userPayload = {
    claim_id: 'CLM-2026-4101-0206',
    nominee_name: 'demo',
    relationship_with_landloser: 'Son',
    nominee_pan_no: 'ACDFR4567U',
    nominee_aadhaar_epic: '789078907890',
    date_of_birth: '2000-01-01',
    gender: 'Male',
    caste_category: 'General',
    educational_qualification: '10th Pass (Matriculate)',
    present_address: 'demo',
    nomination_share_percentage: 100,
    total_nominated_share_acres: 1.2,
    nominated_share_acres: 1.2,
  }

  it('successfully parses valid payload when form_d_declaration is omitted (defaults to true)', () => {
    const result = nomineeClaimSchema.safeParse(userPayload)
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.form_d_declaration).toBe(true)
      expect(result.data.claim_id).toBe('CLM-2026-4101-0206')
      expect(result.data.nominee_name).toBe('demo')
      expect(result.data.nominee_pan_no).toBe('ACDFR4567U')
    }
  })

  it('successfully parses payload when form_d_declaration is explicitly true', () => {
    const result = nomineeClaimSchema.safeParse({
      ...userPayload,
      form_d_declaration: true,
    })
    expect(result.success).toBe(true)
  })

  it('rejects payload when form_d_declaration is explicitly false', () => {
    const result = nomineeClaimSchema.safeParse({
      ...userPayload,
      form_d_declaration: false,
    })
    expect(result.success).toBe(false)
  })

  it('rejects payload when nominee_pan_no is missing or empty', () => {
    const withoutPan = { ...userPayload }
    delete (withoutPan as any).nominee_pan_no
    const resultMissing = nomineeClaimSchema.safeParse(withoutPan)
    expect(resultMissing.success).toBe(false)

    const resultEmpty = nomineeClaimSchema.safeParse({
      ...userPayload,
      nominee_pan_no: '',
    })
    expect(resultEmpty.success).toBe(false)
  })

  it('rejects invalid PAN formats and normalizes lowercase/spaces', () => {
    const resultInvalid = nomineeClaimSchema.safeParse({
      ...userPayload,
      nominee_pan_no: 'INVALID123',
    })
    expect(resultInvalid.success).toBe(false)

    const resultLowercase = nomineeClaimSchema.safeParse({
      ...userPayload,
      nominee_pan_no: ' acdfr4567u ',
    })
    expect(resultLowercase.success).toBe(true)
    if (resultLowercase.success) {
      expect(resultLowercase.data.nominee_pan_no).toBe('ACDFR4567U')
    }
  })
})
