import { NextRequest, NextResponse } from 'next/server'
import { getCurrentCitizen } from '@/lib/citizen-auth'
import { getCurrentUser } from '@/lib/auth'
import { db } from '@/lib/db'
import { PDFDocument, rgb, StandardFonts } from 'pdf-lib'

type Ctx = { params: Promise<{ id: string }> }

async function verifyClaimCitizenOwnership(claimId: string) {
  const citizen = await getCurrentCitizen().catch(() => null)
  const empUser = await getCurrentUser().catch(() => null)
  const activeUser = citizen || empUser

  if (!activeUser) return { authorized: false, error: 'Unauthorized', status: 401 }

  const claim = await db.form_i_claim.findFirst({
    where: {
      OR: [{ id: claimId }, { claim_code: claimId }],
    },
    include: {
      form_i_claim_plot: true,
      compensation_payroll_line: true,
    },
  })

  if (!claim) return { authorized: false, error: 'Claim not found', status: 404 }

  if (citizen) {
    const panHash = (citizen.pan_hash || '').toLowerCase()
    const panLast4 = citizen.pan_last4 || (citizen.pan_number ? citizen.pan_number.slice(-4) : '')
    const cPanHash = (claim.citizen_id_hash || '').toLowerCase()
    const cPanLast4 = (claim as any).pan_last4 || ''
    const isOwner =
      (cPanHash && cPanHash === panHash) ||
      (claim.citizen_id && claim.citizen_id.toLowerCase() === citizen.id.toLowerCase()) ||
      (claim.entry_by && claim.entry_by.toLowerCase() === citizen.id.toLowerCase()) ||
      (panLast4 && cPanLast4 && cPanLast4 === panLast4)

    if (!isOwner) return { authorized: false, error: 'Access denied to this claim', status: 403 }
  }

  return { authorized: true, claim }
}

async function generateVectorPdfFallback(title: string, lines: string[]): Promise<Buffer> {
  const pdfDoc = await PDFDocument.create()
  const page = pdfDoc.addPage([595.28, 841.89]) // A4
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica)
  const boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold)

  let y = 800
  page.drawText(title, { x: 50, y, size: 16, font: boldFont, color: rgb(0.1, 0.2, 0.4) })
  y -= 30

  for (const line of lines) {
    if (y < 50) break
    page.drawText(line, { x: 50, y, size: 10, font, color: rgb(0.15, 0.15, 0.15) })
    y -= 18
  }

  const pdfBytes = await pdfDoc.save()
  return Buffer.from(pdfBytes)
}

export async function GET(req: NextRequest, ctx: Ctx) {
  try {
    const { id } = await ctx.params
    const authCheck = await verifyClaimCitizenOwnership(id)
    if (!authCheck.authorized || !authCheck.claim) {
      return new NextResponse(authCheck.error, { status: authCheck.status || 403 })
    }

    const claim = authCheck.claim

    // Query order line & order
    const orderLine = await db.order_line.findFirst({
      where: { claim_id: claim.id },
      include: { order: true },
    })
    const matchedOrders = claim.citizen_id_hash
      ? await db.order.findMany({ where: { payee_pan_hash: claim.citizen_id_hash } })
      : []
    const order = orderLine?.order || (matchedOrders.length > 0 ? matchedOrders[0] : null)

    const payrollLines = claim.compensation_payroll_line || []
    const totalPayrollAward = payrollLines.reduce((sum, p) => sum + (Number(p.total_award) || 0), 0)
    const totalAward = Number(order?.total_amount ?? (totalPayrollAward > 0 ? totalPayrollAward : 0))

    const lines = [
      `Electronic Payment Advice & Bank Disbursement Slip`,
      `Transaction Slip Ref: ${order?.order_no || 'ADV-' + (claim.claim_code || id)}`,
      `Claim Code: ${claim.claim_code}`,
      `Beneficiary Name: ${claim.claimant_name}`,
      `Bank Name: ${claim.bank_name || 'N/A'} (Branch: ${claim.bank_branch || 'N/A'})`,
      `Bank Account Number: ${claim.bank_account_number ? '•••• ' + claim.bank_account_number.slice(-4) : 'N/A'}`,
      `IFSC Code: ${claim.bank_ifsc || 'N/A'}`,
      `--------------------------------------------------------------------------------`,
      `Total Disbursed Net Amount: Rs. ${totalAward > 0 ? totalAward.toLocaleString('en-IN') : '0'}`,
      `Payment Channel: Direct Bank Credit (RTGS / NEFT / CMP)`,
      `Bank UTR / Transaction Reference: ${order?.rtgs_urn || 'PENDING_BANK_CLEARANCE'}`,
      `Disbursement Order Status: ${order?.status || 'SCHEDULED'}`,
      `RTGS Settlement Status: ${order?.rtgs_status || 'INITIATED'}`,
      `Execution Date: ${order?.executed_ts ? new Date(Number(order.executed_ts) * 1000).toLocaleDateString('en-IN') : 'Pending'}`,
      `Settlement / Reconciliation Date: ${order?.reconciled_ts ? new Date(Number(order.reconciled_ts) * 1000).toLocaleDateString('en-IN') : 'Pending'}`,
      `--------------------------------------------------------------------------------`,
      `Issuing Authority: Eastern Coalfields Limited / Land Revenue & Finance Dept`,
      `Status Note: Valid bank advice acknowledgment under M8 Disbursement Ledger.`,
    ]

    const pdfBuffer = await generateVectorPdfFallback('BANK DISBURSEMENT RECEIPT SLIP', lines)
    const filename = `Payment_Receipt_${claim.claim_code || id}.pdf`
    return new NextResponse(new Uint8Array(pdfBuffer), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Cache-Control': 'no-cache, no-store, must-revalidate',
      },
    })
  } catch (error: any) {
    console.error('[Download Payment Receipt] Error:', error)
    return new NextResponse(error.message || 'Server Error', { status: 500 })
  }
}
