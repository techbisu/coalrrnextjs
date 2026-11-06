import { NextRequest, NextResponse } from 'next/server'
import { FormAResolver } from '@/modules/document-engine/application/resolvers/FormAResolver'
import { DocxGeneratorEngine, PdfService } from '@/lib/engines'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { getCurrentCitizen } from '@/lib/citizen-auth'
import { db } from '@/lib/db'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'

export async function GET(req: NextRequest) {
  try {
    const url = new URL(req.url)
    const poolId = url.searchParams.get('pool_id') || url.searchParams.get('id') || ''
    const format = (url.searchParams.get('format') || 'docx').toLowerCase() // 'docx' or 'pdf'

    if (!poolId) {
      return new NextResponse('Missing required query parameter: pool_id', { status: 400 })
    }

    const auth = await authorizeApi(['claim.view', 'dashboard.view', 'project.view', '*'])
    let isAllowed = auth.success

    if (!isAllowed) {
      const citizen = await getCurrentCitizen().catch(() => null)
      if (citizen) {
        const pool = await db.employment_nominee_pool.findUnique({
          where: { pool_id: poolId },
          include: {
            nominee_pool_contribution: {
              include: { share_register: true },
            },
          },
        })

        if (pool) {
          const allowedPanHashes = new Set<string>()
          if (citizen.pan_hash) allowedPanHashes.add(citizen.pan_hash.toLowerCase().trim())
          if (citizen.pan_number) {
            const canonical = IdentityCryptoService.hashPAN(citizen.pan_number)?.toLowerCase()
            if (canonical) allowedPanHashes.add(canonical)
            allowedPanHashes.add(citizen.pan_number.toLowerCase().trim())
          }

          if (pool.nominee_pan_hash && allowedPanHashes.has(pool.nominee_pan_hash.toLowerCase().trim())) {
            isAllowed = true
          } else if (citizen.owner_id && pool.owner_id && citizen.owner_id.toLowerCase() === pool.owner_id.toLowerCase()) {
            isAllowed = true
          } else {
            const contribClaimIds = (pool.nominee_pool_contribution ?? [])
              .map((c) => c.form_i_claim_id ?? c.share_register?.claim_id)
              .filter(Boolean) as string[]

            if (contribClaimIds.length > 0) {
              const matchedClaims = await db.form_i_claim.findMany({
                where: { id: { in: contribClaimIds } },
                select: { citizen_id_hash: true, citizen_id: true, owner_id: true },
              })
              const citizenId = (citizen.id || '').toLowerCase()
              const citizenOwnerId = (citizen.owner_id || '').toLowerCase()

              isAllowed = matchedClaims.some((c) => {
                const cHash = (c.citizen_id_hash || '').toLowerCase()
                return (
                  (cHash && allowedPanHashes.has(cHash)) ||
                  (c.citizen_id && c.citizen_id.toLowerCase() === citizenId) ||
                  (citizenOwnerId && c.owner_id && c.owner_id.toLowerCase() === citizenOwnerId)
                )
              })
            }
          }
        }
      }
    }

    if (!isAllowed) {
      return new NextResponse('Unauthorized to download Form-A document', { status: 401 })
    }

    const resolver = new FormAResolver()
    const resolved = await resolver.resolve(poolId)

    if (!resolved.fields || resolved.fields.Status === 'NOT_FOUND') {
      return new NextResponse('Nomination pool record not found for Form-A generation', { status: 404 })
    }

    const payload = {
      ...(resolved.fields as any),
      ...(resolved.tables as any),
    }

    // Generate exact docx buffer from Form-A-Template.docx
    const docxBuffer = DocxGeneratorEngine.generate('Form-A-Template.docx', payload)
    
    const nomineeName = String(resolved.fields.NomineeName || 'Nominee')
      .replace(/[^a-zA-Z0-9_-]/g, '_')
    const safeCode = String(resolved.fields.ApplicationCode || poolId)
      .replace(/[^a-zA-Z0-9_-]/g, '_')

    if (format === 'pdf') {
      try {
        const pdfBuffer = await PdfService.convertToPdf(docxBuffer)
        return new NextResponse(new Uint8Array(pdfBuffer), {
          headers: {
            'Content-Type': 'application/pdf',
            'Content-Disposition': `attachment; filename="Form-A_${nomineeName}_${safeCode}.pdf"`,
            'Cache-Control': 'no-cache, no-store, must-revalidate',
          },
        })
      } catch (pdfErr) {
        console.warn('[Form-A Download] PDF conversion failed, falling back to DOCX download:', pdfErr)
      }
    }

    return new NextResponse(new Uint8Array(docxBuffer), {
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'Content-Disposition': `attachment; filename="Form-A_${nomineeName}_${safeCode}.docx"`,
        'Cache-Control': 'no-cache, no-store, must-revalidate',
      },
    })
  } catch (error: any) {
    console.error('[Download Form-A] Error:', error)
    return new NextResponse(error.message || 'Server Error generating Form-A', { status: 500 })
  }
}
