import { NextRequest, NextResponse } from 'next/server'
import { DocxGeneratorEngine, PdfService } from '@/lib/engines'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { getCurrentCitizen } from '@/lib/citizen-auth'
import { db } from '@/lib/db'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'
import { uploadFileUseCase, prepareFileDownloadUseCase } from '@/infrastructure/di/modules/file.di'
import { resolverRegistry } from '@/infrastructure/di/modules/document-engine.di'
import { Container } from '@/infrastructure/di/Container'
import { DOCUMENT_TEMPLATES, FORM_A_CONFIG } from '@/core/config/document-engine.config'
import { CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'

export async function GET(req: NextRequest) {
  try {
    const url = new URL(req.url)
    const poolId = url.searchParams.get('pool_id') || url.searchParams.get('id') || ''
    const contributionId = url.searchParams.get('contribution_id') || ''
    const format = (url.searchParams.get('format') || 'pdf').toLowerCase() // 'docx' or 'pdf'

    if (!poolId) {
      return new NextResponse('Missing required query parameter: pool_id', { status: 400 })
    }

    const citizen = await getCurrentCitizen().catch(() => null)
    let isAllowed = false
    let actorUser: { id: string; name?: string; roles?: string[]; permissions?: string[] } | null = null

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

        let citizenOwnerId = (citizen.owner_id || '').toLowerCase().trim()
        if (!citizenOwnerId && allowedPanHashes.size > 0) {
          try {
            const owner = await db.land_owner.findFirst({
              where: { pan_hash: { in: Array.from(allowedPanHashes) } },
              select: { owner_id: true },
            })
            if (owner?.owner_id) {
              citizenOwnerId = owner.owner_id.toLowerCase().trim()
            }
          } catch {}
        }

        const candidateHashMatch = Boolean(
          pool.nominee_pan_hash && allowedPanHashes.has(pool.nominee_pan_hash.toLowerCase().trim())
        )
        const candidateFallbackMatch = Boolean(
          pool.nominee_pan_last4 &&
          citizen.pan_last4 &&
          pool.nominee_pan_last4.toLowerCase() === citizen.pan_last4.toLowerCase() &&
          pool.nominee_name &&
          citizen.full_name &&
          pool.nominee_name.toLowerCase().trim() === citizen.full_name.toLowerCase().trim()
        )
        const isCandidate = candidateHashMatch || candidateFallbackMatch

        if (isCandidate) {
          isAllowed = true
        } else if (citizenOwnerId && pool.owner_id && citizenOwnerId === pool.owner_id.toLowerCase()) {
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

            isAllowed = matchedClaims.some((c) => {
              const cHash = (c.citizen_id_hash || '').toLowerCase()
              return (
                (cHash && allowedPanHashes.has(cHash)) ||
                (c.citizen_id && c.citizen_id.toLowerCase() === citizenId) ||
                (citizenOwnerId && c.owner_id && c.owner_id.toLowerCase() === citizenOwnerId)
              )
            })
          }

          // Also check contribution entries directly (entry_by, share_register owner)
          if (!isAllowed) {
            const citizenId = (citizen.id || '').toLowerCase()
            const poolContribs = pool.nominee_pool_contribution ?? []
            isAllowed = poolContribs.some((c) => {
              if (citizenId && c.entry_by && c.entry_by.toLowerCase() === citizenId) return true
              if (citizenOwnerId && c.share_register?.owner_id && c.share_register.owner_id.toLowerCase() === citizenOwnerId) return true
              if (c.share_register?.pan_hash && allowedPanHashes.has(c.share_register.pan_hash.toLowerCase().trim())) return true
              return false
            })
          }
        }

        // If targeting a specific contribution and requester is not candidate, ensure ownership of that contribution
        if (isAllowed && contributionId && !isCandidate) {
          const targetContrib = (pool.nominee_pool_contribution ?? []).find((c) => c.id === contributionId)
          if (targetContrib) {
            let ownsThisContrib = false
            const claimId = targetContrib.form_i_claim_id ?? targetContrib.share_register?.claim_id
            if (claimId) {
              const cl = await db.form_i_claim.findUnique({
                where: { id: claimId },
                select: { citizen_id_hash: true, citizen_id: true, owner_id: true },
              })
              if (cl) {
                const clHash = (cl.citizen_id_hash || '').toLowerCase()
                ownsThisContrib = Boolean(
                  (clHash && allowedPanHashes.has(clHash)) ||
                  (cl.citizen_id && cl.citizen_id.toLowerCase() === (citizen.id || '').toLowerCase()) ||
                  (citizenOwnerId && cl.owner_id && cl.owner_id.toLowerCase() === citizenOwnerId)
                )
              }
            }
            if (!ownsThisContrib) {
              const citizenId = (citizen.id || '').toLowerCase()
              if (targetContrib.entry_by && citizenId && targetContrib.entry_by.toLowerCase() === citizenId) {
                ownsThisContrib = true
              } else if (targetContrib.share_register?.owner_id && citizenOwnerId && targetContrib.share_register.owner_id.toLowerCase() === citizenOwnerId) {
                ownsThisContrib = true
              } else if (targetContrib.share_register?.pan_hash && allowedPanHashes.has(targetContrib.share_register.pan_hash.toLowerCase().trim())) {
                ownsThisContrib = true
              } else if ((pool.nominee_pool_contribution ?? []).length <= 1 && citizenOwnerId && pool.owner_id && pool.owner_id.toLowerCase() === citizenOwnerId) {
                ownsThisContrib = true
              }
            }
            if (!ownsThisContrib) {
              return new NextResponse('Unauthorized to download this landowner contribution Form-A deed', { status: 403 })
            }
          }
        }

        if (isAllowed) {
          actorUser = {
            id: citizen.id,
            name: citizen.full_name || 'Citizen',
            roles: ['citizen'],
            permissions: ['claim.view', 'document.view', 'document.download_docx'],
          }
        } else {
          return new NextResponse('Forbidden: you do not own this nomination Form-A', { status: 403 })
        }
      } else {
        return new NextResponse('Nomination pool not found', { status: 404 })
      }
    } else {
      // Employee / Staff authentication & authorization check
      const auth = await authorizeApi(['claim.view', 'employment.view', 'disbursement.view', 'dashboard.view', 'project.view', '*'])
      if (!auth.success) {
        return auth.response ?? new NextResponse('Unauthorized to download Form-A document', { status: 401 })
      }
      isAllowed = true
      actorUser = auth.user as any
    }

    if (!isAllowed) {
      return new NextResponse('Unauthorized to download Form-A document', { status: 401 })
    }

    const resolver = resolverRegistry.getResolver(DOCUMENT_TEMPLATES.FORM_A)
    const resolved = await resolver.resolve(poolId, { contribution_id: contributionId || undefined })

    if (!resolved.fields || resolved.fields.Status === FORM_A_CONFIG.notFoundStatus) {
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

    const contribSuffix = contributionId ? `_contrib-${contributionId.slice(0, 6)}` : ''
    let fileBuffer: Buffer = docxBuffer
    let mimeType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    let fileName = `Form-A_${nomineeName}_${safeCode}${contribSuffix}.docx`

    if (format === 'pdf') {
      try {
        fileBuffer = await PdfService.convertToPdf(docxBuffer)
        mimeType = 'application/pdf'
        fileName = `Form-A_${nomineeName}_${safeCode}${contribSuffix}.pdf`
      } catch (pdfErr) {
        console.warn(
          '[Form-A Download] PDF conversion failed, falling back to DOCX download:',
          pdfErr instanceof Error ? pdfErr.message : String(pdfErr)
        )
      }
    }

    // PII Read / Download Audit Logging (security.md)
    const roleScope = citizen
      ? 'CITIZEN'
      : actorUser?.roles?.length
        ? actorUser.roles.join(',')
        : 'STAFF'
    try {
      await Container.auditService.logCustomAction({
        activity: 'FORM_A_DOWNLOAD',
        action: 'FORM_A_DOWNLOAD',
        entityType: CHECKABLE_ENTITY_TYPES.NOMINEE_POOL,
        entityId: poolId,
        userId: actorUser?.id || 'system',
        ipAddress:
          req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
          req.headers.get('x-real-ip') ||
          undefined,
        userAgent: req.headers.get('user-agent') || undefined,
        metadata: {
          action: 'FORM_A_DOWNLOAD',
          entity_type: CHECKABLE_ENTITY_TYPES.NOMINEE_POOL,
          entity_id: poolId,
          contribution_id: contributionId || null,
          format,
          role_scope: roleScope,
        },
      })
    } catch (auditErr) {
      console.warn(
        '[Form-A Download] Non-fatal audit logging failure:',
        auditErr instanceof Error ? auditErr.message : String(auditErr)
      )
    }

    // Process through the Global File Service (Upload + Prepare for Watermarking & Auditing)
    // Tag generated drafts as GENERATED_FORM_A_DRAFT so they never pass Form-A completeness checks
    try {
      const uploadRes = await uploadFileUseCase.execute({
        buffer: fileBuffer,
        originalName: fileName,
        mimeType,
        sizeBytes: fileBuffer.length,
        ownerId: actorUser?.id || 'system',
        entityType: 'employment_nominee_pool',
        entityId: poolId,
        module: 'GENERATED_FORM_A_DRAFT',
        skipNotification: true,
      })

      if (uploadRes.isSuccess && uploadRes.value?.id) {
        const fileId = uploadRes.value.id
        const prepUser = {
          id: actorUser?.id || 'system',
          name: actorUser?.name || 'User',
          roles: actorUser?.roles || ['citizen'],
          permissions: actorUser?.permissions || ['claim.view', 'document.view', 'document.download_docx'],
        }

        const prepRes = await prepareFileDownloadUseCase.execute({
          fileId,
          user: prepUser,
          isPreview: false,
          forcePdf: format === 'pdf',
        })

        if (prepRes.isSuccess && prepRes.value?.buffer) {
          const prep = prepRes.value
          return new NextResponse(new Uint8Array(prep.buffer), {
            headers: {
              'Content-Type': prep.mimeType,
              'Content-Disposition': `attachment; filename="${prep.originalName}"`,
              'Cache-Control': 'no-cache, no-store, must-revalidate',
              'x-coalrr-file-id': fileId,
            },
          })
        }
      }
    } catch (fileServiceErr) {
      console.warn(
        '[Form-A Download] Global file service handling fallback to direct stream:',
        fileServiceErr instanceof Error ? fileServiceErr.message : String(fileServiceErr)
      )
    }

    // Direct stream fallback
    return new NextResponse(new Uint8Array(fileBuffer), {
      headers: {
        'Content-Type': mimeType,
        'Content-Disposition': `attachment; filename="${fileName}"`,
        'Cache-Control': 'no-cache, no-store, must-revalidate',
      },
    })
  } catch (error: any) {
    console.error('[Download Form-A] Error:', error instanceof Error ? error.message : String(error))
    return new NextResponse(error.message || 'Server Error generating Form-A', { status: 500 })
  }
}
