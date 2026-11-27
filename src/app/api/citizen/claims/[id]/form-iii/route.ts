import { NextRequest, NextResponse } from 'next/server'
import { getCurrentCitizen } from '@/lib/citizen-auth'
import { getCurrentUser } from '@/lib/auth'
import { db } from '@/lib/db'
import { FormIIIResolver } from '@/modules/document-engine/application/resolvers/FormIIIResolver'
import { DocxGeneratorEngine, PdfService } from '@/lib/engines'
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
    const resolver = new FormIIIResolver()
    const resolved = await resolver.resolve(claim.id).catch(() => null)

    const payload = {
      ClaimCode: claim.claim_code,
      ClaimantName: claim.claimant_name,
      FatherName: (claim as any).father_husband_name || 'N/A',
      State: claim.state,
      TotalAreaAcres: claim.own_share_acres ? Number(claim.own_share_acres).toFixed(4) : '0.0000',
      ...(resolved?.fields || {}),
      ...(resolved?.tables || {}),
    }

    let pdfBuffer: Buffer
    try {
      const docxBuffer = DocxGeneratorEngine.generate('Form-III-Template.docx', payload)
      pdfBuffer = await PdfService.convertToPdf(docxBuffer)
    } catch {
      const expiry = claim.transparency_window_ends_at
        ? new Date(claim.transparency_window_ends_at).toLocaleDateString('en-IN')
        : '21 Days from Notice Publication'
      const reportLines = [
        `Statutory Form-III: 21-Day Public Notice & Entitlement Proposal`,
        `Claim Reference: ${claim.claim_code}`,
        `Claimant Name: ${claim.claimant_name}`,
        `Land Area Acquired: ${claim.own_share_acres ? Number(claim.own_share_acres).toFixed(4) : '0.0000'} Acres`,
        `Statutory Notice Period: 21 Days (Coal Bearing Areas / RFCTLARR Act)`,
        `Notice Expiration Date: ${expiry}`,
        `Objection Filing: Area Land & Revenue Office / Colliery Manager`,
        `Workflow Safeguard: Dual Freezes Active (PAYOUT_FROZEN & POSSESSION_FROZEN)`,
      ]
      pdfBuffer = await generateVectorPdfFallback('FORM-III 21-DAY STATUTORY NOTICE', reportLines)
    }

    const filename = `Form-III_${claim.claim_code || id}.pdf`
    return new NextResponse(new Uint8Array(pdfBuffer), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Cache-Control': 'no-cache, no-store, must-revalidate',
      },
    })
  } catch (error: any) {
    console.error('[Download Form-III] Error:', error)
    return new NextResponse(error.message || 'Server Error', { status: 500 })
  }
}
