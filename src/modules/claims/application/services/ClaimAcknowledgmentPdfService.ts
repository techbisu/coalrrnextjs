import QRCode from 'qrcode';
import { PdfService } from '@/lib/engines/pdf';
import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import { formatFixedNumber } from '@/lib/utils/formatters';

export interface ClaimPlotItem {
  slNo: number;
  mouza: string;
  jlNo?: string;
  khatianNo: string;
  plotNo: string;
  shareAcres: number | string;
  ownershipBasis: string;
  optedMonetary: boolean;
}

export interface ClaimAcknowledgmentData {
  claimId: string;
  claimCode: string;
  acknowledgmentNumber: string;
  submissionTimestamp: Date | string;
  status: string;
  claimant: {
    name: string;
    fatherHusbandName?: string;
    panMasked?: string;
    mobileMasked?: string;
    address?: string;
    bankName?: string;
    bankBranch?: string;
    bankAccountMasked?: string;
    bankIfsc?: string;
  };
  project: {
    projectName?: string;
    areaName?: string;
    acqMode?: string;
  };
  plots: ClaimPlotItem[];
  totalShareAcres: number | string;
  verificationUrl: string;
}

export class ClaimAcknowledgmentPdfService {
  /**
   * Generates the official Form-I Claim Acknowledgment Receipt as a vector PDF.
   * Uses headless Chromium for pixel-perfect HTML/CSS rendering with a pdf-lib fallback.
   */
  static async generate(data: ClaimAcknowledgmentData): Promise<Buffer> {
    const qrDataUrl = await QRCode.toDataURL(data.verificationUrl, {
      margin: 1,
      width: 120,
      color: { dark: '#1e293b', light: '#ffffff' },
    });

    const formattedDate = data.submissionTimestamp instanceof Date
      ? data.submissionTimestamp.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' })
      : new Date(data.submissionTimestamp).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' });

    const totalAcreageStr = formatFixedNumber(Number(data.totalShareAcres || 0), 4);

    const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Form-I Claim Acknowledgment Receipt - ${data.claimCode}</title>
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
      border-bottom: 2.5px solid #047857;
      padding-bottom: 10px;
      margin-bottom: 12px;
    }
    .org-title {
      font-size: 14px;
      font-weight: 800;
      color: #064e3b;
      letter-spacing: 0.5px;
      text-transform: uppercase;
    }
    .org-subtitle {
      font-size: 11px;
      color: #047857;
      font-weight: 600;
      margin-top: 1px;
    }
    .doc-badge {
      display: inline-block;
      background: #ecfdf5;
      color: #065f46;
      border: 1px solid #a7f3d0;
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
      color: #047857;
      background: #f0fdf4;
      padding: 1px 6px;
      border-radius: 4px;
      border: 1px solid #bbf7d0;
    }
    .section-title {
      font-size: 11px;
      font-weight: 700;
      color: #1e293b;
      text-transform: uppercase;
      border-left: 3px solid #047857;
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
      background: #f1f5f9;
      color: #334155;
      font-weight: 700;
      text-align: left;
      padding: 5px 8px;
      border: 1px solid #cbd5e1;
    }
    .data-table td {
      padding: 5px 8px;
      border: 1px solid #cbd5e1;
      color: #1e293b;
    }
    .data-table tr:nth-child(even) td {
      background: #f8fafc;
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
      background: #eff6ff;
      border: 1px solid #bfdbfe;
      border-radius: 6px;
      padding: 8px 10px;
      margin-top: 12px;
      margin-bottom: 12px;
    }
    .notice-title {
      font-size: 10px;
      font-weight: 700;
      color: #1e40af;
      margin-bottom: 4px;
      text-transform: uppercase;
    }
    .notice-text {
      font-size: 9.5px;
      color: #1e3a8a;
      line-height: 1.35;
    }
    .footer {
      border-top: 1px dashed #cbd5e1;
      padding-top: 8px;
      margin-top: 14px;
      font-size: 9px;
      color: #64748b;
      display: flex;
      justify-content: space-between;
    }
  </style>
</head>
<body>

  <table class="header-table">
    <tr>
      <td style="vertical-align: middle;">
        <div class="org-title">Eastern Coalfields Limited</div>
        <div class="org-subtitle">A Subsidiary of Coal India Limited • Land & Revenue Directorate</div>
        <div class="doc-badge">Statutory Form-I Claim Intake • CBA Act 1957</div>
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
          <div class="meta-label">Claim Reference Code</div>
          <div class="meta-val"><span class="code-pill">${data.claimCode}</span></div>
        </td>
        <td style="width: 28%;">
          <div class="meta-label">Acknowledgment No</div>
          <div class="meta-val">${data.acknowledgmentNumber}</div>
        </td>
        <td style="width: 24%;">
          <div class="meta-label">Submission Date & Time</div>
          <div class="meta-val">${formattedDate}</div>
        </td>
        <td style="width: 20%; text-align: right;">
          <div class="meta-label">Statutory Status</div>
          <div class="meta-val" style="color: #047857; font-weight: 800;">${data.status}</div>
        </td>
      </tr>
    </table>
  </div>

  <div class="section-title">1. Claimant Particulars (Land Loser / Applicant)</div>
  <table class="two-col">
    <tr>
      <td>
        <span class="meta-label">Full Name of Claimant:</span>
        <span class="meta-val" style="font-weight: 700;">${data.claimant.name}</span>
      </td>
      <td>
        <span class="meta-label">Father's / Husband's Name:</span>
        <span class="meta-val">${data.claimant.fatherHusbandName || '—'}</span>
      </td>
    </tr>
    <tr>
      <td>
        <span class="meta-label">Permanent Account Number (PAN):</span>
        <span class="meta-val" style="font-family: monospace;">${data.claimant.panMasked || 'Provided & Hashed'}</span>
      </td>
      <td>
        <span class="meta-label">Mobile Contact:</span>
        <span class="meta-val">${data.claimant.mobileMasked || 'Verified in KYC'}</span>
      </td>
    </tr>
    <tr>
      <td colspan="2">
        <span class="meta-label">Address:</span>
        <span class="meta-val">${data.claimant.address || 'As recorded in Form-I declaration'}</span>
      </td>
    </tr>
    ${data.claimant.bankName ? `
    <tr>
      <td>
        <span class="meta-label">Bank & Branch:</span>
        <span class="meta-val">${data.claimant.bankName} (${data.claimant.bankBranch || 'Main Branch'})</span>
      </td>
      <td>
        <span class="meta-label">Account No & IFSC:</span>
        <span class="meta-val" style="font-family: monospace;">${data.claimant.bankAccountMasked || '••••••••'} (IFSC: ${data.claimant.bankIfsc || '—'})</span>
      </td>
    </tr>` : ''}
  </table>

  <div class="section-title">2. Acquisition Project & Itemized Claimed Plots</div>
  <table class="two-col" style="margin-bottom: 4px;">
    <tr>
      <td>
        <span class="meta-label">Acquisition Project:</span>
        <span class="meta-val" style="font-weight: 700;">${data.project.projectName || 'ECL Colliery Project'}</span>
      </td>
      <td>
        <span class="meta-label">Area Office:</span>
        <span class="meta-val">${data.project.areaName || 'Area Land & Revenue Office'}</span>
      </td>
    </tr>
  </table>

  <table class="data-table">
    <thead>
      <tr>
        <th style="width: 6%; text-align: center;">Sl</th>
        <th style="width: 24%;">Mouza (JL No)</th>
        <th style="width: 16%;">Khatian No</th>
        <th style="width: 16%;">Plot No</th>
        <th style="width: 18%; text-align: right;">Share Area (Acres)</th>
        <th style="width: 20%;">Title / Ownership Basis</th>
      </tr>
    </thead>
    <tbody>
      ${data.plots.length > 0 ? data.plots.map((p) => `
      <tr>
        <td style="text-align: center; font-weight: 600;">${p.slNo}</td>
        <td>${p.mouza} ${p.jlNo ? `(JL ${p.jlNo})` : ''}</td>
        <td style="font-family: monospace;">${p.khatianNo}</td>
        <td style="font-family: monospace; font-weight: 600;">${p.plotNo}</td>
        <td style="text-align: right; font-weight: 700; font-family: monospace;">${formatFixedNumber(Number(p.shareAcres || 0), 4)}</td>
        <td>${p.ownershipBasis || 'Recorded Landowner'}</td>
      </tr>
      `).join('') : `
      <tr>
        <td colspan="6" style="text-align: center; color: #64748b; padding: 10px;">Claim plots recorded under Schedule Reference</td>
      </tr>
      `}
      <tr style="background: #f1f5f9; font-weight: 800;">
        <td colspan="4" style="text-align: right; padding: 6px 8px;">Total Claimed Area:</td>
        <td style="text-align: right; font-family: monospace; color: #047857; font-size: 11px;">${totalAcreageStr} Acres</td>
        <td></td>
      </tr>
    </tbody>
  </table>

  <div class="notice-box">
    <div class="notice-title">Important Statutory Notice & Physical Scrutiny Guidelines</div>
    <div class="notice-text">
      1. This computer-generated receipt confirms official recording of your Form-I claim in the COALRR statutory repository.<br>
      2. Physical scrutiny of original title records (Parcha, Khatiyan, registered purchase deeds, trace map) will be conducted by the Area Land & Revenue Officer.<br>
      3. A statutory 21-day public window will be published for transparency and public objection examination before disbursement.<br>
      4. Please keep this acknowledgment slip safe and quote your <strong>Claim Reference Code: ${data.claimCode}</strong> for all correspondence.
    </div>
  </div>

  <table style="width: 100%; border-top: 1px dashed #cbd5e1; padding-top: 8px; margin-top: 12px; font-size: 9px; color: #64748b;">
    <tr>
      <td>
        Official Computer-Generated Document • No Wet-Ink Signature Required under IT Act 2000.<br>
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
      console.warn('[ClaimAcknowledgmentPdfService] Headless Chromium rendering unavailable, generating vector PDF via pdf-lib fallback:', chromiumError);
      return this.generatePdfLibFallback(data, qrDataUrl);
    }
  }

  /**
   * Resilient vector fallback using pure pdf-lib in environments without a Chromium binary.
   */
  private static async generatePdfLibFallback(data: ClaimAcknowledgmentData, qrDataUrl: string): Promise<Buffer> {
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
      color: rgb(0.02, 0.47, 0.34),
    });

    page.drawText('EASTERN COALFIELDS LIMITED — STATUTORY CLAIM ACKNOWLEDGMENT', {
      x: 46,
      y: height - 52,
      size: 10,
      font: fontBold,
      color: rgb(1, 1, 1),
    });

    // Subtitle
    page.drawText('Form-I Land Loser Claim Intake Receipt (CBA Act 1957)', {
      x: 36,
      y: height - 80,
      size: 13,
      font: fontBold,
      color: rgb(0.04, 0.31, 0.23),
    });

    let y = height - 110;

    // Metadata lines
    page.drawText(`Claim Reference Code: ${data.claimCode}`, { x: 36, y, size: 10, font: fontBold });
    y -= 16;
    page.drawText(`Acknowledgment No: ${data.acknowledgmentNumber}`, { x: 36, y, size: 10, font });
    y -= 16;
    page.drawText(`Submission Timestamp: ${new Date(data.submissionTimestamp).toLocaleString('en-IN')}`, { x: 36, y, size: 10, font });
    y -= 16;
    page.drawText(`Status: ${data.status}`, { x: 36, y, size: 10, font: fontBold, color: rgb(0.02, 0.47, 0.34) });
    y -= 25;

    // Claimant info
    page.drawText('1. CLAIMANT PARTICULARS', { x: 36, y, size: 11, font: fontBold });
    y -= 16;
    page.drawText(`Name: ${data.claimant.name}`, { x: 46, y, size: 10, font });
    y -= 14;
    page.drawText(`Father/Husband: ${data.claimant.fatherHusbandName || '—'}`, { x: 46, y, size: 10, font });
    y -= 14;
    page.drawText(`PAN: ${data.claimant.panMasked || 'Provided'}`, { x: 46, y, size: 10, font: fontMono });
    y -= 25;

    // Plots summary
    page.drawText('2. CLAIMED PLOTS SCHEDULE', { x: 36, y, size: 11, font: fontBold });
    y -= 16;
    page.drawText(`Acquisition Project: ${data.project.projectName || 'ECL Colliery'}`, { x: 46, y, size: 10, font });
    y -= 14;
    page.drawText(`Total Claimed Area: ${formatFixedNumber(Number(data.totalShareAcres || 0), 4)} Acres`, { x: 46, y, size: 10, font: fontBold });
    y -= 20;

    // Table header
    page.drawText('Sl  Plot No        Khatian No      Share Acres', { x: 46, y, size: 9, font: fontBold });
    y -= 12;
    page.drawLine({ start: { x: 46, y }, end: { x: width - 46, y }, color: rgb(0.7, 0.7, 0.7), thickness: 1 });
    y -= 14;

    for (const plot of data.plots.slice(0, 8)) {
      page.drawText(`${plot.slNo.toString().padEnd(3)} ${plot.plotNo.padEnd(14)} ${plot.khatianNo.padEnd(15)} ${formatFixedNumber(Number(plot.shareAcres || 0), 4)}`, {
        x: 46,
        y,
        size: 9,
        font: fontMono,
      });
      y -= 14;
    }

    y -= 20;
    // Notice
    page.drawText('PHYSICAL SCRUTINY NOTICE:', { x: 36, y, size: 10, font: fontBold, color: rgb(0.1, 0.2, 0.7) });
    y -= 14;
    page.drawText('Original revenue documents will undergo verification at Area Land & Revenue Office.', { x: 36, y, size: 9, font });
    y -= 12;
    page.drawText('This is an official computer-generated receipt. Retain for future correspondence.', { x: 36, y, size: 9, font });

    const pdfBytes = await pdfDoc.save();
    return Buffer.from(pdfBytes);
  }
}
