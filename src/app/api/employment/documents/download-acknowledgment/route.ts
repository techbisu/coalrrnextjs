import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { authorizeApi } from '@/core/authorization/middleware/authorize';
import { getCurrentCitizen } from '@/lib/citizen-auth';
import { NomineeAcknowledgmentPdfService, NomineeAcknowledgmentData } from '@/modules/employment/application/services/NomineeAcknowledgmentPdfService';
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService';
import { uploadFileUseCase } from '@/infrastructure/di/modules/file.di';
import { CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config';
import { employmentConfig } from '@/core/config/employment.config';

export async function GET(req: NextRequest) {
  try {
    const url = new URL(req.url);
    const targetId = url.searchParams.get('application_id') || url.searchParams.get('pool_id') || url.searchParams.get('id') || '';
    const inline = url.searchParams.get('inline') === 'true';

    if (!targetId) {
      return new NextResponse('Missing required query parameter: application_id or pool_id', { status: 400 });
    }

    // 1. Dual-Auth: Check enterprise staff permission first
    const staffAuth = await authorizeApi(['employment.view', 'employment.apply', 'employment.approve', '*']);
    let isAllowed = staffAuth.success;

    // 2. Fetch application and pool context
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
            land_owner: true,
          },
        },
        project: true,
      },
    });

    let pool: any = app?.nominee_pool || null;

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
          land_owner: true,
          application: {
            take: 1,
            orderBy: { entry_ts: 'desc' },
          },
          project: true,
        },
      });

      if (pool?.application?.[0] && !app) {
        app = pool.application[0];
      }
    }

    if (!app && !pool) {
      return new NextResponse('Nominee employment application or pool not found', { status: 404 });
    }

    // 3. Citizen candidate / landowner authorization verification
    if (!isAllowed) {
      const citizen = await getCurrentCitizen().catch(() => null);
      if (citizen) {
        const allowedPanHashes = new Set<string>();
        if (citizen.pan_hash) allowedPanHashes.add(citizen.pan_hash.toLowerCase().trim());
        if (citizen.pan_number) {
          const canonical = IdentityCryptoService.hashPAN(citizen.pan_number)?.toLowerCase();
          if (canonical) allowedPanHashes.add(canonical);
          allowedPanHashes.add(citizen.pan_number.toLowerCase().trim());
        }

        const candidatePanHash = (app?.nominee_pan_hash || pool?.nominee_pan_hash || '').toLowerCase().trim();
        const candidateOwnerId = (app?.nominee_owner_id || pool?.owner_id || '').toLowerCase().trim();
        const citizenId = (citizen.id || '').toLowerCase().trim();
        const citizenOwnerId = (citizen.owner_id || '').toLowerCase().trim();

        if (candidatePanHash && allowedPanHashes.has(candidatePanHash)) {
          isAllowed = true;
        } else if (citizenOwnerId && candidateOwnerId && citizenOwnerId === candidateOwnerId) {
          isAllowed = true;
        } else {
          // Check contributing landowner in nominee pool
          const contribClaimIds = (pool?.nominee_pool_contribution ?? [])
            .map((c: any) => c.form_i_claim_id ?? c.share_register?.claim_id)
            .filter(Boolean) as string[];

          if (contribClaimIds.length > 0) {
            const matchedClaims = await db.form_i_claim.findMany({
              where: { id: { in: contribClaimIds } },
              select: { citizen_id_hash: true, citizen_id: true, owner_id: true },
            });

            isAllowed = matchedClaims.some((c) => {
              const cHash = (c.citizen_id_hash || '').toLowerCase();
              return (
                (cHash && allowedPanHashes.has(cHash)) ||
                (c.citizen_id && c.citizen_id.toLowerCase() === citizenId) ||
                (citizenOwnerId && c.owner_id && c.owner_id.toLowerCase() === citizenOwnerId)
              );
            });
          }
        }
      }
    }

    if (!isAllowed) {
      return new NextResponse('Unauthorized to download nominee acknowledgment', { status: 403 });
    }

    // 4. Construct payload
    const formVData = (app?.form_v_data as any) || {};
    const candidateName = app?.nominee_name || pool?.nominee_name || formVData.nominee_name || 'Nominee Candidate';
    const appCode = app?.application_code || (pool ? `POOL-${pool.pool_id.slice(0, 8).toUpperCase()}` : targetId);
    const safeCode = appCode.replace(/[^a-zA-Z0-9_-]/g, '_');
    const safeNominee = candidateName.replace(/[^a-zA-Z0-9_-]/g, '_');

    let dobStr = '';
    let ageYears: number | undefined;
    let ageMonths: number | undefined;
    const rawDob = formVData.nominee_dob || app?.nominee_dob;
    if (rawDob) {
      const d = new Date(rawDob);
      if (!isNaN(d.getTime())) {
        dobStr = d.toLocaleDateString('en-IN', { day: '2-digit', month: '2-digit', year: 'numeric' });
        const now = new Date();
        let years = now.getFullYear() - d.getFullYear();
        let months = now.getMonth() - d.getMonth();
        if (months < 0) {
          years--;
          months += 12;
        }
        ageYears = Math.max(0, years);
        ageMonths = Math.max(0, months);
      }
    }

    const contributions: any[] = pool?.nominee_pool_contribution || [];
    const contributingPlots = contributions.map((c, idx) => ({
      slNo: idx + 1,
      landownerName: pool?.land_owner?.full_name || pool?.landowner_name || 'Contributing Landowner',
      mouza: c.share_register?.mouza || 'Acquisition Mouza',
      khatianPlot: c.share_register ? `Plot ${c.share_register.plot_id}` : undefined,
      contributedAcres: Number(c.share_acres || 0),
      shareRegisterRef: c.share_reg_id,
    }));

    const totalPooledAcreage = Number(pool?.pooled_acreage || app?.pooled_acreage || 0) ||
      contributions.reduce((acc, c) => acc + Number(c.share_acres || 0), 0);

    const relativeInEcl = Boolean(formVData.has_close_relative_in_ecl || (app?.form_vi_data as any)?.has_close_relative_in_ecl);
    const relativeDetails = formVData.relative_name
      ? `${formVData.relative_name} (${formVData.relative_designation || 'Staff'}, ${formVData.relative_mine || 'ECL'})`
      : undefined;

    const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';

    const payload: NomineeAcknowledgmentData = {
      applicationId: app?.application_id || pool?.pool_id || targetId,
      applicationCode: appCode,
      poolId: pool?.pool_id || app?.pool_id || '',
      acknowledgmentNumber: `ACK-${safeCode}`,
      submissionTimestamp: app?.entry_ts ? new Date(Number(app.entry_ts) * 1000) : new Date(),
      status: app?.state || pool?.status || 'SUBMITTED',
      candidate: {
        name: candidateName,
        fatherGuardianName: formVData.nominee_father_name || undefined,
        dob: dobStr || undefined,
        calculatedAgeYears: ageYears,
        calculatedAgeMonths: ageMonths,
        gender: app?.nominee_gender || formVData.nominee_gender || 'M',
        category: app?.nominee_category || formVData.nominee_category || 'General',
        panMasked: app?.nominee_pan_hash || pool?.nominee_pan_hash ? `•••• ${(app?.nominee_pan_hash || pool?.nominee_pan_hash).slice(-4)}` : undefined,
        phoneMasked: app?.nominee_phone || formVData.nominee_phone || undefined,
        address: app?.nominee_address || formVData.nominee_address || undefined,
        education: app?.nominee_education || formVData.nominee_education || undefined,
      },
      pooling: {
        projectName: app?.project?.projNm || pool?.project?.projNm || 'ECL Colliery Project',
        projCd: app?.proj_cd || pool?.proj_cd,
        areaName: 'Area Land & Revenue Office',
        primaryLandownerName: pool?.land_owner?.full_name || pool?.landowner_name || 'Landowner / PAF Head',
        relationshipWithLandloser: pool?.relationship_with_landloser || undefined,
        totalPooledAcreage,
        quotaThresholdMet: Boolean(pool?.threshold_met || totalPooledAcreage >= employmentConfig.minPoolAcreage),
      },
      contributingPlots,
      relativeDeclaration: {
        hasRelativeInECL: relativeInEcl,
        relativeDetails,
      },
      verificationUrl: `${appUrl}/citizen?app=${safeCode}`,
    };

    // 5. Generate PDF via NomineeAcknowledgmentPdfService (uses Chromium with fallback)
    const pdfBuffer = await NomineeAcknowledgmentPdfService.generate(payload);

    // 6. Optional file archive
    try {
      await uploadFileUseCase.execute({
        buffer: pdfBuffer,
        originalName: `Nomination_Acknowledgment_${safeNominee}_${safeCode}.pdf`,
        mimeType: 'application/pdf',
        sizeBytes: pdfBuffer.length,
        ownerId: app?.nominee_owner_id || pool?.owner_id || 'system',
        entityType: app ? CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION : CHECKABLE_ENTITY_TYPES.NOMINEE_POOL,
        entityId: app?.application_id || pool?.pool_id,
        module: 'EMPLOYMENT_APPLICATION',
      });
    } catch (archiveErr) {
      console.warn('[NomineeAcknowledgment] Non-fatal file archive warning:', archiveErr);
    }

    return new NextResponse(new Uint8Array(pdfBuffer), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': inline ? 'inline' : `attachment; filename="Nomination_Acknowledgment_${safeNominee}_${safeCode}.pdf"`,
        'Cache-Control': 'no-cache, no-store, must-revalidate',
      },
    });
  } catch (error: any) {
    console.error('[NomineeAcknowledgment] Error generating acknowledgment slip:', error);
    return new NextResponse(error.message || 'Server error generating nomination acknowledgment slip', { status: 500 });
  }
}
