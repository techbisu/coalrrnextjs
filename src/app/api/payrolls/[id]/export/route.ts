import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { withRequestContext } from '@/app/api/_server'
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import { formatINR } from '@/lib/utils/formatters'

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  return withRequestContext(request, async () => {
    const auth = await authorizeApi('payroll.view')
    if (!auth.success) return auth.response

    try {
      const { id } = await params
      const url = new URL(request.url)
      const docType = url.searchParams.get('doc') || 'award-schedule' // 'award-schedule' | 'form-xi'
      const format = url.searchParams.get('format') // 'pdf' | 'html' (default html for viewing/printing)

      const payroll = await db.compensation_payroll.findUnique({
        where: { id },
        include: {
          compensation_payroll_line: {
            orderBy: [{ plot_reference: 'asc' }, { landowner_name: 'asc' }],
          },
          acq_proposal: true,
        },
      })

      if (!payroll) {
        return new NextResponse('Payroll not found', { status: 404 })
      }

      const awardNo = payroll.award_no || `AWARD-${payroll.id.slice(0, 8).toUpperCase()}`
      const proposalCode = payroll.proposal_id || (payroll.acq_proposal?.proposal_id ? String(payroll.acq_proposal.proposal_id) : 'N/A')
      const lines = payroll.compensation_payroll_line || []

      // If PDF format requested, generate standard statutory PDF via pdf-lib
      if (format === 'pdf') {
        const pdfDoc = await PDFDocument.create()
        const page = pdfDoc.addPage([595.28, 841.89]) // A4 portrait
        const font = await pdfDoc.embedFont(StandardFonts.Helvetica)
        const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold)

        const title = docType === 'form-xi' ? 'FORM-XI: NOTICE OF STATUTORY AWARD' : 'STATUTORY AWARD COMPENSATION SCHEDULE'
        page.drawText('GOVERNMENT OF INDIA / MINISTRY OF COAL', { x: 50, y: 800, size: 10, font: fontBold, color: rgb(0.2, 0.2, 0.2) })
        page.drawText(title, { x: 50, y: 780, size: 14, font: fontBold, color: rgb(0.1, 0.1, 0.1) })
        page.drawText(`Award Number: ${awardNo}`, { x: 50, y: 760, size: 10, font: font, color: rgb(0.3, 0.3, 0.3) })
        page.drawText(`Proposal Reference: ${proposalCode} | State: ${payroll.state}`, { x: 50, y: 745, size: 10, font: font, color: rgb(0.3, 0.3, 0.3) })
        page.drawText(`Total Statutory Award: ${formatINR(payroll.total_award)}`, { x: 50, y: 730, size: 10, font: fontBold, color: rgb(0, 0.4, 0.1) })

        let curY = 700
        page.drawText('PAYEE / ALLOCATION SCHEDULE', { x: 50, y: curY, size: 10, font: fontBold })
        curY -= 20

        page.drawText('S.No  Plot Ref       Payee Name            Share(Ac)    Net Award', { x: 50, y: curY, size: 9, font: fontBold })
        curY -= 15

        for (let i = 0; i < Math.min(lines.length, 25); i++) {
          const l = lines[i]
          const sno = String(i + 1).padEnd(4)
          const plot = String(l.plot_reference || 'N/A').slice(0, 12).padEnd(14)
          const name = String(l.landowner_name || 'Payee').slice(0, 18).padEnd(20)
          const share = String(Number(l.own_share_acres || 0).toFixed(4)).padEnd(10)
          const amt = formatINR(l.total_award)
          page.drawText(`${sno}  ${plot}  ${name}  ${share}   ${amt}`, { x: 50, y: curY, size: 8, font })
          curY -= 14
        }

        if (lines.length > 25) {
          page.drawText(`... and ${lines.length - 25} more payees (full schedule in database)`, { x: 50, y: curY - 10, size: 8, font })
        }

        page.drawText('AUTHORIZED COMPETENT AUTHORITY / LAND ACQUISITION OFFICER', { x: 50, y: 80, size: 9, font: fontBold })
        page.drawText('Generated via COALRR Enterprise Land Records Platform', { x: 50, y: 50, size: 8, font, color: rgb(0.5, 0.5, 0.5) })

        const pdfBytes = await pdfDoc.save()
        return new NextResponse(Buffer.from(pdfBytes), {
          headers: {
            'Content-Type': 'application/pdf',
            'Content-Disposition': `inline; filename="${docType}_${awardNo}.pdf"`,
          },
        })
      }

      // Default: Return high-fidelity printable HTML view
      const isFormXI = docType === 'form-xi'
      const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>${isFormXI ? 'Form-XI Public Notice' : 'Statutory Award Schedule'} - ${awardNo}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; margin: 30px; color: #111; line-height: 1.4; font-size: 13px; }
    .header { text-align: center; border-bottom: 2px solid #222; padding-bottom: 15px; margin-bottom: 20px; }
    .header h1 { margin: 0 0 5px 0; font-size: 18px; text-transform: uppercase; letter-spacing: 0.5px; }
    .header h2 { margin: 0; font-size: 14px; font-weight: 600; color: #444; }
    .meta-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px; margin-bottom: 20px; background: #f8f9fa; padding: 15px; border-radius: 6px; border: 1px solid #e2e8f0; }
    .meta-item { font-size: 12px; }
    .meta-item strong { display: inline-block; width: 160px; color: #475569; }
    .table-container { width: 100%; border-collapse: collapse; margin-top: 15px; }
    .table-container th, .table-container td { border: 1px solid #cbd5e1; padding: 7px 10px; text-align: left; font-size: 12px; }
    .table-container th { background: #f1f5f9; font-weight: 600; color: #1e293b; }
    .text-right { text-align: right; }
    .font-mono { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; }
    .notice-box { border: 2px solid #0f766e; background: #f0fdfa; padding: 16px; border-radius: 6px; margin: 20px 0; }
    .sign-section { display: flex; justify-content: space-between; margin-top: 50px; page-break-inside: avoid; }
    .sign-box { text-align: center; width: 200px; border-top: 1px solid #333; padding-top: 6px; font-size: 11px; font-weight: 600; }
    .no-print { margin-bottom: 20px; }
    .btn { background: #0f766e; color: #fff; border: none; padding: 8px 16px; border-radius: 4px; cursor: pointer; font-size: 13px; font-weight: 500; }
    .btn-outline { background: #fff; color: #0f766e; border: 1px solid #0f766e; margin-left: 8px; }
    @media print {
      .no-print { display: none; }
      body { margin: 10mm; }
    }
  </style>
</head>
<body>
  <div class="no-print">
    <button class="btn" onclick="window.print()">🖨️ Print / Save as PDF</button>
    <a href="${request.nextUrl.pathname}?doc=${docType}&format=pdf" class="btn btn-outline" download="${docType}_${awardNo}.pdf">⬇️ Direct PDF Download</a>
  </div>

  <div class="header">
    <h2>GOVERNMENT OF INDIA / MINISTRY OF COAL</h2>
    <h1>${isFormXI ? 'FORM-XI: NOTICE OF DETERMINATION OF STATUTORY COMPENSATION AWARD' : 'STATUTORY AWARD COMPENSATION SCHEDULE'}</h1>
    <div>Under Section 11 / Coal Bearing Areas (Acquisition and Development) Act, 1957 & RFCTLARR Act, 2013</div>
  </div>

  <div class="meta-grid">
    <div class="meta-item"><strong>Award Number:</strong> <span class="font-mono">${awardNo}</span></div>
    <div class="meta-item"><strong>Proposal Code:</strong> <span class="font-mono">${proposalCode}</span></div>
    <div class="meta-item"><strong>Statutory Phase:</strong> <span>${payroll.state}</span></div>
    <div class="meta-item"><strong>Total Payee Count:</strong> <span>${lines.length} Landowner(s)</span></div>
    <div class="meta-item"><strong>Total Statutory Award:</strong> <strong style="color:#0f766e;">${formatINR(payroll.total_award)}</strong></div>
    <div class="meta-item"><strong>Published Timestamp:</strong> <span>${new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}</span></div>
  </div>

  ${isFormXI ? `
    <div class="notice-box">
      <h3 style="margin-top:0; color:#0f766e;">PUBLIC NOTICE TO ALL INTERESTED PERSONS & LANDOWNERS</h3>
      <p>Notice is hereby given that the Competent Authority has finalized and published the statutory compensation award in respect of the plots of land detailed below.</p>
      <p><strong>STATUTORY 60-DAY CLAIM & DISBURSEMENT WINDOW:</strong> All interested awardees and legal titleholders are required to verify their bank accounts, produce original title deeds, and submit bank mandates to the Project Land Cell within 60 days of this publication.</p>
      <p style="margin-bottom:0;">In default thereof, the awarded compensation amount shall be deposited with the Statutory Authority / Tribunal in accordance with law.</p>
    </div>
  ` : ''}

  <table class="table-container">
    <thead>
      <tr>
        <th style="width:40px;">#</th>
        <th>Plot Reference</th>
        <th>Landowner / Payee Name</th>
        <th class="text-right">Share (Ac)</th>
        <th class="text-right">Land Base</th>
        <th class="text-right">Solatium</th>
        <th class="text-right">Escalation</th>
        <th class="text-right">Total Award</th>
      </tr>
    </thead>
    <tbody>
      ${lines.map((line, idx) => `
        <tr>
          <td>${idx + 1}</td>
          <td class="font-mono">${line.plot_reference || 'N/A'}</td>
          <td><strong>${line.landowner_name || 'Payee'}</strong></td>
          <td class="text-right font-mono">${Number(line.own_share_acres || 0).toFixed(4)}</td>
          <td class="text-right font-mono">${formatINR(line.land_value)}</td>
          <td class="text-right font-mono">${formatINR(line.solatium_amount)}</td>
          <td class="text-right font-mono">${formatINR(line.escalation_amount)}</td>
          <td class="text-right font-mono" style="font-weight:bold; color:#0f766e;">${formatINR(line.total_award)}</td>
        </tr>
      `).join('')}
    </tbody>
    <tfoot>
      <tr style="background:#f8f9fa; font-weight:bold;">
        <td colspan="3">BATCH AUDITED TOTAL</td>
        <td class="text-right font-mono">${lines.reduce((s, l) => s + Number(l.own_share_acres || 0), 0).toFixed(4)}</td>
        <td class="text-right font-mono">${formatINR(lines.reduce((s, l) => s + Number(l.land_value || 0), 0))}</td>
        <td class="text-right font-mono">${formatINR(lines.reduce((s, l) => s + Number(l.solatium_amount || 0), 0))}</td>
        <td class="text-right font-mono">${formatINR(lines.reduce((s, l) => s + Number(l.escalation_amount || 0), 0))}</td>
        <td class="text-right font-mono" style="font-size:13px; color:#0f766e;">${formatINR(payroll.total_award)}</td>
      </tr>
    </tfoot>
  </table>

  <div class="sign-section">
    <div class="sign-box">Surveyor / Revenue Inspector<br/>Field Verification</div>
    <div class="sign-box">Area Valuation Officer<br/>Rate & Solatium Vetting</div>
    <div class="sign-box">General Manager (Land & Revenue)<br/>Sanction Approval</div>
    <div class="sign-box">Competent Authority<br/>Award Sign-Off & Seal</div>
  </div>

  <div style="margin-top:30px; font-size:10px; color:#64748b; text-align:center;">
    Document generated dynamically via COALRR Enterprise Platform | Verification Hash: ${payroll.id}
  </div>
</body>
</html>`

      return new NextResponse(html, {
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
        },
      })
    } catch (error: any) {
      console.error('Error exporting statutory award document:', error)
      return new NextResponse('Internal server error', { status: 500 })
    }
  })
}
