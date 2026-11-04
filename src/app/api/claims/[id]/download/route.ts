import { NextRequest, NextResponse } from 'next/server'
import { FormIResolver } from '@/modules/document-engine/application/resolvers/FormIResolver'
import { DocxGeneratorEngine, PdfService } from '@/lib/engines'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { hasRole, isPrivileged } from '@/core/authorization/utils/auth-user-guards'
import { getCurrentCitizen } from '@/lib/citizen-auth'
import { claimRepository } from '@/infrastructure/di/Container'

type Ctx = { params: Promise<{ id: string }> }

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function GET(req: NextRequest, ctx: Ctx) {
  try {
    const { id } = await ctx.params

    // Auth mirror of ../route.ts GET: staff need claim.view; a citizen session
    // may only download Form-I for its own claim.
    const citizen = await getCurrentCitizen()
    let authUser: any = null

    if (!citizen) {
      const auth = await authorizeApi('claim.view')
      if (!auth.success) return auth.response
      authUser = auth.user
    }

    const isUuid = UUID_REGEX.test(id)
    const claim = isUuid
      ? await claimRepository.findById(id)
      : await claimRepository.findByClaimCode(id)

    if (!claim) return new NextResponse('Claim not found', { status: 404 })

    if (citizen || (authUser && hasRole(authUser, 'citizen') && !isPrivileged(authUser))) {
      const matches = citizen
        ? (claim.citizen_id_hash && claim.citizen_id_hash === citizen.pan_hash) ||
          (claim.entry_by && claim.entry_by === citizen.id)
        : (claim.entry_by && (claim.entry_by === authUser.id || claim.entry_by === authUser.email)) ||
          (claim.citizen_id_hash && authUser.pan_hash && claim.citizen_id_hash === authUser.pan_hash)
      if (!matches) return new NextResponse('Access denied to this claim', { status: 403 })
    }

    const url = new URL(req.url)
    const format = url.searchParams.get('format') || 'docx' // 'docx' or 'pdf'

    const resolver = new FormIResolver()
    const resolved = await resolver.resolve(claim.id)

    if (!resolved.fields || !resolved.fields.ClaimCode) {
      return new NextResponse('Claim not found', { status: 404 })
    }

    const payload = {
      ...(resolved.fields as any),
      ...(resolved.tables as any),
    }

    // Generate exact docx buffer from Form-I-Template.docx
    const docxBuffer = DocxGeneratorEngine.generate('Form-I-Template.docx', payload)
    const claimCode = String(resolved.fields.ClaimCode || claim.claim_code || id).replace(/[^a-zA-Z0-9_-]/g, '_')

    if (format === 'pdf') {
      try {
        const pdfBuffer = await PdfService.convertToPdf(docxBuffer)
        return new NextResponse(new Uint8Array(pdfBuffer), {
          headers: {
            'Content-Type': 'application/pdf',
            'Content-Disposition': `attachment; filename="Form-I_${claimCode}.pdf"`,
            'Cache-Control': 'no-cache, no-store, must-revalidate',
          },
        })
      } catch (pdfErr) {
        console.warn('PDF conversion failed, falling back to DOCX download:', pdfErr)
      }
    }

    return new NextResponse(new Uint8Array(docxBuffer), {
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'Content-Disposition': `attachment; filename="Form-I_${claimCode}.docx"`,
        'Cache-Control': 'no-cache, no-store, must-revalidate',
      },
    })
  } catch (error: any) {
    console.error('[Download Form-I] Error:', error)
    return new NextResponse(error.message || 'Server Error', { status: 500 })
  }
}
