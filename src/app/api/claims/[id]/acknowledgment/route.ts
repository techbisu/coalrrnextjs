import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { authorizeApi } from '@/core/authorization/middleware/authorize';
import { getCurrentCitizen } from '@/lib/citizen-auth';
import { ClaimAcknowledgmentPdfService, ClaimAcknowledgmentData } from '@/modules/claims/application/services/ClaimAcknowledgmentPdfService';
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService';
import { uploadFileUseCase } from '@/infrastructure/di/modules/file.di';
import { CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config';

type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, ctx: Ctx) {
  try {
    const { id } = await ctx.params;
    if (!id) {
      return new NextResponse('Claim ID is required', { status: 400 });
    }

    const url = new URL(req.url);
    const inline = url.searchParams.get('inline') === 'true';

    // 1. Dual-Auth: Check enterprise staff permission first
    const staffAuth = await authorizeApi(['claim.view', 'dashboard.view', 'project.view', '*']);
    let isAllowed = staffAuth.success;

    // 2. Fetch claim record
    const claim = await db.form_i_claim.findFirst({
      where: {
        OR: [
          { id },
          { claim_code: id },
        ],
      },
      include: {
        form_i_claim_plot: true,
      },
    });

    if (!claim) {
      return new NextResponse('Form-I Claim not found', { status: 404 });
    }

    // 3. Citizen claimant authorization fallback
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

        const claimPanHash = (claim.citizen_id_hash || '').toLowerCase().trim();
        const citizenId = (citizen.id || '').toLowerCase().trim();
        const citizenOwnerId = (citizen.owner_id || '').toLowerCase().trim();

        if (claimPanHash && allowedPanHashes.has(claimPanHash)) {
          isAllowed = true;
        } else if (claim.citizen_id && claim.citizen_id.toLowerCase().trim() === citizenId) {
          isAllowed = true;
        } else if (claim.owner_id && citizenOwnerId && claim.owner_id.toLowerCase().trim() === citizenOwnerId) {
          isAllowed = true;
        } else if (claim.entry_by && claim.entry_by.toLowerCase().trim() === citizenId) {
          isAllowed = true;
        }
      }
    }

    if (!isAllowed) {
      return new NextResponse('Unauthorized to access this claim acknowledgment', { status: 403 });
    }

    // 4. Resolve proposal and area details if proposal_id exists
    let projectName = 'ECL Land Acquisition Project';
    let areaName = 'Area Land & Revenue Office';
    if (claim.proposal_id) {
      try {
        const proposal = await db.acq_proposal.findUnique({
          where: { proposal_id: claim.proposal_id },
          include: { project: true, area: true },
        });
        if (proposal) {
          if (proposal.project?.projNm) projectName = proposal.project.projNm;
          if (proposal.area?.area_en) areaName = proposal.area.area_en;
        }
      } catch (err) {
        console.warn('[ClaimAcknowledgment] Non-fatal proposal resolve warning:', err);
      }
    }

    // 5. Construct payload
    const plots = (claim.form_i_claim_plot || []).map((p, idx) => ({
      slNo: idx + 1,
      mouza: claim.village_lgd || claim.district_lgd || 'Acquired Mouza',
      jlNo: '',
      khatianNo: p.khatian_no || 'Recorded',
      plotNo: p.plot_no || 'Recorded',
      shareAcres: Number(p.own_share_acres || 0),
      ownershipBasis: claim.ownership_source || 'RECORDED_OWNER',
      optedMonetary: Boolean(p.opted_monetary_in_lieu),
    }));

    const totalAcreage = plots.reduce((acc, p) => acc + Number(p.shareAcres || 0), 0) || Number(claim.own_share_acres || 0);

    const safeCode = (claim.claim_code || id).replace(/[^a-zA-Z0-9_-]/g, '_');
    const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';

    const payload: ClaimAcknowledgmentData = {
      claimId: claim.id,
      claimCode: claim.claim_code || id,
      acknowledgmentNumber: `ACK-${safeCode}`,
      submissionTimestamp: claim.submitted_at || claim.entry_ts || new Date(),
      status: claim.state || 'SUBMITTED',
      claimant: {
        name: claim.claimant_name || 'Citizen Landowner',
        fatherHusbandName: claim.entry_by || undefined,
        panMasked: claim.citizen_id_hash ? `•••• ${claim.citizen_id_hash.slice(-4)}` : undefined,
        mobileMasked: undefined,
        address: [claim.present_address, claim.district_lgd, claim.state_lgd].filter(Boolean).join(', '),
        bankName: claim.bank_name || undefined,
        bankBranch: claim.bank_branch || undefined,
        bankAccountMasked: claim.bank_account_number ? `••••••••${claim.bank_account_number.slice(-4)}` : undefined,
        bankIfsc: claim.bank_ifsc || undefined,
      },
      project: {
        projectName,
        areaName,
      },
      plots,
      totalShareAcres: totalAcreage,
      verificationUrl: `${appUrl}/citizen?claim=${safeCode}`,
    };

    // 6. Generate PDF via ClaimAcknowledgmentPdfService (uses Chromium with fallback)
    const pdfBuffer = await ClaimAcknowledgmentPdfService.generate(payload);

    // 7. Optional archive in file manager (non-fatal)
    try {
      await uploadFileUseCase.execute({
        buffer: pdfBuffer,
        originalName: `Claim_Acknowledgment_${safeCode}.pdf`,
        mimeType: 'application/pdf',
        sizeBytes: pdfBuffer.length,
        ownerId: claim.owner_id || claim.citizen_id || 'system',
        entityType: CHECKABLE_ENTITY_TYPES.FORM_I_CLAIM,
        entityId: claim.id,
        module: 'LAND_LOSER_CLAIM',
      });
    } catch (archiveErr) {
      console.warn('[ClaimAcknowledgment] Non-fatal file archive warning:', archiveErr);
    }

    return new NextResponse(new Uint8Array(pdfBuffer), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': inline ? 'inline' : `attachment; filename="Claim_Acknowledgment_${safeCode}.pdf"`,
        'Cache-Control': 'no-cache, no-store, must-revalidate',
      },
    });
  } catch (error: any) {
    console.error('[ClaimAcknowledgment] Error generating acknowledgment receipt:', error);
    return new NextResponse(error.message || 'Server error generating claim acknowledgment receipt', { status: 500 });
  }
}
