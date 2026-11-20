import { NextRequest, NextResponse } from 'next/server'
import { FormVIResolver } from '@/modules/document-engine/application/resolvers/FormVIResolver'
import { DocxGeneratorEngine, PdfService } from '@/lib/engines'
import { uploadFileUseCase } from '@/infrastructure/di/modules/file.di'
import { MODULE_CODES, CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { getCurrentCitizen } from '@/lib/citizen-auth'
import { db } from '@/lib/db'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'

export async function GET(req: NextRequest) {
  try {
    const url = new URL(req.url)
    const targetId = url.searchParams.get('pool_id') || url.searchParams.get('application_id') || url.searchParams.get('id') || ''
    const format = (url.searchParams.get('format') || 'docx').toLowerCase()
    const inline = url.searchParams.get('inline') === 'true'

    if (!targetId) {
      return new NextResponse('Missing required query parameter: pool_id or application_id', { status: 400 })
    }

    // 1. Dual-Auth Check: First check enterprise staff authorization
    const auth = await authorizeApi(['employment.view', 'employment.apply', 'employment.approve', '*'])
    let isAllowed = auth.success

    // 2. Fetch application and pool context for authorization inspection
    let app: any = await db.application.findFirst({
      where: {
        OR: [
          { application_id: targetId },
          { application_code: targetId },
          { pool_id: targetId },
        ],
      },
      include: {
        nominee_pool: {
          include: {
            nominee_pool_contribution: {
              include: { share_register: true },
            },
          },
        },
      },
    })
    let pool: any = app?.nominee_pool || null

    if (!pool) {
      pool = await db.employment_nominee_pool.findFirst({
        where: {
          OR: [
            { pool_id: targetId },
            { nominee_pan_hash: targetId },
            { nominee_name: targetId },
          ],
        },
        include: {
          nominee_pool_contribution: {
            include: { share_register: true },
          },
          application: {
            take: 1,
            orderBy: { entry_ts: 'desc' },
          },
        },
      })
      if (pool?.application?.[0] && !app) {
        app = pool.application[0]
      }
    }

    // 3. Fallback to citizen authentication & verification
    if (!isAllowed) {
      const citizen = await getCurrentCitizen().catch(() => null)
      if (citizen && (app || pool)) {
        const allowedPanHashes = new Set<string>()
        if (citizen.pan_hash) allowedPanHashes.add(citizen.pan_hash.toLowerCase().trim())
        if (citizen.pan_number) {
          const canonical = IdentityCryptoService.hashPAN(citizen.pan_number)?.toLowerCase()
          if (canonical) allowedPanHashes.add(canonical)
          allowedPanHashes.add(citizen.pan_number.toLowerCase().trim())
        }

        const candidatePanHash = (app?.nominee_pan_hash || pool?.nominee_pan_hash || '').toLowerCase().trim()
        const candidateOwnerId = (app?.nominee_owner_id || pool?.owner_id || '').toLowerCase().trim()
        const citizenId = (citizen.id || '').toLowerCase().trim()
        const citizenOwnerId = (citizen.owner_id || '').toLowerCase().trim()

        if (candidatePanHash && allowedPanHashes.has(candidatePanHash)) {
          isAllowed = true
        } else if (citizenOwnerId && candidateOwnerId && citizenOwnerId === candidateOwnerId) {
          isAllowed = true
        } else {
          // Check if citizen is a contributing landowner in the nomination pool
          const contribClaimIds = (pool?.nominee_pool_contribution ?? [])
            .map((c: any) => c.form_i_claim_id ?? c.share_register?.claim_id)
            .filter(Boolean) as string[]

          if (contribClaimIds.length > 0) {
            const matchedClaims = await db.form_i_claim.findMany({
              where: { id: { in: contribClaimIds } },
              select: { citizen_id_hash: true, citizen_id: true, owner_id: true },
            })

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

    if (!isAllowed) {
      return new NextResponse('Unauthorized to download Form-VI document', { status: 401 })
    }

    if (!app && !pool) {
      return new NextResponse('Nominee employment application not found for Form-VI generation', { status: 404 })
    }

    // 4. Resolve document fields
    const resolver = new FormVIResolver()
    const resolved = await resolver.resolve(targetId)

    if (!resolved.fields || resolved.fields.Status === 'NOT_FOUND') {
      return new NextResponse('Nominee employment application data not found for Form-VI generation', { status: 404 })
    }

    const payload = {
      ...(resolved.fields as any),
      ...(resolved.tables as any),
    }

    // 5. Generate document and convert strictly to immutable PDF (Statutory Anti-Tampering Rule)
    const docxBuffer = DocxGeneratorEngine.generate('Form-VI-Template.docx', payload)

    const nomineeName = String(resolved.fields.NomineeName || 'Nominee')
      .replace(/[^a-zA-Z0-9_-]/g, '_')
    const safeCode = String(resolved.fields.ApplicationCode || targetId)
      .replace(/[^a-zA-Z0-9_-]/g, '_')

    // 6. Deliver strictly as PDF (Statutory requirement: no editable DOCX downloads allowed)
    let pdfBuffer: Buffer
    try {
      pdfBuffer = await PdfService.convertToPdf(docxBuffer)
    } catch (pdfErr: any) {
      console.error('[Download Form-VI] PDF conversion error:', pdfErr?.message || pdfErr)
      return new NextResponse('Failed to render statutory Form-VI PDF document. Please contact system administrator.', { status: 500 })
    }

    // 7. Persist generated PDF artifact in File Management Service (file_record + file_attachment)
    try {
      await uploadFileUseCase.execute({
        buffer: pdfBuffer,
        originalName: `Form-VI_${nomineeName}_${safeCode}.pdf`,
        mimeType: 'application/pdf',
        sizeBytes: pdfBuffer.length,
        ownerId: app?.nominee_owner_id || pool?.owner_id || 'system',
        entityType: app ? CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION : CHECKABLE_ENTITY_TYPES.NOMINEE_POOL,
        entityId: app?.application_id || pool?.pool_id,
        module: MODULE_CODES.EMPLOYMENT_APP,
      })
    } catch (uploadErr) {
      console.warn('[Download Form-VI] File manager attachment non-fatal warning:', uploadErr)
    }

    return new NextResponse(new Uint8Array(pdfBuffer), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': inline ? 'inline' : `attachment; filename="Form-VI_${nomineeName}_${safeCode}.pdf"`,
        'Cache-Control': 'no-cache, no-store, must-revalidate',
      },
    })
  } catch (error: any) {
    console.error('[Download Form-VI] Error:', error?.message || error)
    return new NextResponse('Server Error generating Form-VI', { status: 500 })
  }
}

