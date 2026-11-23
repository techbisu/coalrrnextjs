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

export interface AppointmentLetterData {
  applicationId: string;
  applicationCode: string;
  jobSerialCode: string;
  jobSerialNo?: number;
  issueDate: Date | string;
  candidate: {
    name: string;
    fatherGuardianName?: string;
    dob?: string;
    gender: string;
    category: string;
    panMasked?: string;
    phoneMasked?: string;
    address?: string;
    education?: string;
  };
  appointment: {
    postTitle: string;
    unitCd: string;
    joiningDate: string;
    appointedBy?: string;
    appointedDate?: string;
  };
  pooling: {
    projectName: string;
    projCd?: string;
    areaName?: string;
    totalPooledAcreage: number | string;
  };
  contributingPlots: ContributingPlotItem[];
  verificationUrl: string;
}

export class AppointmentLetterPdfService {
  /**
   * Generates the official ECL Appointment Order under the Land Loser Scheme as a vector PDF.
   * Uses headless Chromium for pixel-perfect HTML/CSS rendering with a pdf-lib fallback.
   */
  static async generate(data: AppointmentLetterData): Promise<Buffer> {
    const qrDataUrl = await QRCode.toDataURL(data.verificationUrl, {
      margin: 1,
      width: 120,
      color: { dark: '#064e3b', light: '#ffffff' },
    });

    const formattedDate = data.issueDate instanceof Date
      ? data.issueDate.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: '2-digit', year: 'numeric' })
      : new Date(data.issueDate).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: '2-digit', year: 'numeric' });

    const pooledAcreageStr = formatFixedNumber(Number(data.pooling.totalPooledAcreage || 0), 4);
    const refNo = `ECL/HQ/LRE/APPOINT/${data.jobSerialCode}`;

    const plotRowsHtml = (data.contributingPlots || []).map((plot) => `
      <tr>
        <td style="text-align: center; padding: 4px 6px; border: 1px solid #cbd5e1;">${plot.slNo}</td>
        <td style="padding: 4px 6px; border: 1px solid #cbd5e1; font-weight: 500;">${plot.landownerName}</td>
        <td style="padding: 4px 6px; border: 1px solid #cbd5e1;">${plot.mouza || '—'}</td>
        <td style="padding: 4px 6px; border: 1px solid #cbd5e1; font-family: monospace;">${plot.khatianPlot || '—'}</td>
        <td style="text-align: right; padding: 4px 6px; border: 1px solid #cbd5e1; font-family: monospace; font-weight: 600;">${formatFixedNumber(Number(plot.contributedAcres || 0), 4)}</td>
      </tr>
    `).join('');

    const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Appointment Order - ${data.jobSerialCode}</title>
  <style>
    @page {
      size: A4 portrait;
      margin: 14mm 16mm;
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
      line-height: 1.45;
      padding: 6px;
    }
    .header-table {
      width: 100%;
      border-bottom: 2.5px solid #065f46;
      padding-bottom: 8px;
      margin-bottom: 12px;
    }
    .org-title {
      font-size: 15px;
      font-weight: 800;
      color: #064e3b;
      letter-spacing: 0.6px;
      text-transform: uppercase;
    }
    .org-subtitle {
      font-size: 10.5px;
      color: #047857;
      font-weight: 600;
      margin-top: 1px;
    }
    .dept-title {
      font-size: 11px;
      font-weight: 700;
      color: #1e293b;
      margin-top: 2px;
    }
    .org-address {
      font-size: 9.5px;
      color: #475569;
      margin-top: 1px;
    }
    .meta-table {
      width: 100%;
      margin-bottom: 12px;
      font-size: 10.5px;
    }
    .order-title-box {
      text-align: center;
      margin: 10px 0 14px 0;
      padding: 6px;
      background: #f0fdf4;
      border: 1.5px solid #86efac;
      border-radius: 4px;
    }
    .order-title {
      font-size: 13px;
      font-weight: 800;
      color: #065f46;
      text-transform: uppercase;
      letter-spacing: 0.8px;
    }
    .order-subtitle {
      font-size: 9.5px;
      color: #047857;
      font-weight: 600;
      margin-top: 1px;
    }
    .recipient-box {
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 4px;
      padding: 8px 12px;
      margin-bottom: 12px;
      font-size: 10.5px;
    }
    .section-title {
      font-size: 10.5px;
      font-weight: 700;
      color: #064e3b;
      text-transform: uppercase;
      border-bottom: 1px solid #cbd5e1;
      padding-bottom: 2px;
      margin: 10px 0 6px 0;
      letter-spacing: 0.3px;
    }
    .order-body {
      text-align: justify;
      margin-bottom: 10px;
      font-size: 10.5px;
      line-height: 1.5;
    }
    .highlight-badge {
      display: inline-block;
      background: #ecfdf5;
      color: #065f46;
      border: 1px solid #a7f3d0;
      font-weight: 700;
      padding: 1px 5px;
      border-radius: 3px;
      font-family: monospace;
    }
    .details-table {
      width: 100%;
      border-collapse: collapse;
      margin: 8px 0;
      font-size: 10px;
    }
    .details-table th {
      background: #f1f5f9;
      color: #1e293b;
      font-weight: 700;
      padding: 5px 6px;
      border: 1px solid #cbd5e1;
      text-align: left;
    }
    .details-table td {
      border: 1px solid #cbd5e1;
      padding: 5px 6px;
    }
    .conditions-list {
      margin-left: 16px;
      margin-bottom: 10px;
      font-size: 10px;
      line-height: 1.45;
    }
    .conditions-list li {
      margin-bottom: 4px;
    }
    .signoff-table {
      width: 100%;
      margin-top: 18px;
      border-top: 1px solid #cbd5e1;
      padding-top: 12px;
    }
    .qr-container {
      text-align: center;
      width: 130px;
    }
    .copy-to-box {
      margin-top: 14px;
      font-size: 9px;
      color: #475569;
      border-top: 1px dashed #cbd5e1;
      padding-top: 6px;
    }
  </style>
</head>
<body>
  <!-- Header Table -->
  <table class="header-table">
    <tr>
      <td style="vertical-align: middle;">
        <div class="org-title">Eastern Coalfields Limited</div>
        <div class="org-subtitle">(A Subsidiary of Coal India Limited / Government of India Undertaking)</div>
        <div class="dept-title">Office of the General Manager (Land &amp; Revenue) / Personnel</div>
        <div class="org-address">Sanctoria, P.O. Dishergarh, Dist. Paschim Bardhaman, West Bengal – 713333</div>
      </td>
      <td style="text-align: right; vertical-align: middle; width: 150px;">
        <div style="font-size: 9px; color: #475569; font-weight: 600;">CIN: U10101WB1975GOI030295</div>
        <div style="font-size: 9px; color: #475569;">ISO 9001:2015 / 14001:2015</div>
      </td>
    </tr>
  </table>

  <!-- Meta References Table -->
  <table class="meta-table">
    <tr>
      <td style="font-weight: 700; color: #1e293b;">
        Ref. No.: <span style="font-family: monospace; color: #064e3b;">${refNo}</span>
      </td>
      <td style="text-align: right; font-weight: 600; color: #475569;">
        Date of Issuance: <span style="color: #0f172a;">${formattedDate}</span>
      </td>
    </tr>
  </table>

  <!-- Order Title Box -->
  <div class="order-title-box">
    <div class="order-title">Official Order of Appointment</div>
    <div class="order-subtitle">Under Coal India Limited Rehabilitation &amp; Resettlement (R&amp;R) Policy, 2012 (Land Loser Scheme)</div>
  </div>

  <!-- Candidate Particulars Box -->
  <div class="recipient-box">
    <table style="width: 100%;">
      <tr>
        <td style="width: 55%; vertical-align: top;">
          <div><strong>Candidate Name:</strong> ${data.candidate.name}</div>
          <div><strong>Father/Husband Name:</strong> ${data.candidate.fatherGuardianName || '—'}</div>
          <div><strong>Permanent Address:</strong> ${data.candidate.address || '—'}</div>
        </td>
        <td style="width: 45%; vertical-align: top;">
          <div><strong>Application Code:</strong> <span style="font-family: monospace;">${data.applicationCode}</span></div>
          <div><strong>Permanent Job Serial Code:</strong> <span class="highlight-badge">${data.jobSerialCode}</span></div>
          <div><strong>Category / Gender:</strong> ${data.candidate.category} (${data.candidate.gender === 'F' ? 'Female' : 'Male'})</div>
          <div><strong>Date of Birth:</strong> ${data.candidate.dob || 'Verified from records'}</div>
        </td>
      </tr>
    </table>
  </div>

  <!-- Order Formal Body -->
  <div class="order-body">
    Pursuant to the statutory verification of nomination records, land acquisition schedule, and compliance clearances under the <strong>Coal India Limited R&amp;R Policy, 2012</strong>, the Competent Authority is pleased to offer provisional appointment to <strong>${data.candidate.name}</strong> as <strong>${data.appointment.postTitle}</strong> under Eastern Coalfields Limited against land acquired for the <strong>${data.pooling.projectName}</strong> (${data.pooling.projCd || 'Project'}).
  </div>

  <!-- Statutory Appointment Terms Table -->
  <div class="section-title">1. Statutory Posting &amp; Employment Details</div>
  <table class="details-table">
    <tr>
      <th style="width: 25%;">Designation / Post</th>
      <td style="width: 25%; font-weight: 700; color: #064e3b;">${data.appointment.postTitle}</td>
      <th style="width: 25%;">Permanent Job Code</th>
      <td style="width: 25%; font-family: monospace; font-weight: 700;">${data.jobSerialCode}</td>
    </tr>
    <tr>
      <th>Place / Colliery of Posting</th>
      <td style="font-weight: 600;">${data.appointment.unitCd}</td>
      <th>Prescribed Joining Date</th>
      <td style="font-weight: 600; color: #b91c1c;">${data.appointment.joiningDate}</td>
    </tr>
    <tr>
      <th>Project Area</th>
      <td>${data.pooling.areaName || 'Land & Revenue Area Office'}</td>
      <th>Total Consumed Acreage</th>
      <td style="font-family: monospace; font-weight: 700; color: #064e3b;">${pooledAcreageStr} Acres</td>
    </tr>
  </table>

  <!-- Consumed Land Schedule Table -->
  <div class="section-title">2. Consumed Land Share Schedule (Extinguished Title)</div>
  <table class="details-table">
    <thead>
      <tr>
        <th style="width: 6%; text-align: center;">Sl</th>
        <th style="width: 34%;">Contributing Landowner</th>
        <th style="width: 22%;">Mouza</th>
        <th style="width: 20%;">Plot / Khatian</th>
        <th style="width: 18%; text-align: right;">Extinguished (Acres)</th>
      </tr>
    </thead>
    <tbody>
      ${plotRowsHtml || '<tr><td colspan="5" style="text-align: center; color: #64748b;">No individual plot breakdown available</td></tr>'}
    </tbody>
    <tfoot>
      <tr style="background: #f8fafc; font-weight: 700;">
        <td colspan="4" style="text-align: right; padding-right: 8px;">Total Consumed Land Share Extinguished:</td>
        <td style="text-align: right; font-family: monospace; color: #065f46;">${pooledAcreageStr}</td>
      </tr>
    </tfoot>
  </table>

  <!-- Mandatory Terms & Verification Conditions -->
  <div class="section-title">3. Mandatory Verification Conditions &amp; Statutory Terms</div>
  <ol class="conditions-list">
    <li><strong>Medical Examination:</strong> The appointment is strictly provisional and subject to the candidate being declared medically fit in <em>Category-I</em> by the ECL Apex Medical Board prior to joining.</li>
    <li><strong>Police Verification &amp; Antecedents:</strong> Subject to satisfactory verification of character, antecedent report from the concerned District Superintendent of Police, and genuineness of educational/caste certificates.</li>
    <li><strong>Permanent Title Extinguishment (Ledger Invariant):</strong> The land area of <strong>${pooledAcreageStr} Acres</strong> pooled under Application Code <strong>${data.applicationCode}</strong> is permanently consumed and marked extinguished in <code>disbursement.entitlement_ledger</code>. No further employment claims shall ever be entertained against this land share.</li>
    <li><strong>Service Conditions:</strong> The appointee will be governed by the National Coal Wage Agreement (NCWA) scales, ECL Certified Standing Orders, and the statutory provisions of the Mines Act, 1952.</li>
    <li><strong>Joining Instructions:</strong> The candidate must report to the General Manager / Agent, <strong>${data.appointment.unitCd}</strong> on or before <strong>${data.appointment.joiningDate}</strong> along with this original order, original certificates, and 4 passport-size photographs.</li>
  </ol>

  <!-- Signoff Block with QR Code -->
  <table class="signoff-table">
    <tr>
      <td class="qr-container" style="vertical-align: top;">
        <img src="${qrDataUrl}" width="85" height="85" alt="Digital Verification QR" />
        <div style="font-size: 8px; color: #475569; margin-top: 2px; font-weight: 600;">Scan to Authenticate</div>
      </td>
      <td style="vertical-align: top; padding-left: 16px; font-size: 9.5px; color: #334155;">
        <div style="margin-bottom: 2px;"><strong>Digital Verification:</strong> This appointment order is digitally verifiable on the ECL COALRR Portal.</div>
        <div style="font-family: monospace; font-size: 8.5px; color: #065f46;">${data.verificationUrl}</div>
        <div style="margin-top: 6px; font-size: 8.5px; color: #64748b;">Statutory Hash: ${data.jobSerialCode} • Single Job per PAN Limit Enforced (CIL Policy 2012)</div>
      </td>
      <td style="text-align: right; vertical-align: top; width: 220px;">
        <div style="height: 40px;"></div>
        <div style="font-weight: 700; color: #064e3b; font-size: 11px;">General Manager (Land &amp; Revenue)</div>
        <div style="font-size: 9.5px; color: #1e293b; font-weight: 600;">Eastern Coalfields Limited HQ, Sanctoria</div>
        <div style="font-size: 8.5px; color: #64748b;">For and on behalf of Chairman-cum-Managing Director</div>
      </td>
    </tr>
  </table>

  <!-- Distribution List (Copy to) -->
  <div class="copy-to-box">
    <strong>Distribution / Copy forwarded for information and necessary action to:</strong><br />
    1. General Manager (${data.pooling.areaName || 'Concerned Area'}), ECL.<br />
    2. Agent / Colliery Manager (${data.appointment.unitCd}), ECL — with instruction to verify original credentials before accepting joining.<br />
    3. Chief Medical Officer (HQ / Area Hospital), ECL — for arranging pre-employment medical examination.<br />
    4. Area Finance Manager / Bill Section, ECL.<br />
    5. The Candidate Concerned (${data.candidate.name}).<br />
    6. Personal Dossier / Office Record Copy.
  </div>
</body>
</html>`;

    try {
      const pdfBuffer = await PdfService.renderHtmlToPdf(html, {
        printBackground: true,
      });
      return pdfBuffer;
    } catch (chromiumError) {
      console.warn('[AppointmentLetterPdfService] Headless Chromium rendering unavailable, generating vector PDF via pdf-lib fallback:', chromiumError);
      return this.generatePdfLibFallback(data, qrDataUrl);
    }
  }

  /**
   * Resilient vector fallback using pure pdf-lib in environments without a Chromium binary.
   */
  private static async generatePdfLibFallback(data: AppointmentLetterData, qrDataUrl: string): Promise<Buffer> {
    const pdfDoc = await PDFDocument.create();
    const page = pdfDoc.addPage([595.28, 841.89]); // A4
    const { width, height } = page.getSize();

    const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
    const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
    const fontMono = await pdfDoc.embedFont(StandardFonts.Courier);

    // Header bar
    page.drawRectangle({
      x: 36,
      y: height - 55,
      width: width - 72,
      height: 24,
      color: rgb(0.02, 0.31, 0.23), // #064e3b
    });

    page.drawText('EASTERN COALFIELDS LIMITED — STATUTORY APPOINTMENT ORDER', {
      x: 46,
      y: height - 47,
      size: 9.5,
      font: fontBold,
      color: rgb(1, 1, 1),
    });

    page.drawText('Land Loser Scheme (CIL Rehabilitation & Resettlement Policy 2012)', {
      x: 36,
      y: height - 76,
      size: 11,
      font: fontBold,
      color: rgb(0.04, 0.47, 0.34),
    });

    let y = height - 105;

    page.drawText(`Ref. No: ECL/HQ/LRE/APPOINT/${data.jobSerialCode}`, { x: 36, y, size: 9.5, font: fontBold });
    page.drawText(`Date: ${new Date(data.issueDate).toLocaleDateString('en-IN')}`, { x: width - 150, y, size: 9.5, font });
    y -= 18;

    page.drawText(`Permanent Job Serial Code: ${data.jobSerialCode}`, {
      x: 36,
      y,
      size: 10,
      font: fontBold,
      color: rgb(0.02, 0.31, 0.23),
    });
    page.drawText(`Application: ${data.applicationCode}`, { x: width - 200, y, size: 9.5, font });
    y -= 25;

    page.drawText('1. CANDIDATE & POSTING DETAILS', { x: 36, y, size: 10.5, font: fontBold });
    y -= 15;
    page.drawText(`Candidate Name: ${data.candidate.name}`, { x: 46, y, size: 9.5, font });
    y -= 13;
    page.drawText(`Father/Husband Name: ${data.candidate.fatherGuardianName || '—'}`, { x: 46, y, size: 9.5, font });
    y -= 13;
    page.drawText(`Category / Gender: ${data.candidate.category} (${data.candidate.gender === 'F' ? 'Female' : 'Male'})`, { x: 46, y, size: 9.5, font });
    y -= 13;
    page.drawText(`Appointed Designation: ${data.appointment.postTitle}`, { x: 46, y, size: 9.5, font: fontBold });
    y -= 13;
    page.drawText(`Posting Colliery / Unit: ${data.appointment.unitCd}`, { x: 46, y, size: 9.5, font });
    y -= 13;
    page.drawText(`Prescribed Joining Date: ${data.appointment.joiningDate}`, { x: 46, y, size: 9.5, font: fontBold });
    y -= 22;

    page.drawText('2. CONSUMED LAND SCHEDULE (EXTINGUISHED TITLE)', { x: 36, y, size: 10.5, font: fontBold });
    y -= 15;
    page.drawText(`Project: ${data.pooling.projectName} (${data.pooling.projCd || 'ECL'})`, { x: 46, y, size: 9.5, font });
    y -= 13;
    page.drawText(`Total Pooled Acreage Consumed: ${formatFixedNumber(Number(data.pooling.totalPooledAcreage || 0), 4)} Acres`, { x: 46, y, size: 9.5, font: fontBold });
    y -= 18;

    page.drawText('Sl  Landowner                  Plot/Khatian        Area (Acres)', { x: 46, y, size: 8.5, font: fontBold });
    y -= 10;
    page.drawLine({ start: { x: 46, y }, end: { x: width - 46, y }, color: rgb(0.7, 0.7, 0.7), thickness: 1 });
    y -= 12;

    for (const plot of (data.contributingPlots || []).slice(0, 6)) {
      const sl = String(plot.slNo).padEnd(3);
      const owner = (plot.landownerName || 'Landowner').slice(0, 24).padEnd(26);
      const plotRef = (plot.khatianPlot || '—').slice(0, 18).padEnd(20);
      const acres = formatFixedNumber(Number(plot.contributedAcres || 0), 4);
      page.drawText(`${sl} ${owner} ${plotRef} ${acres}`, {
        x: 46,
        y,
        size: 8.5,
        font: fontMono,
      });
      y -= 12;
    }

    y -= 18;
    page.drawText('3. MANDATORY CONDITIONS:', { x: 36, y, size: 10, font: fontBold });
    y -= 13;
    page.drawText('1. Subject to Category-I fitness clearance by the ECL Medical Board.', { x: 46, y, size: 8.5, font });
    y -= 11;
    page.drawText('2. Subject to satisfactory police antecedent verification.', { x: 46, y, size: 8.5, font });
    y -= 11;
    page.drawText('3. Consumed acreage permanently extinguished in disbursement.entitlement_ledger.', { x: 46, y, size: 8.5, font });
    y -= 11;
    page.drawText('4. Governed by NCWA service conditions and Mines Act, 1952 provisions.', { x: 46, y, size: 8.5, font });

    y -= 30;
    page.drawText('General Manager (Land & Revenue)', { x: width - 230, y, size: 10, font: fontBold, color: rgb(0.02, 0.31, 0.23) });
    y -= 12;
    page.drawText('Eastern Coalfields Limited HQ, Sanctoria', { x: width - 230, y, size: 9, font });

    const pdfBytes = await pdfDoc.save();
    return Buffer.from(pdfBytes);
  }
}
