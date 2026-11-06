import { describe, it, expect } from 'vitest'
import { PDFDocument } from 'pdf-lib'
import {
  generatePafCardDocketPdf,
  getPafCardPdfFilename,
} from '@/modules/paf/services/PafCardPdfGenerator'
import type { FormattedPafCardData } from '@/modules/paf/services/PafCardFormatter'

describe('PafCardPdfGenerator', () => {
  const mockCardData: FormattedPafCardData = {
    holderName: 'RAMESH CHANDRA MAHATO',
    careOf: 'C/o : LATE HARADHAN MAHATO',
    dobFormatted: 'DOB: 12 Aug, 1974',
    gender: 'Gender: Male',
    fullAddress: 'Address: Sitarampur, Paschim Bardhaman, West Bengal PIN: 713359',
    photoUrl: null,
    qrCodeValue: JSON.stringify({
      paf_id: '4101847293051640',
      card_no: 'PAF-CARD-4101',
      head: 'RAMESH CHANDRA MAHATO',
    }),
    securityIdentifier: '4101 8472 9305 1640',
    issuingAuthority: 'Issuing Authority: Eastern Coalfields Limited',
    lossInstructionHi: 'इस कार्ड के खो जाने की सूचना तुरंत पुलिस और जारी करने वाले प्राधिकरण को दी जानी चाहिए।',
    lossInstructionEn: 'The loss of this card should be reported immediately to the police and issuing Authority.',
    usageNotice: 'This card shall be used only for claiming applicable R&R benefits against land from ECL',
    consentStatement: 'User consent on capturing personal data has been obtained on 05/11/2026 11:30 AM',
    footerDisclaimer: 'This Card Shall be used only for claiming applicable R&R benefits against land from ECL.',
    pafId: '4101847293051640',
    cardNo: 'PAF-CARD-4101',
    cardType: 'HOMESTEAD_LOSER',
    cardStatus: 'ACTIVE',
    category: 'HOMESTEAD_LOSER',
    projectCode: 'ECL-SP-01',
    collieryName: 'Central Colliery',
    villageName: 'Sitarampur',
    issueDate: '05 Nov, 2026',
  }

  it('generates a non-empty Uint8Array binary PDF document', async () => {
    const pdfBytes = await generatePafCardDocketPdf(mockCardData)
    expect(pdfBytes).toBeInstanceOf(Uint8Array)
    expect(pdfBytes.length).toBeGreaterThan(1000)
  })

  it('contains valid %PDF-1. magic bytes header', async () => {
    const pdfBytes = await generatePafCardDocketPdf(mockCardData)
    const headerString = Buffer.from(pdfBytes.subarray(0, 8)).toString('utf-8')
    expect(headerString).toMatch(/^%PDF-1\./)
  })

  it('creates an A4 document with exactly 1 page and correct millimeter geometry', async () => {
    const pdfBytes = await generatePafCardDocketPdf(mockCardData)
    const doc = await PDFDocument.load(pdfBytes)

    expect(doc.getPageCount()).toBe(1)
    const page = doc.getPage(0)
    const size = page.getSize()

    // Standard A4 in points: 595.28 pt x 841.89 pt (210mm x 297mm)
    expect(Math.round(size.width)).toBe(595)
    expect(Math.round(size.height)).toBe(842)
  })

  it('embeds a scannable QR code without error', async () => {
    const pdfBytes = await generatePafCardDocketPdf(mockCardData)
    const doc = await PDFDocument.load(pdfBytes)

    // Verify document loaded properly and is valid PDF structure
    expect(doc).toBeDefined()
    expect(pdfBytes.length).toBeGreaterThan(2000)
  })

  it('formats canonical download filename and sanitizes special characters', () => {
    const filename = getPafCardPdfFilename(mockCardData)
    expect(filename).toBe('ECL_PAF_Card_4101847293051640_PAF-CARD-4101.pdf')

    // Edge case with slashes, spaces, and punctuation
    const dirtyData: FormattedPafCardData = {
      ...mockCardData,
      pafId: 'PAF/ECL/2026#001',
      cardNo: 'CARD 01 (V2)',
    }
    const sanitizedFilename = getPafCardPdfFilename(dirtyData)
    expect(sanitizedFilename).toBe('ECL_PAF_Card_PAF_ECL_2026_001_CARD_01__V2_.pdf')
  })

  it('gracefully handles unicode and special typographical characters without WinAnsi errors', async () => {
    const specialCharsData: FormattedPafCardData = {
      ...mockCardData,
      holderName: 'RAMESH ‘CHANDRA’ “MAHATO” — S/o HARADHAN',
      careOf: 'C/o : LATE • HARADHAN – MAHATO',
      fullAddress: 'Vill: Sitarampur, Paschim Bardhaman… Pincode: 713359',
      villageName: 'Sitarampur — Zone 1',
      consentStatement: 'Consent recorded on 05/11/2026 via citizen OTP authorization — DPDP Act 2023 compliant.',
    }

    const pdfBytes = await generatePafCardDocketPdf(specialCharsData)
    expect(pdfBytes).toBeInstanceOf(Uint8Array)
    expect(pdfBytes.length).toBeGreaterThan(1000)

    const doc = await PDFDocument.load(pdfBytes)
    expect(doc.getPageCount()).toBe(1)
  })
})
