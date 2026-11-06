import { PDFDocument, rgb, StandardFonts } from 'pdf-lib'
import QRCode from 'qrcode'
import { pafCardConfig } from '@/core/config/paf-card.config'
import type { FormattedPafCardData } from './PafCardFormatter'

/**
 * Sanitizes input strings to ensure full compatibility with pdf-lib standard Helvetica (WinAnsi).
 * Replaces non-WinAnsi typographical characters (smart quotes, dashes, scissors, etc.) with safe ASCII equivalents.
 */
function sanitizeForWinAnsi(text: string | null | undefined): string {
  if (!text) return ''
  return String(text)
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[\u2022\u25E6\u2219]/g, '*')
    .replace(/[\u2700-\u2704]/g, '')
    .replace(/[\u2500-\u257F]/g, '-')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, ' ')
    .trim()
}

/**
 * Wraps text into multiple lines given a max character length per line.
 */
function wrapText(text: string, maxCharsPerLine: number): string[] {
  const words = text.split(/\s+/)
  const lines: string[] = []
  let currentLine = ''

  for (const word of words) {
    if (!currentLine) {
      currentLine = word
    } else if ((currentLine + ' ' + word).length <= maxCharsPerLine) {
      currentLine += ' ' + word
    } else {
      lines.push(currentLine)
      currentLine = word
    }
  }
  if (currentLine) {
    lines.push(currentLine)
  }
  return lines
}

/**
 * Generates an official statutory ISO CR-80 PAF Card and A4 Docket PDF.
 * Uses exact physical millimeter geometry matching CIL R&R Policy 2012 / ISO CR-80 (85.6mm x 53.98mm).
 *
 * @param cardData Formatted PAF Card data model
 * @returns Uint8Array containing binary PDF document
 */
export async function generatePafCardDocketPdf(cardData: FormattedPafCardData): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create()

  // Standard A4 dimensions in points: 210mm x 297mm -> 595.28 pt x 841.89 pt
  const pageWidth = 595.28
  const pageHeight = 841.89
  const page = pdfDoc.addPage([pageWidth, pageHeight])

  // Standard Helvetica fonts (WinAnsi compatible)
  const helvetica = await pdfDoc.embedFont(StandardFonts.Helvetica)
  const helveticaBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold)

  // Color Palette
  const primaryColor = rgb(10 / 255, 37 / 255, 114 / 255) // #0A2572 Eastern Coalfields Blue
  const secondaryColor = rgb(30 / 255, 64 / 255, 175 / 255) // #1E40AF Accent Blue
  const slate900 = rgb(15 / 255, 23 / 255, 42 / 255)
  const slate800 = rgb(30 / 255, 41 / 255, 59 / 255)
  const slate600 = rgb(71 / 255, 85 / 255, 105 / 255)
  const slate500 = rgb(100 / 255, 116 / 255, 139 / 255)
  const slate400 = rgb(148 / 255, 163 / 255, 184 / 255)
  const slate300 = rgb(203 / 255, 213 / 255, 225 / 255)
  const slate200 = rgb(226 / 255, 232 / 255, 240 / 255)
  const slate100 = rgb(241 / 255, 245 / 255, 249 / 255)
  const slate50 = rgb(248 / 255, 250 / 255, 252 / 255)
  const white = rgb(1, 1, 1)

  const leftMargin = 32
  const rightMargin = 32
  const printableWidth = pageWidth - leftMargin - rightMargin

  // ==========================================
  // 1. DOCKET HEADER BAND
  // ==========================================
  page.drawText('MINISTRY OF COAL - GOVERNMENT OF INDIA', {
    x: leftMargin,
    y: 812,
    font: helveticaBold,
    size: 8,
    color: slate600,
  })

  page.drawText(pafCardConfig.company.nameEn, {
    x: leftMargin,
    y: 795,
    font: helveticaBold,
    size: 13,
    color: primaryColor,
  })

  page.drawText(pafCardConfig.company.subsidiaryText, {
    x: leftMargin,
    y: 783,
    font: helvetica,
    size: 7.5,
    color: slate600,
  })

  page.drawText('Official Statutory Identification & Rehabilitation Record -- Eastern Coalfields Limited', {
    x: leftMargin,
    y: 772,
    font: helvetica,
    size: 7,
    color: slate500,
  })

  // Right Header Badge
  const badgeWidth = 148
  const badgeHeight = 18
  const badgeX = pageWidth - rightMargin - badgeWidth
  page.drawRectangle({
    x: badgeX,
    y: 792,
    width: badgeWidth,
    height: badgeHeight,
    color: primaryColor,
  })

  page.drawText('STATUTORY IDENTITY DOCKET', {
    x: badgeX + 11,
    y: 797,
    font: helveticaBold,
    size: 7.5,
    color: white,
  })

  const issueDateFormatted = sanitizeForWinAnsi(cardData.issueDate || '05 Nov, 2026')
  page.drawText(`DATE: ${issueDateFormatted}`, {
    x: badgeX + 18,
    y: 780,
    font: helveticaBold,
    size: 7.5,
    color: slate600,
  })

  // Docket Main Title & Subtitle
  const titleText = sanitizeForWinAnsi(pafCardConfig.a4Sheet.docketTitle)
  const titleWidth = helveticaBold.widthOfTextAtSize(titleText, 11)
  page.drawText(titleText, {
    x: (pageWidth - titleWidth) / 2,
    y: 748,
    font: helveticaBold,
    size: 11,
    color: slate900,
  })

  const subtitleText = sanitizeForWinAnsi(pafCardConfig.a4Sheet.docketSubtitle)
  const subtitleWidth = helvetica.widthOfTextAtSize(subtitleText, 7.5)
  page.drawText(subtitleText, {
    x: (pageWidth - subtitleWidth) / 2,
    y: 736,
    font: helvetica,
    size: 7.5,
    color: slate600,
  })

  // Separator rule
  page.drawLine({
    start: { x: leftMargin, y: 726 },
    end: { x: pageWidth - rightMargin, y: 726 },
    thickness: 1.5,
    color: primaryColor,
  })

  // ==========================================
  // 2. PAPER CUTTING & LAMINATION BOUNDARY
  // ==========================================
  const cuttingBanner = '-- PAPER CUTTING & LAMINATION BOUNDARY -- CUT CAREFULLY ALONG DASHED LINES --'
  const cuttingBannerWidth = helveticaBold.widthOfTextAtSize(cuttingBanner, 7)
  page.drawText(cuttingBanner, {
    x: (pageWidth - cuttingBannerWidth) / 2,
    y: 712,
    font: helveticaBold,
    size: 7,
    color: slate500,
  })

  // ISO CR-80 Card dimensions: 85.6mm x 53.98mm = 242.64 pt x 153.02 pt
  const cardW = 242.64
  const cardH = 153.02
  const foldGap = 28 // 10mm fold space
  const totalCardsWidth = cardW * 2 + foldGap // 513.28 pt
  const boxPadding = 8
  const containerW = totalCardsWidth + boxPadding * 2 // 529.28 pt
  const containerH = cardH + boxPadding * 2 // 169.02 pt

  const containerX = (pageWidth - containerW) / 2 // 33 pt
  const containerY = 534 // bottom Y of cutting container

  // Outer dashed container
  page.drawRectangle({
    x: containerX,
    y: containerY,
    width: containerW,
    height: containerH,
    color: slate50,
    borderColor: slate400,
    borderWidth: 1,
    borderDashArray: [4, 3],
  })

  // Cut line indicator badge at top left of container
  page.drawRectangle({
    x: containerX + 10,
    y: containerY + containerH - 6,
    width: 215,
    height: 12,
    color: white,
    borderColor: slate400,
    borderWidth: 0.5,
    borderDashArray: [3, 2],
  })
  page.drawText('Cut Line (CR-80 Standard: 85.6mm x 53.98mm)', {
    x: containerX + 16,
    y: containerY + containerH - 3,
    font: helvetica,
    size: 6.5,
    color: slate600,
  })

  // Card Positions
  const frontCardX = containerX + boxPadding // 41 pt
  const cardY = containerY + boxPadding // 542 pt
  const backCardX = frontCardX + cardW + foldGap // 311.64 pt
  const centerFoldX = frontCardX + cardW + foldGap / 2 // 297.64 pt (Exact center of page)

  // Center vertical fold guide
  page.drawLine({
    start: { x: centerFoldX, y: cardY },
    end: { x: centerFoldX, y: cardY + 60 },
    thickness: 1,
    color: slate400,
    dashArray: [4, 3],
  })
  page.drawText('-- FOLD --', {
    x: centerFoldX - 16,
    y: cardY + 72,
    font: helveticaBold,
    size: 6,
    color: slate500,
  })
  page.drawLine({
    start: { x: centerFoldX, y: cardY + 84 },
    end: { x: centerFoldX, y: cardY + cardH },
    thickness: 1,
    color: slate400,
    dashArray: [4, 3],
  })

  // ------------------------------------------
  // FRONT CARD (ISO CR-80)
  // ------------------------------------------
  // White card base
  page.drawRectangle({
    x: frontCardX,
    y: cardY,
    width: cardW,
    height: cardH,
    color: white,
    borderColor: slate300,
    borderWidth: 0.75,
  })

  // Card Front Top Tag
  page.drawRectangle({
    x: frontCardX + 6,
    y: cardY + cardH - 4,
    width: 52,
    height: 9,
    color: primaryColor,
  })
  page.drawText('CARD FRONT', {
    x: frontCardX + 9,
    y: cardY + cardH - 2,
    font: helveticaBold,
    size: 5.5,
    color: white,
  })

  // Front Header Band (24 pt height)
  const headerBandH = 24
  page.drawRectangle({
    x: frontCardX,
    y: cardY + cardH - headerBandH,
    width: cardW,
    height: headerBandH,
    color: primaryColor,
  })
  page.drawText('EASTERN COALFIELDS LIMITED', {
    x: frontCardX + 8,
    y: cardY + cardH - 15,
    font: helveticaBold,
    size: 7,
    color: white,
  })
  page.drawText('PAF CARD', {
    x: frontCardX + cardW - 46,
    y: cardY + cardH - 15,
    font: helveticaBold,
    size: 6.5,
    color: white,
  })

  // Passport Photo Box (width: 44 pt, height: 52 pt)
  const photoW = 44
  const photoH = 52
  const photoX = frontCardX + 8
  const photoY = cardY + cardH - headerBandH - photoH - 6 // y = 542 + 153.02 - 24 - 52 - 6 = 613.02

  let photoEmbedded = false
  if (cardData.photoUrl && cardData.photoUrl.startsWith('data:image/')) {
    try {
      const isPng = cardData.photoUrl.includes('image/png')
      const base64Data = cardData.photoUrl.split(',')[1]
      if (base64Data) {
        const imageBytes = Uint8Array.from(Buffer.from(base64Data, 'base64'))
        const img = isPng ? await pdfDoc.embedPng(imageBytes) : await pdfDoc.embedJpg(imageBytes)
        page.drawImage(img, {
          x: photoX,
          y: photoY,
          width: photoW,
          height: photoH,
        })
        photoEmbedded = true
      }
    } catch {
      photoEmbedded = false
    }
  }

  if (!photoEmbedded) {
    page.drawRectangle({
      x: photoX,
      y: photoY,
      width: photoW,
      height: photoH,
      color: slate100,
      borderColor: slate300,
      borderWidth: 0.75,
    })
    page.drawText('PHOTO', {
      x: photoX + 11,
      y: photoY + 23,
      font: helveticaBold,
      size: 6.5,
      color: slate400,
    })
  }

  // QR Code Generation & Embedding (width: 46 pt, height: 46 pt)
  const qrW = 46
  const qrH = 46
  const qrX = frontCardX + cardW - qrW - 8
  const qrY = photoY + 3

  try {
    const qrPayload = cardData.qrCodeValue || cardData.pafId
    const qrDataUrl = await QRCode.toDataURL(qrPayload, {
      margin: 1,
      errorCorrectionLevel: 'M',
      width: 180,
    })
    const qrBase64 = qrDataUrl.replace(/^data:image\/png;base64,/, '')
    const qrBytes = Uint8Array.from(Buffer.from(qrBase64, 'base64'))
    const qrImage = await pdfDoc.embedPng(qrBytes)
    page.drawImage(qrImage, {
      x: qrX,
      y: qrY,
      width: qrW,
      height: qrH,
    })
  } catch (err) {
    // If QR code generation fails, draw fallback placeholder
    page.drawRectangle({
      x: qrX,
      y: qrY,
      width: qrW,
      height: qrH,
      color: slate100,
      borderColor: slate300,
      borderWidth: 0.75,
    })
    page.drawText('QR VERIFY', {
      x: qrX + 6,
      y: qrY + 20,
      font: helveticaBold,
      size: 6,
      color: slate500,
    })
  }

  // Front Details Area (middle column between photo and QR code)
  const detailsX = photoX + photoW + 6
  const maxDetailsW = qrX - detailsX - 4 // approx 126 pt

  const holderName = sanitizeForWinAnsi(cardData.holderName || 'UNKNOWN HOLDER').toUpperCase()
  page.drawText(holderName.length > 22 ? holderName.substring(0, 22) + '...' : holderName, {
    x: detailsX,
    y: photoY + photoH - 8,
    font: helveticaBold,
    size: 7,
    color: primaryColor,
  })

  const careOf = sanitizeForWinAnsi(cardData.careOf || 'C/o : -')
  page.drawText(careOf.length > 25 ? careOf.substring(0, 25) + '...' : careOf, {
    x: detailsX,
    y: photoY + photoH - 18,
    font: helvetica,
    size: 5.5,
    color: slate600,
  })

  // Category Badge
  const categoryStr = sanitizeForWinAnsi(cardData.category || 'HOMESTEAD_LOSER')
  const catWidth = helveticaBold.widthOfTextAtSize(categoryStr, 5)
  page.drawRectangle({
    x: detailsX,
    y: photoY + photoH - 30,
    width: Math.min(catWidth + 6, maxDetailsW),
    height: 8.5,
    color: slate100,
    borderColor: slate300,
    borderWidth: 0.5,
  })
  page.drawText(categoryStr, {
    x: detailsX + 3,
    y: photoY + photoH - 28,
    font: helveticaBold,
    size: 5,
    color: secondaryColor,
  })

  const dobGender = sanitizeForWinAnsi(`${cardData.dobFormatted} | ${cardData.gender}`)
  page.drawText(dobGender, {
    x: detailsX,
    y: photoY + photoH - 40,
    font: helvetica,
    size: 5.2,
    color: slate800,
  })

  const village = sanitizeForWinAnsi(`Village: ${cardData.villageName || 'Sitarampur'}`)
  page.drawText(village.length > 26 ? village.substring(0, 26) + '...' : village, {
    x: detailsX,
    y: photoY + photoH - 49,
    font: helvetica,
    size: 5.2,
    color: slate800,
  })

  const projIssue = sanitizeForWinAnsi(`Proj: ${cardData.projectCode || 'ECL-SP-01'} | Date: ${cardData.issueDate || '05 Nov, 2026'}`)
  page.drawText(projIssue, {
    x: photoX,
    y: photoY - 10,
    font: helvetica,
    size: 5,
    color: slate600,
  })

  // Front Footer Band: 16 pt height with centered 4-4-4-4 PAF ID
  const frontFooterH = 15
  page.drawRectangle({
    x: frontCardX,
    y: cardY,
    width: cardW,
    height: frontFooterH,
    color: slate100,
    borderColor: slate200,
    borderWidth: 0.5,
  })

  const secId = sanitizeForWinAnsi(cardData.securityIdentifier || cardData.pafId)
  const secIdWidth = helveticaBold.widthOfTextAtSize(secId, 7.5)
  page.drawText(secId, {
    x: frontCardX + (cardW - secIdWidth) / 2,
    y: cardY + 4.5,
    font: helveticaBold,
    size: 7.5,
    color: primaryColor,
  })

  // ------------------------------------------
  // BACK CARD (ISO CR-80)
  // ------------------------------------------
  page.drawRectangle({
    x: backCardX,
    y: cardY,
    width: cardW,
    height: cardH,
    color: white,
    borderColor: slate300,
    borderWidth: 0.75,
  })

  // Card Back Top Tag
  page.drawRectangle({
    x: backCardX + 6,
    y: cardY + cardH - 4,
    width: 48,
    height: 9,
    color: slate800,
  })
  page.drawText('CARD BACK', {
    x: backCardX + 9,
    y: cardY + cardH - 2,
    font: helveticaBold,
    size: 5.5,
    color: white,
  })

  // Back Header Band
  page.drawRectangle({
    x: backCardX,
    y: cardY + cardH - headerBandH,
    width: cardW,
    height: headerBandH,
    color: primaryColor,
  })
  page.drawText('EASTERN COALFIELDS LIMITED', {
    x: backCardX + 8,
    y: cardY + cardH - 15,
    font: helveticaBold,
    size: 7,
    color: white,
  })
  page.drawText('STATUTORY R&R RECORD', {
    x: backCardX + cardW - 74,
    y: cardY + cardH - 15,
    font: helveticaBold,
    size: 5.5,
    color: white,
  })

  // Back Card Content
  const backContentX = backCardX + 8
  const backMaxW = cardW - 16

  page.drawText('Issuing Authority: Eastern Coalfields Limited', {
    x: backContentX,
    y: cardY + cardH - headerBandH - 10,
    font: helveticaBold,
    size: 6,
    color: primaryColor,
  })

  const backLoc1 = sanitizeForWinAnsi(`Head: ${cardData.holderName} | Mouza: ${cardData.villageName || 'Sitarampur'}`)
  page.drawText(backLoc1.length > 52 ? backLoc1.substring(0, 52) + '...' : backLoc1, {
    x: backContentX,
    y: cardY + cardH - headerBandH - 19,
    font: helvetica,
    size: 5.2,
    color: slate800,
  })

  const backLoc2 = sanitizeForWinAnsi(`Colliery: ${cardData.collieryName || 'Central Colliery'} | Scheme: CIL R&R Policy 2012`)
  page.drawText(backLoc2, {
    x: backContentX,
    y: cardY + cardH - headerBandH - 28,
    font: helvetica,
    size: 5.2,
    color: slate600,
  })

  page.drawText('Statutory Scheme & DPDP Act 2023 Consent:', {
    x: backContentX,
    y: cardY + cardH - headerBandH - 38,
    font: helveticaBold,
    size: 5,
    color: slate800,
  })

  const consentRaw = sanitizeForWinAnsi(cardData.consentStatement || pafCardConfig.policy.consentNoticeTemplate)
  const consentLines = wrapText(consentRaw, 60)
  let consentY = cardY + cardH - headerBandH - 46
  for (const line of consentLines.slice(0, 2)) {
    page.drawText(line, {
      x: backContentX,
      y: consentY,
      font: helvetica,
      size: 4.8,
      color: slate600,
    })
    consentY -= 6.5
  }

  // Verification Officer Signature Box
  const sigBoxH = 26
  const sigBoxY = cardY + 22
  page.drawRectangle({
    x: backContentX,
    y: sigBoxY,
    width: backMaxW,
    height: sigBoxH,
    color: slate50,
    borderColor: slate300,
    borderWidth: 0.5,
  })
  page.drawText('Verification Officer / Competent Authority Signature & Stamp', {
    x: backContentX + 6,
    y: sigBoxY + 5,
    font: helvetica,
    size: 5,
    color: slate500,
  })

  // Back Footer Disclaimer
  page.drawText('Loss of card must be reported immediately to police & issuing ECL office.', {
    x: backContentX,
    y: cardY + 12,
    font: helvetica,
    size: 4.8,
    color: slate600,
  })
  page.drawText('Valid only for claiming statutory R&R entitlements under ECL / CIL Policy.', {
    x: backContentX,
    y: cardY + 5,
    font: helvetica,
    size: 4.5,
    color: slate500,
  })

  // Cutting Note below cards
  const cutNote = 'ISO CR-80 PVC standard identity specifications (85.6mm x 53.98mm). Fits standard card laminating sleeves.'
  const cutNoteW = helvetica.widthOfTextAtSize(cutNote, 7.5)
  page.drawText(cutNote, {
    x: (pageWidth - cutNoteW) / 2,
    y: 520,
    font: helvetica,
    size: 7.5,
    color: slate500,
  })

  // ==========================================
  // 3. VERIFICATION & METADATA SUMMARY BOX
  // ==========================================
  const summaryBoxY = 432
  const summaryBoxH = 76
  page.drawRectangle({
    x: leftMargin,
    y: summaryBoxY,
    width: printableWidth,
    height: summaryBoxH,
    color: slate50,
    borderColor: slate200,
    borderWidth: 1,
  })

  // Column 1
  const col1X = leftMargin + 14
  page.drawText('PAF FAMILY REFERENCE', {
    x: col1X,
    y: summaryBoxY + summaryBoxH - 14,
    font: helveticaBold,
    size: 6.5,
    color: slate500,
  })
  page.drawText(sanitizeForWinAnsi(cardData.pafId), {
    x: col1X,
    y: summaryBoxY + summaryBoxH - 26,
    font: helveticaBold,
    size: 9,
    color: slate900,
  })
  page.drawText(sanitizeForWinAnsi(`Primary Holder: ${cardData.holderName}`), {
    x: col1X,
    y: summaryBoxY + summaryBoxH - 38,
    font: helvetica,
    size: 7,
    color: slate600,
  })
  page.drawText(sanitizeForWinAnsi(`Category: ${cardData.category || 'HOMESTEAD_LOSER'}`), {
    x: col1X,
    y: summaryBoxY + summaryBoxH - 49,
    font: helvetica,
    size: 6.5,
    color: slate500,
  })

  // Column 2
  const col2X = leftMargin + 195
  page.drawText('SECURITY VALIDATION TOKEN', {
    x: col2X,
    y: summaryBoxY + summaryBoxH - 14,
    font: helveticaBold,
    size: 6.5,
    color: slate500,
  })
  page.drawText(sanitizeForWinAnsi(cardData.securityIdentifier), {
    x: col2X,
    y: summaryBoxY + summaryBoxH - 26,
    font: helveticaBold,
    size: 9,
    color: primaryColor,
  })
  page.drawText(sanitizeForWinAnsi(`Card Number: ${cardData.cardNo}`), {
    x: col2X,
    y: summaryBoxY + summaryBoxH - 38,
    font: helvetica,
    size: 7,
    color: slate600,
  })
  page.drawText(sanitizeForWinAnsi(`Status: ${cardData.cardStatus || 'ACTIVE'} (${cardData.cardType || 'ORIGINAL'})`), {
    x: col2X,
    y: summaryBoxY + summaryBoxH - 49,
    font: helvetica,
    size: 6.5,
    color: slate500,
  })

  // Column 3
  const col3X = leftMargin + 375
  page.drawText('STATUTORY JURISDICTION', {
    x: col3X,
    y: summaryBoxY + summaryBoxH - 14,
    font: helveticaBold,
    size: 6.5,
    color: slate500,
  })
  page.drawText(sanitizeForWinAnsi(cardData.collieryName || 'Central Colliery'), {
    x: col3X,
    y: summaryBoxY + summaryBoxH - 26,
    font: helveticaBold,
    size: 8.5,
    color: slate900,
  })
  page.drawText(sanitizeForWinAnsi(`Village/Mouza: ${cardData.villageName || 'Sitarampur'}`), {
    x: col3X,
    y: summaryBoxY + summaryBoxH - 38,
    font: helvetica,
    size: 7,
    color: slate600,
  })
  page.drawText(sanitizeForWinAnsi(`Issue Date: ${cardData.issueDate || '05 Nov, 2026'}`), {
    x: col3X,
    y: summaryBoxY + summaryBoxH - 49,
    font: helvetica,
    size: 6.5,
    color: slate500,
  })

  // ==========================================
  // 4. PRINTING, CUTTING & LAMINATION GUIDELINES
  // ==========================================
  const guideBoxY = 280
  const guideBoxH = 140
  page.drawRectangle({
    x: leftMargin,
    y: guideBoxY,
    width: printableWidth,
    height: guideBoxH,
    color: white,
    borderColor: slate300,
    borderWidth: 0.75,
  })

  // Guidelines Header
  page.drawRectangle({
    x: leftMargin,
    y: guideBoxY + guideBoxH - 22,
    width: printableWidth,
    height: 22,
    color: slate100,
    borderColor: slate200,
    borderWidth: 0.5,
  })
  page.drawText('[V] PRINTING, CUTTING & LAMINATION GUIDELINES', {
    x: leftMargin + 12,
    y: guideBoxY + guideBoxH - 15,
    font: helveticaBold,
    size: 8,
    color: primaryColor,
  })

  // Render 5 Guidelines
  let guideY = guideBoxY + guideBoxH - 36
  pafCardConfig.a4Sheet.guidelines.forEach((guideText, idx) => {
    const cleanGuide = sanitizeForWinAnsi(guideText)
    page.drawText(`${idx + 1}.`, {
      x: leftMargin + 14,
      y: guideY,
      font: helveticaBold,
      size: 7.2,
      color: secondaryColor,
    })
    page.drawText(cleanGuide, {
      x: leftMargin + 26,
      y: guideY,
      font: helvetica,
      size: 7.2,
      color: slate800,
    })
    guideY -= 19
  })

  // ==========================================
  // 5. OFFICIAL AUTHORITY ENDORSEMENT
  // ==========================================
  const authBoxY = 120
  const authBoxH = 148
  page.drawRectangle({
    x: leftMargin,
    y: authBoxY,
    width: printableWidth,
    height: authBoxH,
    color: slate50,
    borderColor: slate200,
    borderWidth: 0.75,
  })

  page.drawText('OFFICIAL STATUTORY AUTHENTICATION & ENDORSEMENTS', {
    x: leftMargin + 12,
    y: authBoxY + authBoxH - 16,
    font: helveticaBold,
    size: 7.5,
    color: primaryColor,
  })

  page.drawText('The particulars above are certified to correspond with the official Census Roster of Project Affected Families.', {
    x: leftMargin + 12,
    y: authBoxY + authBoxH - 28,
    font: helvetica,
    size: 6.5,
    color: slate600,
  })

  // 3 Signature Columns
  const sigColW = (printableWidth - 40) / 3 // approx 163 pt
  const sigStartY = authBoxY + 30

  // Col 1: Survey & Census Officer
  const sig1X = leftMargin + 10
  page.drawLine({
    start: { x: sig1X, y: sigStartY },
    end: { x: sig1X + sigColW - 10, y: sigStartY },
    thickness: 0.75,
    color: slate400,
    dashArray: [3, 2],
  })
  page.drawText('SURVEY / CENSUS OFFICER', {
    x: sig1X,
    y: sigStartY - 10,
    font: helveticaBold,
    size: 6.5,
    color: slate800,
  })
  page.drawText('Eastern Coalfields Limited', {
    x: sig1X,
    y: sigStartY - 19,
    font: helvetica,
    size: 5.5,
    color: slate500,
  })

  // Col 2: Nodal Officer (R&R / LA)
  const sig2X = sig1X + sigColW + 10
  page.drawLine({
    start: { x: sig2X, y: sigStartY },
    end: { x: sig2X + sigColW - 10, y: sigStartY },
    thickness: 0.75,
    color: slate400,
    dashArray: [3, 2],
  })
  page.drawText('NODAL OFFICER (R&R / LAND)', {
    x: sig2X,
    y: sigStartY - 10,
    font: helveticaBold,
    size: 6.5,
    color: slate800,
  })
  page.drawText('Eastern Coalfields Limited', {
    x: sig2X,
    y: sigStartY - 19,
    font: helvetica,
    size: 5.5,
    color: slate500,
  })

  // Col 3: Competent Authority / Area GM
  const sig3X = sig2X + sigColW + 10
  page.drawLine({
    start: { x: sig3X, y: sigStartY },
    end: { x: sig3X + sigColW - 10, y: sigStartY },
    thickness: 0.75,
    color: slate400,
    dashArray: [3, 2],
  })
  page.drawText('COMPETENT AUTHORITY / AREA GM', {
    x: sig3X,
    y: sigStartY - 10,
    font: helveticaBold,
    size: 6.5,
    color: slate800,
  })
  page.drawText('Eastern Coalfields Limited', {
    x: sig3X,
    y: sigStartY - 19,
    font: helvetica,
    size: 5.5,
    color: slate500,
  })

  // ==========================================
  // 6. DOCKET FOOTER
  // ==========================================
  page.drawLine({
    start: { x: leftMargin, y: 55 },
    end: { x: pageWidth - rightMargin, y: 55 },
    thickness: 0.75,
    color: slate300,
  })

  page.drawText('CONFIDENTIAL & PROPRIETARY -- EASTERN COALFIELDS LIMITED (GOVT. OF INDIA)', {
    x: leftMargin,
    y: 42,
    font: helveticaBold,
    size: 6.5,
    color: slate500,
  })

  page.drawText('COALRR NEXT-GEN R&R PORTAL * DOC REF: PAF-ID-DOCKET-A4', {
    x: pageWidth - rightMargin - 228,
    y: 42,
    font: helvetica,
    size: 6.5,
    color: slate500,
  })

  const legalFooter = 'Statutory Identity Document generated under Coal India R&R Policy 2012 and Digital Personal Data Protection Act 2023.'
  const legalFooterW = helvetica.widthOfTextAtSize(legalFooter, 5.5)
  page.drawText(legalFooter, {
    x: (pageWidth - legalFooterW) / 2,
    y: 30,
    font: helvetica,
    size: 5.5,
    color: slate400,
  })

  return await pdfDoc.save()
}

/**
 * Returns canonical statutory PDF filename for PAF card download.
 * Format: ECL_PAF_Card_<pafId>_<cardNo>.pdf
 */
export function getPafCardPdfFilename(cardData: FormattedPafCardData): string {
  const sanitizedPafId = (cardData.pafId || 'PAF').replace(/[^a-zA-Z0-9_-]/g, '_')
  const sanitizedCardNo = (cardData.cardNo || 'CARD').replace(/[^a-zA-Z0-9_-]/g, '_')
  return `ECL_PAF_Card_${sanitizedPafId}_${sanitizedCardNo}.pdf`
}

/**
 * Client-side 1-click PDF download handler.
 * Generates ISO CR-80 A4 docket PDF using pdf-lib and initiates browser download.
 */
export async function downloadPafCardPdf(
  cardData: FormattedPafCardData,
  customFilename?: string
): Promise<void> {
  const pdfBytes = await generatePafCardDocketPdf(cardData)
  const blob = new Blob([pdfBytes as any], { type: 'application/pdf' })
  const url = URL.createObjectURL(blob)
  const filename = customFilename || getPafCardPdfFilename(cardData)

  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}
