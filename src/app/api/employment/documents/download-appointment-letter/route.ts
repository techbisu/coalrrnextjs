import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { authorizeApi } from '@/core/authorization/middleware/authorize';
import { getCurrentCitizen } from '@/lib/citizen-auth';
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService';
import { uploadFileUseCase } from '@/infrastructure/di/modules/file.di';
import { CHECKABLE_ENTITY_TYPES, MODULE_CODES } from '@/core/config/module-codes.config';
import { AppointmentLetterPdfService, AppointmentLetterData } from '@/modules/employment/application/services/AppointmentLetterPdfService';

export async function GET(req: NextRequest) {
  try {
    const url = new URL(req.url);
    const targetId = url.searchParams.get('application_id') || url.searchParams.get('id') || url.searchParams.get('pool_id') || '';
    const inline = url.searchParams.get('inline') === 'true';

    if (!targetId) {
      return new NextResponse('Missing required query parameter: application_id or id', { status: 400 });
    }

    // 1. Dual-Auth: Check enterprise staff permission first
    const staffAuth = await authorizeApi(['employment.view', 'employment.appoint', 'claim.view', 'dashboard.view', '*']);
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

    if (!pool && !app) {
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

      if (pool?.application?.[0]) {
        app = pool.application[0];
      }
    }

    if (!app) {
      return new NextResponse('Employment application not found', { status: 404 });
    }

    // 3. Citizen candidate / landowner authorization verification if not staff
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

        const candidatePanHash = (app.nominee_pan_hash || pool?.nominee_pan_hash || '').toLowerCase().trim();
        const candidateOwnerId = (app.nominee_owner_id || pool?.owner_id || '').toLowerCase().trim();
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
      return new NextResponse('Unauthorized to download appointment order', { status: 403 });
    }

    // 4. Verify candidate is appointed
    const isAppointed = app.state === 'APPOINTED' || app.job_serial_code != null;
    if (!isAppointed) {
      return new NextResponse('Application is not yet appointed', { status: 400 });
    }

    // 5. Construct Appointment Letter Payload
    const jobSerialCode = app.job_serial_code ||
      (app.job_serial_no ? `JOB/${app.proj_cd}/${String(app.job_serial_no).padStart(4, '0')}` : `JOB/${app.proj_cd}/APPOINTED`);
    const safeSerial = jobSerialCode.replace(/[^a-zA-Z0-9_-]/g, '_');

    const appointmentData = (app.appointment_data as any) || {};
    const postTitle = appointmentData.post_title || 'General Mazdoor (Cat-I)';
    const unitCd = appointmentData.unit_cd || app.proj_cd || 'UNIT-01';
    const joiningDate = appointmentData.joining_date || 'Within 30 days of issuance';

    const formVData = (app.form_v_data as any) || {};
    const candidateName = app.nominee_name || formVData.nominee_name || 'Nominee Candidate';

    let dobStr = '';
    const rawDob = formVData.nominee_dob || app.nominee_dob;
    if (rawDob) {
      const d = new Date(rawDob);
      if (!isNaN(d.getTime())) {
        dobStr = d.toLocaleDateString('en-IN', { day: '2-digit', month: '2-digit', year: 'numeric' });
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

    const totalPooledAcreage = Number(pool?.pooled_acreage || app.pooled_acreage || 0) ||
      contributions.reduce((acc, c) => acc + Number(c.share_acres || 0), 0);

    const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';

    const payload: AppointmentLetterData = {
      applicationId: app.application_id,
      applicationCode: app.application_code || targetId,
      jobSerialCode,
      jobSerialNo: app.job_serial_no || undefined,
      issueDate: app.updt_ts ? new Date(Number(app.updt_ts) * 1000) : new Date(),
      candidate: {
        name: candidateName,
        fatherGuardianName: formVData.nominee_father_name || undefined,
        dob: dobStr || undefined,
        gender: app.nominee_gender || formVData.nominee_gender || 'M',
        category: app.nominee_category || formVData.nominee_category || 'General',
        panMasked: app.nominee_pan_hash || pool?.nominee_pan_hash ? `•••• ${(app.nominee_pan_hash || pool?.nominee_pan_hash).slice(-4)}` : undefined,
        phoneMasked: app.nominee_phone || formVData.nominee_phone || undefined,
        address: app.nominee_address || formVData.nominee_address || undefined,
        education: app.nominee_education || formVData.nominee_education || undefined,
      },
      appointment: {
        postTitle,
        unitCd,
        joiningDate,
        appointedBy: appointmentData.appointed_by || app.updt_by || undefined,
        appointedDate: appointmentData.appointed_date || undefined,
      },
      pooling: {
        projectName: app.project?.projNm || pool?.project?.projNm || 'ECL Colliery Project',
        projCd: app.proj_cd || pool?.proj_cd,
        areaName: 'Area Land & Revenue Office',
        totalPooledAcreage,
      },
      contributingPlots,
      verificationUrl: `${appUrl}/citizen?app=${encodeURIComponent(app.application_code || targetId)}&serial=${encodeURIComponent(jobSerialCode)}`,
    };

    // 6. Generate PDF via AppointmentLetterPdfService
    const pdfBuffer = await AppointmentLetterPdfService.generate(payload);

    // 7. Persist generated PDF artifact in File Management Service
    try {
      await uploadFileUseCase.execute({
        buffer: pdfBuffer,
        originalName: `Appointment_Order_${safeSerial}.pdf`,
        mimeType: 'application/pdf',
        sizeBytes: pdfBuffer.length,
        ownerId: app.nominee_owner_id || pool?.owner_id || 'system',
        entityType: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
        entityId: app.application_id,
        module: MODULE_CODES.EMPLOYMENT_APP,
      });
    } catch (archiveErr) {
      console.warn('[AppointmentLetter] Non-fatal file archive warning:', archiveErr);
    }

    return new NextResponse(new Uint8Array(pdfBuffer), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': inline ? 'inline' : `attachment; filename="Appointment_Order_${safeSerial}.pdf"`,
        'Cache-Control': 'no-cache, no-store, must-revalidate',
      },
    });
  } catch (error: any) {
    console.error('[AppointmentLetter] Error generating appointment order:', error);
    return new NextResponse(error.message || 'Server error generating appointment order', { status: 500 });
  }
}
