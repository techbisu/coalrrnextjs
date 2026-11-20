import { pafCardConfig } from '@/core/config/paf-card.config'
import { parseTimestamp } from '@/shared/utils/epoch'

export interface FormattedPafCardData {
  // Front details
  holderName: string
  careOf: string
  dobFormatted: string
  gender: string
  fullAddress: string
  photoUrl: string | null
  qrCodeValue: string
  securityIdentifier: string
  
  // Back details
  issuingAuthority: string
  lossInstructionHi: string
  lossInstructionEn: string
  usageNotice: string
  consentStatement: string
  footerDisclaimer: string
  
  // Metadata
  pafId: string
  cardNo: string
  cardType: string
  cardStatus: string

  // Statutory Card Details
  category?: string
  projectCode?: string
  collieryName?: string
  villageName?: string
  issueDate?: string
}

export class PafCardFormatter {
  /**
   * Formats a 16-digit stored PAF ID string into 4-4-4-4 Aadhaar display spacing (DEC-11).
   * e.g. '4101847293051647' -> '4101 8472 9305 1647'
   * Spacing is render-only: never stored in DB or URLs.
   */
  static formatDisplay(rawPafId: string): string {
    const cleaned = (rawPafId || '').replace(/[\s-]/g, '')
    if (cleaned.length === 16) {
      return `${cleaned.slice(0, 4)} ${cleaned.slice(4, 8)} ${cleaned.slice(8, 12)} ${cleaned.slice(12, 16)}`
    }
    return rawPafId
  }

  /**
   * Renders the front security identifier in 4-4-4-4 spaced form.
   */
  static deriveSecurityIdentifier(pafIdOrCardNo: string): string {
    return this.formatDisplay(pafIdOrCardNo)
  }

  /**
   * Formats raw family and card properties into digital card display model.
   */
  static formatCard(family: any, card?: any): FormattedPafCardData {
    const cardData = card?.card_data || {}
    const pafId = family.paf_id || card?.paf_id || 'PAF/UNKNOWN'
    const cardNo = card?.card_no || `PAF-CARD-${pafId.replace(/[^a-zA-Z0-9]/g, '-')}`

    // 1. Holder Name
    const holderName = (
      family.family_head_name ||
      cardData.family_head_name ||
      family.owner?.owner_name ||
      family.citizen?.full_name ||
      'UNKNOWN HOLDER'
    ).toUpperCase()

    // 2. Care of (Father / Husband / Guardian)
    const rawCo =
      family.father_husband_name ||
      cardData.father_husband_name ||
      family.citizen?.father_husband_name ||
      family.owner?.father_name ||
      family.members?.find((m: any) => m.relation === 'FATHER' || m.relation === 'SPOUSE')?.member_name ||
      ''
    const careOf = rawCo ? `C/o : ${rawCo.toUpperCase()}` : 'C/o : —'

    // 3. Date of Birth
    const rawDob =
      family.date_of_birth ||
      cardData.date_of_birth ||
      family.citizen?.date_of_birth ||
      null
    let dobFormatted = 'DOB: —'
    if (rawDob) {
      try {
        const ms = parseTimestamp(rawDob)
        const d = ms !== null && ms > 0 ? new Date(ms) : new Date(rawDob)
        if (!isNaN(d.getTime())) {
          const day = d.getDate()
          const month = d.toLocaleString('en-US', { month: 'short' })
          const year = d.getFullYear()
          dobFormatted = `DOB: ${day} ${month}, ${year}`
        } else {
          dobFormatted = `DOB: ${rawDob}`
        }
      } catch {
        dobFormatted = `DOB: ${rawDob}`
      }
    } else if (family.age || cardData.age) {
      const approxYear = new Date().getFullYear() - (family.age || cardData.age)
      dobFormatted = `DOB: Approx. ${approxYear} (${family.age || cardData.age} Yrs)`
    }

    // 4. Gender
    const rawGender = (
      family.gender ||
      cardData.gender ||
      family.citizen?.gender ||
      (family.is_female_headed ? 'Female' : 'Male')
    )
    const gender = `Gender: ${rawGender.charAt(0).toUpperCase() + rawGender.slice(1).toLowerCase()}`

    // 5. Full Address
    const addressParts: string[] = []
    const mouzaName = family.mouza?.mouza_name || family.socioeconomic?.village || family.village || ''
    const districtName = family.district?.district_name || family.socioeconomic?.district || family.district || ''
    const stateName = family.state?.state_name || family.socioeconomic?.state || (typeof family.state === 'string' ? family.state : '')
    const pin = family.socioeconomic?.pincode || family.pincode || family.pin || ''

    if (mouzaName) addressParts.push(mouzaName)
    if (districtName) addressParts.push(districtName)
    if (stateName) addressParts.push(stateName)
    const addressStr = addressParts.length > 0 ? addressParts.join(', ') : 'ECL Mining Area'
    const fullAddress = pin ? `Address: ${addressStr} PIN: ${pin}` : `Address: ${addressStr}`

    // 6. Security Identifier: 4-4-4-4 spaced 16-digit PAF identifier (DEC-11)
    const securityIdentifier = this.formatDisplay(pafId)

    // 7. QR Code Value
    // Encodes a verifiable digital payload linking to COALRR card verification
    const qrCodeValue =
      card?.qr_code_data ||
      JSON.stringify({
        paf_id: pafId,
        card_no: cardNo,
        head: holderName,
        pan_last4: family.pan_last4 || '',
        sec_id: securityIdentifier,
      })

    // 8. Photo URL
    const photoUrl =
      family.photo_url ||
      family.citizen?.photo_url ||
      cardData.photo_url ||
      null

    // 9. Consent Timestamp
    let consentDateStr = '19/11/2026 2:19 PM' // default reference style
    const consentTs = family.citizen?.consent?.granted_at || family.entry_ts || family.pan_verified_ts
    if (consentTs) {
      try {
        const ms = parseTimestamp(consentTs)
        if (ms !== null && ms > 0) {
          const dateObj = new Date(ms)
          const dd = String(dateObj.getDate()).padStart(2, '0')
          const mm = String(dateObj.getMonth() + 1).padStart(2, '0')
          const yyyy = dateObj.getFullYear()
          let hours = dateObj.getHours()
          const minutes = String(dateObj.getMinutes()).padStart(2, '0')
          const ampm = hours >= 12 ? 'PM' : 'AM'
          hours = hours % 12 || 12
          consentDateStr = `${dd}/${mm}/${yyyy} ${hours}:${minutes} ${ampm}`
        }
      } catch {
        // fallback
      }
    }

    const consentStatement = pafCardConfig.policy.consentNoticeTemplate.replace('{datetime}', consentDateStr)

    // 10. Statutory Card Details
    const category = family.category || family.census_category || cardData.category || 'HOMESTEAD_LOSER'
    const projectCode = family.project_code || family.project?.project_code || cardData.project_code || 'ECL-SP-01'
    const collieryName = family.colliery_name || family.colliery?.colliery_name || cardData.colliery_name || 'Central Colliery'
    const villageName = family.mouza?.mouza_name || family.socioeconomic?.village || family.village || cardData.village_name || 'Sitarampur'

    let issueDate = '19 Nov, 2026'
    const rawIssueDate = card?.issued_at || card?.created_at || family.entry_ts || family.created_at || new Date()
    try {
      const ms = parseTimestamp(rawIssueDate)
      if (ms !== null && ms > 0) {
        const idDate = new Date(ms)
        const day = String(idDate.getDate()).padStart(2, '0')
        const month = idDate.toLocaleString('en-US', { month: 'short' })
        const year = idDate.getFullYear()
        issueDate = `${day} ${month}, ${year}`
      }
    } catch {
      // keep fallback
    }

    return {
      holderName,
      careOf,
      dobFormatted,
      gender,
      fullAddress,
      photoUrl,
      qrCodeValue,
      securityIdentifier,
      issuingAuthority: pafCardConfig.policy.issuingAuthority,
      lossInstructionHi: pafCardConfig.policy.lossInstructionHi,
      lossInstructionEn: pafCardConfig.policy.lossInstructionEn,
      usageNotice: pafCardConfig.policy.usageNotice,
      consentStatement,
      footerDisclaimer: pafCardConfig.policy.footerDisclaimer,
      pafId,
      cardNo,
      cardType: card?.card_type || 'ORIGINAL',
      cardStatus: card?.card_status || 'ACTIVE',
      category,
      projectCode,
      collieryName,
      villageName,
      issueDate,
    }
  }
}
