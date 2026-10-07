/**
 * PAF Identity Card Configuration
 *
 * Single source of truth for Project Affected Family (PAF) Digital & Physical Card
 * styling, policy text, legal instructions, and printable A4 specifications.
 * Strictly adheres to .agents/rules/config-management.md (zero hardcoding).
 */

export interface PafCardConfig {
  company: {
    nameEn: string
    nameBn: string
    nameHi: string
    subsidiaryText: string
    logoUrl: string
    watermarkUrl: string
    headerTitle: string
  }
  theme: {
    primaryColor: string
    headerGradient: string
    cardBackground: string
    textColor: string
    accentColor: string
    fontFamily: string
  }
  policy: {
    policyHeader: string
    issuingAuthority: string
    instructionHeader: string
    lossInstructionHi: string
    lossInstructionEn: string
    usageNotice: string
    consentNoticeTemplate: string
    footerDisclaimer: string
  }
  dimensions: {
    cardWidthMm: number
    cardHeightMm: number
    cornerRadiusMm: number
    aspectRatio: string
  }
  a4Sheet: {
    docketTitle: string
    docketSubtitle: string
    guidelinesTitle: string
    guidelines: string[]
  }
}

export const pafCardConfig: PafCardConfig = {
  company: {
    nameEn: 'EASTERN COALFIELDS LIMITED',
    nameBn: 'ইস্টার্ন কোলফিল্ডস লিমিটেড',
    nameHi: 'ईस्टर्न कोलफील्ड्स लिमिटेड',
    subsidiaryText: '(A Govt. of India Undertaking & A Subsidiary of Coal India Ltd.)',
    logoUrl: '/logo.svg',
    watermarkUrl: '/logo.svg',
    headerTitle: 'PAF CARD',
  },
  theme: {
    primaryColor: '#0A2572',
    headerGradient: 'linear-gradient(135deg, #0A2572 0%, #0D3494 100%)',
    cardBackground: '#FFFFFF',
    textColor: '#0F172A',
    accentColor: '#1E40AF',
    fontFamily: 'Inter, "Noto Sans Devanagari", "Noto Sans Bengali", system-ui, sans-serif',
  },
  policy: {
    policyHeader: 'Card Policy -',
    issuingAuthority: 'निर्गम प्राधिकारी/Issuing Authority Eastern Coalfields Limited',
    instructionHeader: 'अनुदेश/Instruction',
    lossInstructionHi:
      'इस कार्ड के खो जाने की सूचना तुरंत पुलिस और जारी करने वाले प्राधिकरण को दी जानी चाहिए। पीएएफ कार्ड के खो जाने पर नियमानुसार जुर्माना लगाया जाएगा।',
    lossInstructionEn:
      'The loss of this card should be reported immediately to the police and issuing Authority. Penalty as per rule will be imposed for the loss of PAF card.',
    usageNotice: 'This card shall be used only for claiming applicable R&R benefits against land from ECL',
    consentNoticeTemplate: 'User consent on capturing personal data has been obtained on {datetime}',
    footerDisclaimer: 'This Card Shall be used only for claiming applicable R&R benefits against land from ECL.',
  },
  dimensions: {
    cardWidthMm: 85.6,
    cardHeightMm: 53.98,
    cornerRadiusMm: 3.18,
    aspectRatio: '85.6 / 53.98',
  },
  a4Sheet: {
    docketTitle: 'PROJECT AFFECTED FAMILY (PAF) IDENTITY CARD DOCKET',
    docketSubtitle: 'Official Statutory Identification & Rehabilitation Record — Eastern Coalfields Limited',
    guidelinesTitle: 'Printing, Cutting & Lamination Guidelines',
    guidelines: [
      'Print on standard A4 paper (210mm × 297mm) at 100% scale (Do NOT select "Fit to Printable Area").',
      'Recommended paper: 250–300 GSM glossy photo paper or heavy card stock for archival quality.',
      'Carefully cut along the outer dashed cutting guides (✂) using a rotary paper trimmer or scissors.',
      'Fold along the vertical center guide for a dual-sided card, or insert both halves into a CR-80 laminating pouch.',
      'Scan the QR code with any smartphone camera to verify statutory authenticity on the live ECL COALRR registry.',
    ],
  },
} as const
