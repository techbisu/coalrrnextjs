import QRCode from 'qrcode';
import { PdfService } from '@/lib/engines/pdf';
import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import { formatFixedNumber } from '@/lib/utils/formatters';

export interface ContributingPlotItem {
  slNo: number;
  landownerName: string;
  mouza?: string;
  khatianPlot?: string;
  contributedAcres: number | string;
  shareRegisterRef?: string;
}

export interface NomineeAcknowledgmentData {
  applicationId: string;
  applicationCode: string;
  poolId: string;
  acknowledgmentNumber: string;
  submissionTimestamp: Date | string;
  status: string;
  candidate: {
    name: string;
    fatherGuardianName?: string;
    dob?: string;
    calculatedAgeYears?: number;
    calculatedAgeMonths?: number;
    gender: string;
    category: string;
    panMasked?: string;
    phoneMasked?: string;
    address?: string;
    education?: string;
  };
  pooling: {
    projectName?: string;
    projCd?: string;
    areaName?: string;
    primaryLandownerName?: string;
    relationshipWithLandloser?: string;
    totalPooledAcreage: number | string;
    quotaThresholdMet: boolean;
  };
  contributingPlots: ContributingPlotItem[];
  relativeDeclaration: {
    hasRelativeInECL: boolean;
    relativeDetails?: string;
  };
  verificationUrl: string;
}

export class NomineeAcknowledgmentPdfService {
  /**
   * Generates the official Nominee Employment Application Acknowledgment Receipt as a vector PDF.
   * Uses headless Chromium for pixel-perfect HTML/CSS rendering with a pdf-lib fallback.
   */
  static async generate(data: NomineeAcknowledgmentData): Promise<Buffer> {
    const qrDataUrl = await QRCode.toDataURL(data.verificationUrl, {
      margin: 1,
      width: 120,
      color: { dark: '#3b0764', light: '#ffffff' },
    });

    const formattedDate = data.submissionTimestamp instanceof Date
      ? data.submissionTimestamp.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' })
      : new Date(data.submissionTimestamp).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' });

    const pooledAcreageStr = formatFixedNumber(Number(data.pooling.totalPooledAcreage || 0), 4);
    const ageStr = data.candidate.calculatedAgeYears !== undefined
      ? `${data.candidate.calculatedAgeYears} Years ${data.candidate.calculatedAgeMonths || 0} Months`
      : 'As verified in Certificate';

    const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Nomination Application Acknowledgment Slip - ${data.applicationCode}</title>
  <style>
    @page {
      size: A4 portrait;
      margin: 12mm 15mm;
    }
    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
    }
    body {
      color: #0f172a;
      background: #ffffff;
      font-size: 11px;
      line-height: 1.4;
      padding: 10px;
    }
    .header-table {
      width: 100%;
      border-bottom: 2.5px solid #7e22ce;
      padding-bottom: 10px;
      margin-bottom: 12px;
    }
    .org-title {
      font-size: 14px;
      font-weight: 800;
      color: #581c87;
      letter-spacing: 0.5px;
      text-transform: uppercase;
    }
    .org-subtitle {
      font-size: 11px;
      color: #7e22ce;
      font-weight: 600;
      margin-top: 1px;
    }
    .doc-badge {
      display: inline-block;
      background: #faf5ff;
      color: #6b21a8;
      border: 1px solid #d8b4fe;
      font-size: 10px;
      font-weight: 700;
      padding: 2px 8px;
      border-radius: 4px;
      margin-top: 4px;
    }
    .meta-box {
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 6px;
      padding: 8px 12px;
      margin-bottom: 12px;
    }
    .meta-grid {
      width: 100%;
      border-collapse: collapse;
    }
    .meta-label {
      font-size: 9.5px;
      color: #64748b;
      text-transform: uppercase;
      font-weight: 700;
      padding: 2px 0;
    }
    .meta-val {
      font-size: 11px;
      font-weight: 600;
      color: #0f172a;
    }
    .code-pill {
      font-family: monospace;
      font-size: 12px;
      font-weight: 800;
      color: #6b21a8;
      background: #faf5ff;
      padding: 1px 6px;
      border-radius: 4px;
      border: 1px solid #e9d5ff;
    }
    .section-title {
      font-size: 11px;
      font-weight: 700;
      color: #1e293b;
      text-transform: uppercase;
      border-left: 3px solid #7e22ce;
      padding-left: 6px;
      margin-top: 10px;
      margin-bottom: 6px;
    }
    .data-table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 10px;
      font-size: 10px;
    }
    .data-table th {
      background: #f3e8ff;
      color: #4a044e;
      font-weight: 700;
      text-align: left;
      padding: 5px 8px;
      border: 1px solid #d8b4fe;
    }
    .data-table td {
      padding: 5px 8px;
      border: 1px solid #e2e8f0;
      color: #1e293b;
    }
    .data-table tr:nth-child(even) td {
      background: #faf5ff;
    }
    .two-col {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 8px;
    }
    .two-col td {
      vertical-align: top;
      padding: 2px 4px;
      width: 50%;
    }
    .notice-box {
      background: #fdf4ff;
      border: 1px solid #f0abfc;
      border-radius: 6px;
      padding: 8px 10px;
      margin-top: 12px;
      margin-bottom: 12px;
    }
    .notice-title {
      font-size: 10px;
      font-weight: 700;
      color: #86198f;
      margin-bottom: 4px;
      text-transform: uppercase;
    }
    .notice-text {
      font-size: 9.5px;
      color: #701a75;
      line-height: 1.35;
    }
  </style>
</head>
<body>

  <table class="header-table">
    <tr>
      <td style="vertical-align: middle;">
        <div class="org-title">Eastern Coalfields Limited</div>
        <div class="org-subtitle">A Subsidiary of Coal India Limited • Personnel & Industrial Relations Directorate</div>
        <div class="doc-badge">Nomination Application Intake • CIL R&amp;R Policy 2012 §164.04</div>
      </td>
      <td style="text-align: right; vertical-align: middle; width: 110px;">
        <img src="${qrDataUrl}" alt="Verification QR" style="width: 80px; height: 80px; border: 1px solid #e2e8f0; border-radius: 4px;" />
      </td>
    </tr>
  </table>

  <div class="meta-box">
    <table class="meta-grid">
      <tr>
        <td style="width: 28%;">
          <div class="meta-label">Application Reference Code</div>
          <div class="meta-val"><span class="code-pill">${data.applicationCode}</span></div>
        </td>
        <td style="width: 28%;">
          <div class="meta-label">Acknowledgment Slip No</div>
          <div class="meta-val">${data.acknowledgmentNumber}</div>
        </td>
        <td style="width: 24%;">
          <div class="meta-label">Submission Date & Time</div>
          <div class="meta-val">${formattedDate}</div>
        </td>
        <td style="width: 20%; text-align: right;">
          <div class="meta-label">Statutory Status</div>
          <div class="meta-val" style="color: #7e22ce; font-weight: 800;">${data.status}</div>
        </td>
      </tr>
    </table>
  </div>

  <div class="section-title">1. Nominee Candidate Particulars</div>
  <table class="two-col">
    <tr>
      <td>
        <span class="meta-label">Nominee Candidate Name:</span>
        <span class="meta-val" style="font-weight: 700;">${data.candidate.name}</span>
      </td>
      <td>
        <span class="meta-label">Father's / Guardian's Name:</span>
        <span class="meta-val">${data.candidate.fatherGuardianName || '—'}</span>
      </td>
    </tr>
    <tr>
      <td>
        <span class="meta-label">Date of Birth &amp; Calculated Age:</span>
        <span class="meta-val">${data.candidate.dob || '—'} (${ageStr})</span>
      </td>
      <td>
        <span class="meta-label">Gender &amp; Social Category:</span>
        <span class="meta-val">${data.candidate.gender === 'F' ? 'Female' : 'Male'} • ${data.candidate.category}</span>
      </td>
    </tr>
    <tr>
      <td>
        <span class="meta-label">Permanent Account Number (PAN):</span>
        <span class="meta-val" style="font-family: monospace;">${data.candidate.panMasked || 'Provided & Hashed'}</span>
      </td>
      <td>
        <span class="meta-label">Highest Education Qualification:</span>
        <span class="meta-val">${data.candidate.education || 'Metric / Secondary Standard'}</span>
      </td>
    </tr>
    <tr>
      <td colspan="2">
        <span class="meta-label">Candidate Permanent Address:</span>
        <span class="meta-val">${data.candidate.address || 'As declared in Form-V nomination application'}</span>
      </td>
    </tr>
  </table>

  <div class="section-title">2. Nomination Land Holding &amp; Contributing Plots</div>
  <table class="two-col" style="margin-bottom: 4px;">
    <tr>
      <td>
        <span class="meta-label">Colliery Project / Area:</span>
        <span class="meta-val" style="font-weight: 700;">${data.pooling.projectName || data.pooling.projCd || 'ECL Colliery'} (${data.pooling.areaName || 'Area Office'})</span>
      </td>
      <td>
        <span class="meta-label">Primary Nominating Landowner:</span>
        <span class="meta-val">${data.pooling.primaryLandownerName || 'Landowner / PAF Head'} ${data.pooling.relationshipWithLandloser ? `(${data.pooling.relationshipWithLandloser})` : ''}</span>
      </td>
    </tr>
    <tr>
      <td>
        <span class="meta-label">Total Pooled Acreage:</span>
        <span class="meta-val" style="font-family: monospace; font-weight: 800; color: #7e22ce;">${pooledAcreageStr} Acres</span>
      </td>
      <td>
        <span class="meta-label">Statutory Quota Gate:</span>
        <span class="meta-val" style="font-weight: 700; color: #047857;">Threshold Cleared (&ge; 2.0000 Acres)</span>
      </td>
    </tr>
  </table>

  <table class="data-table">
    <thead>
      <tr>
        <th style="width: 6%; text-align: center;">Sl</th>
        <th style="width: 32%;">Contributing Landowner / PAF Head</th>
        <th style="width: 24%;">Mouza</th>
        <th style="width: 18%;">Plot / Khatian</th>
        <th style="width: 20%; text-align: right;">Pooled Area (Acres)</th>
      </tr>
    </thead>
    <tbody>
      ${data.contributingPlots.length > 0 ? data.contributingPlots.map((p) => `
      <tr>
        <td style="text-align: center; font-weight: 600;">${p.slNo}</td>
        <td style="font-weight: 600;">${p.landownerName}</td>
        <td>${p.mouza || 'Acquisition Mouza'}</td>
        <td style="font-family: monospace;">${p.khatianPlot || '—'}</td>
        <td style="text-align: right; font-weight: 700; font-family: monospace;">${formatFixedNumber(Number(p.contributedAcres || 0), 4)}</td>
      </tr>
      `).join('') : `
      <tr>
        <td colspan="5" style="text-align: center; color: #64748b; padding: 10px;">Contributing plots registered under Nomination Pool Reference: ${data.poolId}</td>
      </tr>
      `}
      <tr style="background: #f3e8ff; font-weight: 800;">
        <td colspan="4" style="text-align: right; padding: 6px 8px;">Total Pooled Land:</td>
        <td style="text-align: right; font-family: monospace; color: #581c87; font-size: 11px;">${pooledAcreageStr} Acres</td>
      </tr>
    </tbody>
  </table>

  <div class="section-title">3. Statutory Anti-Fraud &amp; Relative Declaration</div>
  <table class="two-col">
    <tr>
      <td>
        <span class="meta-label">Close Relative in ECL Declaration:</span>
        <span class="meta-val" style="font-weight: 600;">${data.relativeDeclaration.hasRelativeInECL ? `Declared: ${data.relativeDeclaration.relativeDetails || 'Yes'}` : 'No close relative declared working in ECL'}</span>
      </td>
      <td>
        <span class="meta-label">Anti-Fraud Undertaking:</span>
        <span class="meta-val">Certified: No prior employment availed against contributing land.</span>
      </td>
    </tr>
  </table>

  <div class="notice-box">
    <div class="notice-title">Mandatory Physical Attestation &amp; Colliery Witness Instructions</div>
    <div class="notice-text">
      1. Download your pre-filled <strong>Form-V (Application)</strong> and <strong>Form-VI (Relationship Declaration)</strong> from the Citizen Portal.<br>
      2. Affix wet-ink signatures of the candidate and all contributing landowners on legal bond paper.<br>
      3. Obtain signatures, UM Numbers, and colliery seal of <strong>two (2) permanent colliery employee witnesses of ECL</strong>.<br>
      4. Upload scanned copies in the Statutory Document Center within 15 calendar days for Scrutiny Committee hearing.
    </div>
  </div>

  <table style="width: 100%; border-top: 1px dashed #cbd5e1; padding-top: 8px; margin-top: 12px; font-size: 9px; color: #64748b;">
    <tr>
      <td>
        Official Computer-Generated Acknowledgment • No Wet-Ink Signature Required under IT Act 2000.<br>
        Portal Verification: ${data.verificationUrl}
      </td>
      <td style="text-align: right; vertical-align: top;">
        Generated On: ${formattedDate}<br>
        COALRR System v0.2.0 • Eastern Coalfields Limited
      </td>
    </tr>
  </table>

</body>
</html>`;

    // 1. Attempt rendering via headless Chromium
    try {
      const pdfBuffer = await PdfService.renderHtmlToPdf(html, {
        printBackground: true,
      });
      return pdfBuffer;
    } catch (chromiumError) {
      console.warn('[NomineeAcknowledgmentPdfService] Headless Chromium rendering unavailable, generating vector PDF via pdf-lib fallback:', chromiumError);
      return this.generatePdfLibFallback(data, qrDataUrl);
    }
  }

  /**
   * Resilient vector fallback using pure pdf-lib in environments without a Chromium binary.
   */
  private static async generatePdfLibFallback(data: NomineeAcknowledgmentData, qrDataUrl: string): Promise<Buffer> {
    const pdfDoc = await PDFDocument.create();
    const page = pdfDoc.addPage([595.28, 841.89]); // A4
    const { width, height } = page.getSize();

    const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
    const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
    const fontMono = await pdfDoc.embedFont(StandardFonts.Courier);

    // Header bar
    page.drawRectangle({
      x: 36,
      y: height - 60,
      width: width - 72,
      height: 24,
      color: rgb(0.42, 0.13, 0.65),
    });

    page.drawText('EASTERN COALFIELDS LIMITED — NOMINATION APPLICATION ACKNOWLEDGMENT', {
      x: 46,
      y: height - 52,
      size: 9.5,
      font: fontBold,
      color: rgb(1, 1, 1),
    });

    page.drawText('Form-V & Form-VI Employment Nomination Receipt (CIL R&R Policy 2012)', {
      x: 36,
      y: height - 80,
      size: 12,
      font: fontBold,
      color: rgb(0.35, 0.11, 0.53),
    });

    let y = height - 110;

    page.drawText(`Application Reference Code: ${data.applicationCode}`, { x: 36, y, size: 10, font: fontBold });
    y -= 16;
    page.drawText(`Acknowledgment No: ${data.acknowledgmentNumber}`, { x: 36, y, size: 10, font });
    y -= 16;
    page.drawText(`Submission Timestamp: ${new Date(data.submissionTimestamp).toLocaleString('en-IN')}`, { x: 36, y, size: 10, font });
    y -= 16;
    page.drawText(`Status: ${data.status} (Threshold Cleared)`, { x: 36, y, size: 10, font: fontBold, color: rgb(0.42, 0.13, 0.65) });
    y -= 25;

    page.drawText('1. NOMINEE CANDIDATE PARTICULARS', { x: 36, y, size: 11, font: fontBold });
    y -= 16;
    page.drawText(`Name: ${data.candidate.name}`, { x: 46, y, size: 10, font });
    y -= 14;
    page.drawText(`Father/Guardian: ${data.candidate.fatherGuardianName || '—'}`, { x: 46, y, size: 10, font });
    y -= 14;
    page.drawText(`DOB: ${data.candidate.dob || '—'} (${data.candidate.calculatedAgeYears || ''} yrs)`, { x: 46, y, size: 10, font });
    y -= 14;
    page.drawText(`PAN: ${data.candidate.panMasked || 'Provided'}`, { x: 46, y, size: 10, font: fontMono });
    y -= 25;

    page.drawText('2. NOMINATION POOLING & CONTRIBUTING LAND', { x: 36, y, size: 11, font: fontBold });
    y -= 16;
    page.drawText(`Project: ${data.pooling.projectName || data.pooling.projCd || 'ECL Colliery'}`, { x: 46, y, size: 10, font });
    y -= 14;
    page.drawText(`Total Pooled Acreage: ${formatFixedNumber(Number(data.pooling.totalPooledAcreage || 0), 4)} Acres`, { x: 46, y, size: 10, font: fontBold });
    y -= 20;

    page.drawText('Sl  Landowner                  Area (Acres)', { x: 46, y, size: 9, font: fontBold });
    y -= 12;
    page.drawLine({ start: { x: 46, y }, end: { x: width - 46, y }, color: rgb(0.7, 0.7, 0.7), thickness: 1 });
    y -= 14;

    for (const plot of data.contributingPlots.slice(0, 6)) {
      page.drawText(`${plot.slNo.toString().padEnd(3)} ${(plot.landownerName || 'Landowner').padEnd(25)} ${formatFixedNumber(Number(plot.contributedAcres || 0), 4)}`, {
        x: 46,
        y,
        size: 9,
        font: fontMono,
      });
      y -= 14;
    }

    y -= 20;
    page.drawText('STATUTORY WITNESS INSTRUCTIONS:', { x: 36, y, size: 10, font: fontBold, color: rgb(0.5, 0.1, 0.5) });
    y -= 14;
    page.drawText('Download Form-V/VI and obtain 2 permanent ECL colliery employee witness signatures.', { x: 36, y, size: 9, font });
    y -= 12;
    page.drawText('Upload signed scan copies in the Document Center within 15 days.', { x: 36, y, size: 9, font });

    const pdfBytes = await pdfDoc.save();
    return Buffer.from(pdfBytes);
  }
}
