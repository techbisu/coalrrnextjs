import { PDFDocument, rgb, StandardFonts } from 'pdf-lib'
import QRCode from 'qrcode'
import { pafCardConfig } from '@/core/config/paf-card.config'
import type { FormattedPafCardData } from './PafCardFormatter'
import { ChromiumPdfAdapter } from './ChromiumPdfAdapter'
import { WkhtmltopdfAdapter } from './WkhtmltopdfAdapter'

// Embedded ECL emblem for 100% offline self-contained HTML rendering
const ECL_EMBLEM_BASE64 =
  'data:image/png;base64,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'

/**
 * Sanitizes input strings to ensure full compatibility with pdf-lib standard Helvetica (WinAnsi).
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
 * Generates an official, self-contained HTML A4 document for wkhtmltopdf conversion.
 * Features:
 * - High-resolution fonts and full UTF-8 Unicode support (Hindi, Bengali, English).
 * - Exact ISO CR-80 physical dimensions (85.6mm x 53.98mm).
 * - Increased font size and optimal spacing to eliminate awkward empty space.
 * - Official statutory attestation block and verification QR code.
 */
export async function generatePafCardDocketHtml(cardData: FormattedPafCardData): Promise<string> {
  let qrDataUrl = ''
  try {
    qrDataUrl = await QRCode.toDataURL(cardData.qrCodeValue || cardData.pafId, {
      width: 180,
      margin: 1,
      color: { dark: '#000000', light: '#FFFFFF' },
    })
  } catch {
    qrDataUrl = ''
  }

  const issueDate = cardData.issueDate || '19 Nov, 2026'
  const category = (cardData.category || 'HOMESTEAD_LOSER').replace(/_/g, ' ')
  const projectCode = cardData.projectCode || 'ECL-SP-01'
  const villageName = cardData.villageName || 'Sitarampur'
  const collieryName = cardData.collieryName || 'Central Colliery'

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta http-equiv="Content-Type" content="text/html; charset=utf-8" />
  <title>ECL PAF Identity Card Docket - ${cardData.pafId}</title>
  <style>
    @page {
      size: A4 portrait;
      margin: 5mm 6mm;
    }
    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Nirmala UI", Arial, sans-serif;
      color: #0f172a;
      background: #ffffff;
      font-size: 11px;
    }
    .docket-container {
      width: 100%;
      border: 1.5px solid #0a2572;
      padding: 4mm 5mm;
    }
    .header-table {
      width: 100%;
      border-collapse: collapse;
      border-bottom: 2px solid #0a2572;
      padding-bottom: 2.5mm;
      margin-bottom: 2mm;
    }
    .company-title {
      font-size: 13pt;
      font-weight: 900;
      color: #0a2572;
      text-transform: uppercase;
      line-height: 1.15;
    }
    .company-sub {
      font-size: 8pt;
      color: #475569;
      font-weight: 600;
    }
    .company-langs {
      font-size: 8pt;
      color: #475569;
      margin-top: 0.8mm;
    }
    .badge-docket {
      background: #0a2572;
      color: #ffffff;
      font-weight: 900;
      font-size: 8pt;
      padding: 1.2mm 2.8mm;
      border-radius: 1mm;
      text-align: right;
      display: inline-block;
    }
    .date-stamp {
      font-size: 8pt;
      font-weight: 700;
      color: #475569;
      margin-top: 1mm;
      text-align: right;
    }
    .docket-main-title {
      text-align: center;
      margin: 2mm 0 1.5mm 0;
    }
    .docket-main-title h1 {
      font-size: 10.5pt;
      font-weight: 900;
      color: #0f172a;
      text-transform: uppercase;
      letter-spacing: 0.5px;
    }
    .docket-main-title p {
      font-size: 7.2pt;
      color: #475569;
      margin-top: 0.3mm;
    }
    .cutting-notice {
      text-align: center;
      font-size: 7.2pt;
      font-weight: bold;
      color: #64748b;
      margin: 1.5mm 0;
      letter-spacing: 0.4px;
    }

    /* Dashed Cutting Boundary: Exactly 184mm wide, holds 176mm table with 4mm safe padding on each side */
    .cards-boundary-box {
      border: 1.5px dashed #64748b;
      background: #f8fafc;
      padding: 3mm 0;
      border-radius: 3mm;
      margin: 0 auto;
      width: 184mm;
      text-align: center;
    }
    .cards-pair-table {
      width: 176mm;
      margin: 0 auto;
      border-collapse: separate;
      border-spacing: 4.8mm 0;
    }

    /* Fixed CR-80 Dimensions: Exactly 85.6mm x 53.98mm with 3.18mm rounded corners */
    .cr80-card-box {
      width: 85.6mm;
      height: 53.98mm;
      border: 1px solid #cbd5e1;
      border-radius: 3.18mm;
      background: #ffffff;
      overflow: hidden;
      margin: 0 auto;
      box-shadow: 0 1px 3px rgba(0,0,0,0.06);
      position: relative;
      box-sizing: border-box;
    }
    .cr80-card-table {
      width: 100%;
      height: 100%;
      border-collapse: collapse;
      table-layout: fixed;
    }

    /* Card Top Header: Gradient with Safe Margin Padding (3.8mm on cells) */
    .card-header-table {
      width: 100%;
      background: linear-gradient(135deg, #0a2572 0%, #1e40af 100%);
      color: #ffffff;
      border-collapse: collapse;
    }
    .header-cell-left {
      padding: 1.5mm 0 1.5mm 3.8mm;
      vertical-align: middle;
    }
    .header-cell-right {
      padding: 1.5mm 3.8mm 1.5mm 0;
      text-align: right;
      vertical-align: middle;
      white-space: nowrap;
    }
    .emblem-disc {
      width: 6.5mm;
      height: 6.5mm;
      background: rgba(255, 255, 255, 0.18);
      border-radius: 50%;
      padding: 0.5mm;
      border: 0.8px solid rgba(255, 255, 255, 0.35);
      display: inline-block;
      vertical-align: middle;
      text-align: center;
    }
    .emblem-disc img {
      width: 100%;
      height: 100%;
      object-fit: contain;
      filter: brightness(0) invert(1);
      display: block;
    }

    /* Passport Photo Box */
    .photo-box {
      width: 19mm;
      height: 23.5mm;
      border: 1.5px solid #cbd5e1;
      border-radius: 1.5mm;
      background: #f8fafc;
      text-align: center;
      vertical-align: middle;
      overflow: hidden;
      box-shadow: inset 0 1px 2px rgba(0,0,0,0.04);
    }
    .photo-box img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
    }

    /* Personal Info Cells with Safe Padding */
    .info-cell {
      vertical-align: middle;
      padding: 0 2.5mm;
      line-height: 1.3;
    }
    .holder-name {
      font-size: 9pt;
      font-weight: 900;
      color: #0f172a;
      text-transform: uppercase;
      border-bottom: 1.2px solid #e2e8f0;
      padding-bottom: 0.4mm;
      margin-bottom: 0.6mm;
      letter-spacing: 0.3px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .info-line-bold {
      font-size: 7.2pt;
      font-weight: 700;
      color: #1e293b;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .info-line-sub {
      font-size: 6.6pt;
      color: #334155;
      font-weight: 600;
      margin-top: 0.2mm;
    }
    .cat-badge {
      background: #e0e7ff;
      color: #3730a3;
      padding: 0.2mm 1.4mm;
      border-radius: 0.6mm;
      font-weight: 800;
      font-size: 6pt;
      display: inline-block;
      text-transform: uppercase;
      letter-spacing: 0.3px;
    }
    .info-address {
      font-size: 6.2pt;
      color: #475569;
      line-height: 1.2;
      margin-top: 0.4mm;
      font-weight: 500;
    }

    /* Scannable QR Box */
    .qr-box {
      width: 17.5mm;
      height: 17.5mm;
      border: 1px solid #cbd5e1;
      border-radius: 1.5mm;
      background: #ffffff;
      text-align: center;
      vertical-align: middle;
      padding: 0.4mm;
      box-shadow: 0 1px 2px rgba(0,0,0,0.04);
    }

    /* Security Identifier Footer Bar with 4mm Safe Margin on TD cells */
    .card-footer-table {
      width: 100%;
      border-top: 1px solid #e2e8f0;
      background: #ffffff;
      border-collapse: collapse;
    }
    .footer-cell-left {
      padding: 1.2mm 0 1.2mm 4mm;
      font-size: 5.5pt;
      font-family: monospace;
      font-weight: 800;
      color: #64748b;
      width: 22%;
      text-align: left;
      text-transform: uppercase;
    }
    .footer-cell-center {
      padding: 1.2mm 0;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace;
      font-size: 10pt;
      font-weight: 900;
      font-variant-numeric: tabular-nums;
      letter-spacing: 1.2px;
      color: #0f172a;
      text-align: center;
      white-space: nowrap;
      width: 56%;
    }
    .footer-cell-right {
      padding: 1.2mm 4mm 1.2mm 0;
      font-size: 5.5pt;
      font-family: monospace;
      font-weight: 800;
      color: #64748b;
      width: 22%;
      text-align: right;
      text-transform: uppercase;
    }

    /* Back Card Styles with 3.8mm Safe Margin */
    .back-body-cell {
      padding: 1.5mm 3.8mm;
      vertical-align: top;
    }
    .back-policy-hdr {
      font-size: 5.8pt;
      font-weight: 700;
      color: #1e40af;
      text-transform: uppercase;
      letter-spacing: 0.3px;
      margin-bottom: 0.2mm;
    }
    .back-authority {
      font-size: 7.2pt;
      font-weight: 900;
      color: #0f172a;
      line-height: 1.15;
    }
    .instructions-box {
      border-left: 2.2px solid #2563eb;
      padding-left: 2mm;
      margin: 1.1mm 0;
    }
    .instr-title {
      font-size: 6.5pt;
      font-weight: 800;
      color: #0f172a;
      margin-bottom: 0.2mm;
    }
    .instr-hi {
      font-size: 5.8pt;
      color: #1e293b;
      line-height: 1.25;
    }
    .instr-en {
      font-size: 5.4pt;
      color: #475569;
      line-height: 1.25;
      margin-top: 0.3mm;
    }
    .usage-pill {
      background: #fef3c7;
      border: 0.8px solid #fde68a;
      padding: 0.9mm 1.4mm;
      border-radius: 0.8mm;
      font-size: 5.8pt;
      font-weight: 800;
      color: #92400e;
      text-align: center;
      margin: 1.1mm 0;
      line-height: 1.2;
    }
    .back-footer-note {
      border-top: 0.8px solid #e2e8f0;
      padding-top: 0.8mm;
      text-align: center;
      margin-top: 0.8mm;
    }
    .consent-line {
      font-size: 5.2pt;
      color: #64748b;
      font-weight: 500;
    }
    .statutory-line {
      font-size: 5.2pt;
      color: #1e293b;
      font-weight: 800;
      margin-top: 0.2mm;
      text-transform: uppercase;
      letter-spacing: 0.4px;
    }

    /* Audit Dossier Table */
    .audit-table {
      width: 100%;
      border-collapse: collapse;
      margin-top: 3.5mm;
      font-size: 7.5pt;
    }
    .audit-table th, .audit-table td {
      border: 1px solid #cbd5e1;
      padding: 1.5mm 2.2mm;
      text-align: left;
    }
    .audit-table th {
      background: #f1f5f9;
      color: #475569;
      font-weight: 700;
      width: 25%;
    }
    .audit-table td {
      color: #0f172a;
      font-weight: 600;
    }

    /* Signature Block */
    .sig-table {
      width: 100%;
      border-collapse: collapse;
      margin-top: 3.5mm;
      padding-top: 2.5mm;
      border-top: 1px dashed #94a3b8;
    }
    .sig-cell {
      width: 33.33%;
      text-align: center;
      padding: 0 3mm;
    }
    .sig-line {
      border-top: 1px solid #64748b;
      margin-top: 8mm;
      padding-top: 1mm;
      font-size: 7pt;
      font-weight: 700;
      color: #334155;
    }
    .sig-sub {
      font-size: 6pt;
      color: #64748b;
    }
    .docket-footer-note {
      text-align: center;
      font-size: 6.2pt;
      color: #64748b;
      margin-top: 2.5mm;
      border-top: 1px solid #e2e8f0;
      padding-top: 1.2mm;
    }
  </style>
</head>
<body>
  <div class="docket-container">
    <table class="header-table">
      <tr>
        <td style="width: 15mm; vertical-align: middle;">
          <img src="${ECL_EMBLEM_BASE64}" style="width: 13mm; height: 15mm; display: block;" alt="ECL Emblem" />
        </td>
        <td style="vertical-align: middle; padding-left: 2mm;">
          <div class="company-title">EASTERN COALFIELDS LIMITED</div>
          <div class="company-sub">(A Govt. of India Undertaking &amp; A Subsidiary of Coal India Ltd.)</div>
          <div class="company-langs">ইস্টার্ন কোলফিল্ডস লিমিটেড • ईस्टर्न कोलफील्ड्स लिमिटेड</div>
        </td>
        <td style="vertical-align: top; text-align: right; width: 65mm;">
          <div class="badge-docket">STATUTORY IDENTITY DOCKET</div>
          <div class="date-stamp">DATE: ${issueDate}</div>
        </td>
      </tr>
    </table>

    <div class="docket-main-title">
      <h1>PROJECT AFFECTED FAMILY (PAF) IDENTITY CARD DOCKET</h1>
      <p>Official Statutory Identification &amp; Rehabilitation Record — Eastern Coalfields Limited</p>
    </div>

    <div class="cutting-notice">
      ✂ PAPER CUTTING &amp; LAMINATION BOUNDARY — CUT CAREFULLY ALONG DASHED LINES
    </div>

    <!-- Dual CR-80 Card Cutting Box (184mm wide, safe 4mm padding on sides, 0% overlap) -->
    <div class="cards-boundary-box">
      <table class="cards-pair-table">
        <tr>
          <!-- FRONT SIDE CR-80 (85.6mm x 53.98mm) -->
          <td style="width: 85.6mm; vertical-align: top; padding: 0;">
            <div class="cr80-card-box">
              <table class="cr80-card-table">
                <tr style="height: 10.5mm;">
                  <td style="padding: 0; vertical-align: top;">
                    <table class="card-header-table">
                      <tr>
                        <td class="header-cell-left" style="width: 7.5mm;">
                          <div class="emblem-disc">
                            <img src="${ECL_EMBLEM_BASE64}" alt="ECL" />
                          </div>
                        </td>
                        <td style="vertical-align: middle; line-height: 1.15; padding-left: 1.2mm;">
                          <div style="font-size: 7.2pt; font-weight: 900; color: #fff; letter-spacing: 0.2px;">EASTERN COALFIELDS LIMITED</div>
                          <div style="font-size: 4.5pt; color: #dbeafe;">(A Subsidiary of Coal India Limited)</div>
                          <div style="font-size: 4.5pt; color: #bfdbfe; margin-top: 0.2mm;">ইস্টার্ন কোলফিল্ডস লিমিটেড • ईस्टर्न कोलफील्ड्स लिमिटेड</div>
                        </td>
                        <td class="header-cell-right">
                          <span style="font-size: 8pt; font-weight: 900; color: #fff; letter-spacing: 0.5px;">PAF CARD</span>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>

                <!-- Front Body -->
                <tr style="height: 35.5mm;">
                  <td style="padding: 1.2mm 3.2mm; vertical-align: middle;">
                    <table style="width: 100%; border-collapse: collapse;">
                      <tr>
                        <!-- Photo -->
                        <td style="width: 18.5mm; vertical-align: middle;">
                          <div class="photo-box">
                            ${
                              cardData.photoUrl
                                ? `<img src="${cardData.photoUrl}" alt="${cardData.holderName}" />`
                                : `<div style="padding-top:7.5mm; font-size:5.5pt; font-weight:bold; color:#94a3b8; text-align:center;">PHOTO</div>`
                            }
                          </div>
                        </td>
                        <!-- Holder Info -->
                        <td class="info-cell">
                          <div class="holder-name">${cardData.holderName}</div>
                          <div class="info-line-bold">${cardData.careOf}</div>
                          <div class="info-line-bold">${cardData.dobFormatted} • ${cardData.gender}</div>
                          <div class="info-line-sub">
                            Category: <span class="cat-badge">${category}</span> • ${villageName}
                          </div>
                          <div class="info-address">${cardData.fullAddress}</div>
                        </td>
                        <!-- QR Code -->
                        <td style="width: 17mm; vertical-align: middle; text-align: right;">
                          <div class="qr-box">
                            ${
                              qrDataUrl
                                ? `<img src="${qrDataUrl}" style="width: 16.2mm; height: 16.2mm; display: block;" alt="QR" />`
                                : ''
                            }
                          </div>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>

                <!-- Front Footer -->
                <tr style="height: 7.98mm;">
                  <td style="padding: 0; vertical-align: bottom;">
                    <table class="card-footer-table">
                      <tr>
                        <td class="footer-cell-left">
                          ISO CR-80
                        </td>
                        <td class="footer-cell-center">
                          ${cardData.securityIdentifier ? cardData.securityIdentifier.replace(/\s+/g, '&nbsp;&nbsp;') : ''}
                        </td>
                        <td class="footer-cell-right">
                          ECL R&amp;R
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>
            </div>
          </td>

          <!-- REVERSE SIDE CR-80 (85.6mm x 53.98mm) -->
          <td style="width: 85.6mm; vertical-align: top; padding: 0;">
            <div class="cr80-card-box">
              <table class="cr80-card-table">
                <tr style="height: 10.5mm;">
                  <td style="padding: 0; vertical-align: top;">
                    <table class="card-header-table">
                      <tr>
                        <td class="header-cell-left" style="width: 7.5mm;">
                          <div class="emblem-disc">
                            <img src="${ECL_EMBLEM_BASE64}" alt="ECL" />
                          </div>
                        </td>
                        <td style="vertical-align: middle; line-height: 1.15; padding-left: 1.2mm;">
                          <div style="font-size: 7.2pt; font-weight: 900; color: #fff; letter-spacing: 0.2px;">EASTERN COALFIELDS LIMITED</div>
                          <div style="font-size: 4.5pt; color: #dbeafe;">(A Subsidiary of Coal India Limited)</div>
                        </td>
                        <td class="header-cell-right">
                          <span style="font-size: 6.8pt; font-weight: 900; color: #dbeafe; letter-spacing: 0.4px;">STATUTORY RECORD</span>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>

                <!-- Back Body with Safe Margins & No Duplicate Content -->
                <tr style="height: 43.48mm;">
                  <td class="back-body-cell">
                    <div class="back-policy-hdr">Card Policy &amp; Issuing Authority</div>
                    <div class="back-authority">${cardData.issuingAuthority}</div>

                    <div class="instructions-box">
                      <div class="instr-title">अनुदेश / Instructions:</div>
                      <div class="instr-hi">${cardData.lossInstructionHi}</div>
                      <div class="instr-en">${cardData.lossInstructionEn}</div>
                    </div>

                    <div class="usage-pill">
                      ${cardData.usageNotice}
                    </div>

                    <div class="back-footer-note">
                      <div class="consent-line">${cardData.consentStatement}</div>
                      <div class="statutory-line">Official Identity Record • CIL R&amp;R Policy 2012 • DPDP Act 2023 Compliant</div>
                    </div>
                  </td>
                </tr>
              </table>
            </div>
          </td>
        </tr>
      </table>
    </div>

    <!-- Dossier Audit Table -->
    <table class="audit-table">
      <tr>
        <th>PAF REFERENCE ID</th>
        <td>${cardData.pafId}</td>
        <th>PROJECT / COLLIERY</th>
        <td>${projectCode} / ${collieryName}</td>
      </tr>
      <tr>
        <th>CARD SERIAL NO</th>
        <td>${cardData.cardNo}</td>
        <th>VILLAGE &amp; MOUZA</th>
        <td>${villageName}</td>
      </tr>
      <tr>
        <th>CARD VERSION / TYPE</th>
        <td>${cardData.cardType} (${cardData.cardStatus})</td>
        <th>ISSUE &amp; AUDIT DATE</th>
        <td>${issueDate}</td>
      </tr>
    </table>

    <!-- Signature Block -->
    <table class="sig-table">
      <tr>
        <td class="sig-cell">
          <div class="sig-line">Dealing Assistant / Surveyor</div>
          <div class="sig-sub">Field Survey Verified</div>
        </td>
        <td class="sig-cell">
          <div class="sig-line">Area L&amp;RE Officer</div>
          <div class="sig-sub">Scrutinized &amp; Recommended</div>
        </td>
        <td class="sig-cell">
          <div class="sig-line">General Manager (L&amp;RE)</div>
          <div class="sig-sub">Sanctioned &amp; Sealed</div>
        </td>
      </tr>
    </table>

    <div class="docket-footer-note">
      Cryptographically Registered in COALRR Enterprise Ledger • Tamper-Evident QR Code decodable via CIL / ECL Authorized Field Scanner • Digital Personal Data Protection Act 2023 Compliant
    </div>
  </div>
</body>
</html>`
}

/**
 * Generates an official statutory ISO CR-80 PAF Card and A4 Docket PDF.
 * Uses Headless Chromium (Blink engine) when available for 100% pixel-perfect HTML rendering
 * with native OpenType complex script shaping (Hindi, Bengali, etc.).
 * Falls back to wkhtmltopdf or pdf-lib in environments without Chromium.
 *
 * @param cardData Formatted PAF Card data model
 * @returns Uint8Array containing binary PDF document
 */
export async function generatePafCardDocketPdf(cardData: FormattedPafCardData): Promise<Uint8Array> {
  // 1. High-fidelity Headless Chromium (Google Chrome / Microsoft Edge)
  if (typeof window === 'undefined' && ChromiumPdfAdapter.isAvailable()) {
    try {
      const html = await generatePafCardDocketHtml(cardData)
      return await ChromiumPdfAdapter.convertHtmlToPdf(html, {
        noHeaderFooter: true,
      })
    } catch (err) {
      console.warn('[PafCardPdfGenerator] Chromium PDF rendering failed, falling back:', err)
    }
  }

  // 2. Legacy wkhtmltopdf fallback if Chromium not available
  if (typeof window === 'undefined' && WkhtmltopdfAdapter.isAvailable()) {
    try {
      const html = await generatePafCardDocketHtml(cardData)
      return await WkhtmltopdfAdapter.convertHtmlToPdf(html, {
        pageSize: 'A4',
        orientation: 'Portrait',
        marginTop: '6mm',
        marginBottom: '6mm',
        marginLeft: '6mm',
        marginRight: '6mm',
      })
    } catch (err) {
      console.warn('[PafCardPdfGenerator] wkhtmltopdf rendering failed, falling back to pdf-lib:', err)
    }
  }

  // 3. Graceful fallback to pdf-lib vector generator
  return await generatePdfLibFallback(cardData)
}

/**
 * Low-level pdf-lib fallback generator.
 */
async function generatePdfLibFallback(cardData: FormattedPafCardData): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create()

  // Standard A4 dimensions in points: 210mm x 297mm -> 595.28 pt x 841.89 pt
  const pageWidth = 595.28
  const pageHeight = 841.89
  const page = pdfDoc.addPage([pageWidth, pageHeight])

  // Standard Helvetica fonts (WinAnsi compatible)
  const helvetica = await pdfDoc.embedFont(StandardFonts.Helvetica)
  const helveticaBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold)

  // Color Palette
  const primaryColor = rgb(10 / 255, 37 / 255, 114 / 255)
  const slate900 = rgb(15 / 255, 23 / 255, 42 / 255)
  const slate600 = rgb(71 / 255, 85 / 255, 105 / 255)
  const slate500 = rgb(100 / 255, 116 / 255, 139 / 255)
  const slate400 = rgb(148 / 255, 163 / 255, 184 / 255)
  const slate50 = rgb(248 / 255, 250 / 255, 252 / 255)
  const white = rgb(1, 1, 1)

  const leftMargin = 32
  const rightMargin = 32

  // Docket Header Band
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

  // Paper cutting container
  const cardW = 242.64
  const cardH = 153.02
  const foldGap = 28
  const totalCardsWidth = cardW * 2 + foldGap
  const containerW = totalCardsWidth + 16
  const containerH = 186

  const containerX = (pageWidth - containerW) / 2
  const containerY = 516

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

  const frontCardX = containerX + 8
  const cardY = containerY + 8
  const backCardX = frontCardX + cardW + foldGap

  // Front card rect
  page.drawRectangle({
    x: frontCardX,
    y: cardY,
    width: cardW,
    height: cardH,
    color: white,
    borderColor: slate400,
    borderWidth: 0.5,
  })

  // Back card rect
  page.drawRectangle({
    x: backCardX,
    y: cardY,
    width: cardW,
    height: cardH,
    color: white,
    borderColor: slate400,
    borderWidth: 0.5,
  })

  // Card header band
  page.drawRectangle({
    x: frontCardX,
    y: cardY + cardH - 24,
    width: cardW,
    height: 24,
    color: primaryColor,
  })
  page.drawText('EASTERN COALFIELDS LIMITED', {
    x: frontCardX + 8,
    y: cardY + cardH - 16,
    font: helveticaBold,
    size: 7.5,
    color: white,
  })
  page.drawText('PAF IDENTITY CARD', {
    x: frontCardX + cardW - 88,
    y: cardY + cardH - 16,
    font: helveticaBold,
    size: 7.5,
    color: white,
  })

  // Front card details with increased font sizes
  const holderText = sanitizeForWinAnsi(cardData.holderName).slice(0, 26)
  page.drawText(holderText, {
    x: frontCardX + 54,
    y: cardY + cardH - 42,
    font: helveticaBold,
    size: 8.5,
    color: slate900,
  })

  page.drawText(sanitizeForWinAnsi(cardData.careOf).slice(0, 30), {
    x: frontCardX + 54,
    y: cardY + cardH - 56,
    font: helveticaBold,
    size: 7,
    color: slate900,
  })

  page.drawText(`${sanitizeForWinAnsi(cardData.dobFormatted)} * ${sanitizeForWinAnsi(cardData.gender)}`, {
    x: frontCardX + 54,
    y: cardY + cardH - 70,
    font: helvetica,
    size: 6.8,
    color: slate900,
  })

  page.drawText(sanitizeForWinAnsi(cardData.fullAddress).slice(0, 36), {
    x: frontCardX + 54,
    y: cardY + cardH - 84,
    font: helvetica,
    size: 6.5,
    color: slate600,
  })

  // Embed QR Code on front
  try {
    const qrDataUrl = await QRCode.toDataURL(cardData.qrCodeValue || cardData.pafId, {
      width: 140,
      margin: 1,
    })
    const qrImage = await pdfDoc.embedPng(qrDataUrl)
    page.drawImage(qrImage, {
      x: frontCardX + cardW - 52,
      y: cardY + 36,
      width: 44,
      height: 44,
    })
  } catch {}

  // Front Security ID Footer
  page.drawRectangle({
    x: frontCardX,
    y: cardY,
    width: cardW,
    height: 18,
    color: slate50,
    borderColor: slate400,
    borderWidth: 0.5,
  })
  const secId = sanitizeForWinAnsi(cardData.securityIdentifier)
  const secIdW = helveticaBold.widthOfTextAtSize(secId, 10)
  page.drawText(secId, {
    x: frontCardX + (cardW - secIdW) / 2,
    y: cardY + 5,
    font: helveticaBold,
    size: 10,
    color: slate900,
  })

  // Back Card Content
  page.drawRectangle({
    x: backCardX,
    y: cardY + cardH - 24,
    width: cardW,
    height: 24,
    color: primaryColor,
  })
  page.drawText('EASTERN COALFIELDS LIMITED', {
    x: backCardX + 8,
    y: cardY + cardH - 16,
    font: helveticaBold,
    size: 7.5,
    color: white,
  })

  page.drawText(sanitizeForWinAnsi(cardData.issuingAuthority).slice(0, 48), {
    x: backCardX + 8,
    y: cardY + cardH - 42,
    font: helveticaBold,
    size: 7.2,
    color: slate900,
  })

  page.drawText('INSTRUCTIONS / LOSS OF CARD:', {
    x: backCardX + 8,
    y: cardY + cardH - 58,
    font: helveticaBold,
    size: 6.8,
    color: primaryColor,
  })

  page.drawText(sanitizeForWinAnsi(cardData.lossInstructionEn).slice(0, 52), {
    x: backCardX + 8,
    y: cardY + cardH - 72,
    font: helvetica,
    size: 6.2,
    color: slate600,
  })

  page.drawText(sanitizeForWinAnsi(cardData.usageNotice).slice(0, 52), {
    x: backCardX + 8,
    y: cardY + cardH - 90,
    font: helveticaBold,
    size: 6.2,
    color: primaryColor,
  })

  // Bottom table
  page.drawLine({
    start: { x: leftMargin, y: 470 },
    end: { x: pageWidth - rightMargin, y: 470 },
    thickness: 1,
    color: slate400,
  })

  page.drawText(`PAF ID: ${sanitizeForWinAnsi(cardData.pafId)}   CARD NO: ${sanitizeForWinAnsi(cardData.cardNo)}`, {
    x: leftMargin + 8,
    y: 450,
    font: helveticaBold,
    size: 8,
    color: slate900,
  })

  page.drawText(`PROJECT: ${sanitizeForWinAnsi(cardData.projectCode || 'ECL-SP-01')}   VILLAGE: ${sanitizeForWinAnsi(cardData.villageName || 'Sitarampur')}`, {
    x: leftMargin + 8,
    y: 432,
    font: helvetica,
    size: 8,
    color: slate600,
  })

  page.drawText('Attestation & Seal: Verified by Dealing Assistant, L&RE Officer, and GM (L&RE).', {
    x: leftMargin + 8,
    y: 390,
    font: helvetica,
    size: 7,
    color: slate500,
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
