import { UserScopeService } from "@/core/authorization/services/UserScopeService";
import { db } from "@/lib/db";
import { IClaimRepository } from "@/modules/land-acquisition/interfaces/IClaimRepository";
import { createHash, randomUUID } from "crypto";
import { IdentityCryptoService } from "@/core/security/IdentityCryptoService";
import { CHECKABLE_ENTITY_TYPES } from "@/core/config/module-codes.config";

export class PrismaClaimRepository implements IClaimRepository {
  async findAll(): Promise<any[]> {
    // Schema-honest: form_i_claim has no back-relation to contributions.
    // Fetch contributions separately and attach by form_i_claim_id ?? share_register.claim_id.
    const claims = await db.form_i_claim.findMany({
      include: {
        form_i_claim_plot: true,
      },
      orderBy: { entry_ts: "desc" },
    });

    const claimIds = claims.map((c) => c.id);
    const shareRegIds = [...new Set(claims.map((c) => c.share_reg_id).filter(Boolean))] as string[];
    const contribs = claimIds.length
      ? await db.employment_nominee_pool_contribution.findMany({
          where: {
            OR: [
              { form_i_claim_id: { in: claimIds } },
              ...(shareRegIds.length ? [{ share_reg_id: { in: shareRegIds } } as const] : []),
            ],
          },
          include: { share_register: true },
        })
      : [];
    const contribsByClaim = new Map<string, any[]>();
    for (const cb of contribs) {
      for (const key of [cb.form_i_claim_id, cb.share_register?.claim_id].filter(Boolean) as string[]) {
        const arr = contribsByClaim.get(key) ?? [];
        arr.push(cb);
        contribsByClaim.set(key, arr);
      }
    }
    const claimsWithContribs = claims.map((c) => ({
      ...c,
      nominee_pool_contribution: contribsByClaim.get(c.id) ?? [],
    }));

    const owners = await db.land_owner.findMany();
    const ownerMap = new Map(owners.map((o: any) => [o.pan_hash?.trim(), o]));

    const accounts = await db.account.findMany({
      select: {
        id: true,
        owner_id: true,
        pan_hash: true,
        full_name: true,
        pan_number_enc: true,
        date_of_birth: true,
        father_husband_name: true,
        gender: true,
        mobile_number_enc: true,
      },
    });

    const accountById = new Map<string, any>();
    const accountByOwnerId = new Map<string, any>();
    const accountByPanHash = new Map<string, any>();
    const accountByLegacyHash = new Map<string, any>();
    const decryptedPanMap = new Map<string, string>();

    for (const a of accounts) {
      if (a.id) accountById.set(a.id.toLowerCase().trim(), a);
      if (a.owner_id) accountByOwnerId.set(a.owner_id.toLowerCase().trim(), a);
      if (a.pan_hash) accountByPanHash.set(a.pan_hash.toLowerCase().trim(), a);

      if (a.pan_number_enc) {
        try {
          const plainPan = IdentityCryptoService.decrypt(a.pan_number_enc);
          if (plainPan) {
            const cleanPan = plainPan.trim().toUpperCase();
            decryptedPanMap.set(a.id, cleanPan);
            const legHash = createHash("sha256").update(`PAN:${cleanPan}`).digest("hex").slice(0, 16).toLowerCase();
            accountByLegacyHash.set(legHash, a);
          }
        } catch {}
      }
    }

    const attachments = await db.file_attachment.findMany({
      where: {
        OR: [
          { entity_type: { in: [CHECKABLE_ENTITY_TYPES.FORM_I_CLAIM, "form_i_claim", "FORM_I_CLAIM"] } },
          { module: "LAND_LOSER_PHOTO" },
          { module: { contains: "PHOTO", mode: "insensitive" } },
        ],
      },
    });

    const signedAttachmentMap = new Map<string, string>();
    const disputeAttachmentMap = new Map<string, string>();
    const photoAttachmentMap = new Map<string, string>();
    for (const a of attachments) {
      if (a.module && a.module.toUpperCase().includes("SIGNED_FORM_I")) {
        signedAttachmentMap.set(a.entity_id, a.file_id);
      }
      if (a.module && (a.module === "DISPUTE_LEGAL_DOC" || a.module.toUpperCase().includes("DISPUTE"))) {
        disputeAttachmentMap.set(a.entity_id, a.file_id);
      }
      if (a.module && (a.module === "LAND_LOSER_PHOTO" || a.module.toUpperCase().includes("PHOTO"))) {
        photoAttachmentMap.set(a.entity_id, a.file_id);
      }
    }

    return claimsWithContribs.map((c) => {
      const owner: any = ownerMap.get(c.citizen_id_hash?.trim());
      let acc: any = null;
      if (c.citizen_id) acc = accountById.get(String(c.citizen_id).toLowerCase().trim());
      if (!acc && c.owner_id) acc = accountByOwnerId.get(String(c.owner_id).toLowerCase().trim());
      if (!acc && c.citizen_id_hash) {
        const h = String(c.citizen_id_hash).toLowerCase().trim();
        acc = accountByPanHash.get(h) || accountByLegacyHash.get(h);
      }
      if (!acc && (c as any).meta) {
        try {
          const metaObj = typeof (c as any).meta === "string" ? JSON.parse((c as any).meta) : (c as any).meta;
          if (metaObj?.pan_hash) acc = accountByPanHash.get(String(metaObj.pan_hash).toLowerCase().trim());
          if (!acc && metaObj?.legacy_pan_hash) acc = accountByLegacyHash.get(String(metaObj.legacy_pan_hash).toLowerCase().trim());
          if (!acc && metaObj?.pan) {
            const stdH = IdentityCryptoService.hashPAN(metaObj.pan)?.toLowerCase();
            if (stdH) acc = accountByPanHash.get(stdH);
          }
        } catch {}
      }

      const rawState = (c as any).state;
      const rawStatus = (c as any).status;
      const rawEcl = (c as any).ecl_approval_status;
      const normalizedApproved =
        rawState === "TitleCleared" ||
        rawState === "CLEAR" ||
        rawStatus === "TitleCleared" ||
        rawStatus === "CLEAR" ||
        rawEcl === "TitleCleared" ||
        rawEcl === "CLEAR";

      const normalizedPlots = (c.form_i_claim_plot || []).map((p: any) => ({
        ...p,
        title_approval_status: p.title_approval_status === "CLEAR" ? "APPROVED" : p.title_approval_status,
          opted_monetary_in_lieu_of_employment:
          p.opted_monetary_in_lieu_of_employment ?? p.opted_monetary_in_lieu ?? false,
      }));

      const plainPan = (acc ? decryptedPanMap.get(acc.id) : null) || null;
      let metaEpic: string | null = null;
      if ((c as any).meta) {
        try {
          const metaObj = typeof (c as any).meta === "string" ? JSON.parse((c as any).meta) : (c as any).meta;
          metaEpic = metaObj?.epic_no || metaObj?.epicNo || metaObj?.EpicNumber || null;
        } catch {}
      }
      const plainEpic =
        ((c as any).epic_no_enc ? IdentityCryptoService.decrypt((c as any).epic_no_enc) : null) ||
        ((owner as any)?.epic_no_enc ? IdentityCryptoService.decrypt((owner as any).epic_no_enc) : null) ||
        (c as any).epic_no ||
        (owner as any)?.epic_no ||
        metaEpic ||
        null;
      const maskedEpic = plainEpic ? IdentityCryptoService.mask(plainEpic, 'EPIC') : null;
      return {
        ...c,
        epic_no: plainEpic,
        epic_no_masked: maskedEpic,
        state: normalizedApproved ? "APPROVED" : (c.state || null),
        status: normalizedApproved ? "APPROVED" : ((c as any).status || null),
        ecl_approval_status: normalizedApproved ? "APPROVED" : (c.ecl_approval_status || null),
        form_i_claim_plot: normalizedPlots,
        plots: normalizedPlots,
        citizen_id: c.citizen_id || acc?.id || null,
        owner_id: c.owner_id || acc?.owner_id || null,
        pan_number: plainPan,
        claimant_name: acc?.full_name || owner?.full_name || (c as any).claimant_name || null,
        father_husband_name: acc?.father_husband_name || (owner as any)?.father_husband_name || (c as any).father_husband_name || null,
        gender: acc?.gender || (owner as any)?.gender || (c as any).gender || null,
        date_of_birth: acc?.date_of_birth || (owner as any)?.date_of_birth || (c as any).date_of_birth || null,
        photo_doc_id:
          c.photo_doc_id ||
          photoAttachmentMap.get(c.id) ||
          (owner as any)?.photo_doc_id ||
          acc?.photo_doc_id ||
          null,
        present_address: (owner as any)?.present_address || (c as any).present_address || null,
        permanent_address: (owner as any)?.permanent_address || (c as any).permanent_address || null,
        occupation: (owner as any)?.occupation || (c as any).occupation || null,
        nationality: (owner as any)?.nationality || (c as any).nationality || 'Indian',
        religion: (owner as any)?.religion || (c as any).religion || null,
        caste_category: (owner as any)?.caste_category || (c as any).caste_category || null,
        primary_mobile_no: (acc?.mobile_number_enc ? IdentityCryptoService.decrypt(acc.mobile_number_enc) : null) || (owner as any)?.primary_mobile_no || (c as any).primary_mobile_no || null,
        bank_name: (c as any).bank_name || (owner as any)?.bank_name || null,
        bank_branch: (c as any).bank_branch || (owner as any)?.bank_branch || null,
        bank_account_number: (c as any).bank_account_number || (owner as any)?.bank_account_number || null,
        bank_ifsc: (c as any).bank_ifsc || (owner as any)?.bank_ifsc || null,
        state_lgd: (owner as any)?.state_lgd || (c as any).state_lgd || null,
        district_lgd: (owner as any)?.district_lgd || (c as any).district_lgd || null,
        block_lgd: (owner as any)?.block_lgd || (c as any).block_lgd || null,
        village_lgd: (owner as any)?.village_lgd || (c as any).village_lgd || null,
        pincode: (owner as any)?.pincode || (c as any).pincode || null,
        signed_form_i_doc_id:
          signedAttachmentMap.get(c.id) ||
          (c as any).signed_form_i_doc_id ||
          null,
        dispute_doc_id:
          disputeAttachmentMap.get(c.id) ||
          (c as any).dispute_doc_id ||
          null,
      };
    });
  }

  async findById(id: string): Promise<any | null> {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
    const claim = isUuid
      ? await db.form_i_claim.findUnique({
          where: { id },
          include: { form_i_claim_plot: true },
        })
      : await db.form_i_claim.findFirst({
          where: { claim_code: id },
          include: { form_i_claim_plot: true },
        });
    if (!claim) return null;
    return this.enrichClaim(claim);
  }

  async findByClaimCode(claimCode: string): Promise<any | null> {
    const claim = await db.form_i_claim.findFirst({
      where: { claim_code: claimCode },
      include: { form_i_claim_plot: true },
    });
    if (!claim) return null;
    return this.enrichClaim(claim);
  }

  private async enrichClaim(claim: any): Promise<any> {
    const id = claim.id;
    let citizenAcc: any = null;
    if (claim.citizen_id) {
      citizenAcc = await db.account.findUnique({ where: { id: claim.citizen_id } }).catch(() => null);
    }
    if (!citizenAcc && claim.citizen_id_hash) {
      citizenAcc = await db.account.findUnique({ where: { pan_hash: claim.citizen_id_hash } }).catch(() => null);
    }
    if (!citizenAcc && (claim as any).meta) {
      try {
        const metaObj = typeof (claim as any).meta === "string" ? JSON.parse((claim as any).meta) : (claim as any).meta;
        if (metaObj?.pan_hash) {
          citizenAcc = await db.account.findUnique({ where: { pan_hash: metaObj.pan_hash } }).catch(() => null);
        }
      } catch {}
    }

    let plainPan = "";
    if (citizenAcc?.pan_number_enc) {
      try {
        plainPan = IdentityCryptoService.decrypt(citizenAcc.pan_number_enc) || "";
      } catch {}
    }

    const land_owner = claim.citizen_id_hash
      ? await db.land_owner.findUnique({
          where: { pan_hash: claim.citizen_id_hash },
        })
      : null;
    const attachments = await db.file_attachment.findMany({
      where: {
        OR: [
          { entity_type: { in: [CHECKABLE_ENTITY_TYPES.FORM_I_CLAIM, "form_i_claim", "FORM_I_CLAIM"] }, entity_id: id },
          { entity_id: id, module: "LAND_LOSER_PHOTO" },
          { entity_id: id, module: { contains: "PHOTO", mode: "insensitive" } },
        ],
      },
    });
    const signedAtt = attachments.find(
      (a) => a.module && a.module.toUpperCase().includes("SIGNED_FORM_I")
    );
    const disputeAtt = attachments.find(
      (a) => a.module && (a.module === "DISPUTE_LEGAL_DOC" || a.module.toUpperCase().includes("DISPUTE"))
    );
    const photoAtt = attachments.find(
      (a) => a.module && (a.module === "LAND_LOSER_PHOTO" || a.module.toUpperCase().includes("PHOTO"))
    );
    const decls = Array.isArray(claim.statutory_declarations) ? (claim.statutory_declarations as any[]) : [];
    const metaDecl = decls.find((d: any) => d.q_no === 0 || d.date_of_birth || d.village_lgd);
    const q12 = decls.find((d: any) => d.q_no === 12);
    const plotsWithNormalizedOpted = (claim.form_i_claim_plot || []).map((p: any) => ({
      ...p,
      opted_monetary_in_lieu_of_employment:
        p.opted_monetary_in_lieu_of_employment ?? p.opted_monetary_in_lieu ?? false,
      title_approval_status: p.title_approval_status === "CLEAR" ? "APPROVED" : p.title_approval_status,
    }));
    let metaEpic: string | null = null;
    if ((claim as any).meta) {
      try {
        const metaObj = typeof (claim as any).meta === "string" ? JSON.parse((claim as any).meta) : (claim as any).meta;
        metaEpic = metaObj?.epic_no || metaObj?.epicNo || metaObj?.EpicNumber || null;
      } catch {}
    }
    const plainEpic =
      (claim.epic_no_enc ? IdentityCryptoService.decrypt(claim.epic_no_enc) : null) ||
      ((land_owner as any)?.epic_no_enc ? IdentityCryptoService.decrypt((land_owner as any).epic_no_enc) : null) ||
      claim.epic_no ||
      (land_owner as any)?.epic_no ||
      metaEpic ||
      null;
    const maskedEpic = plainEpic ? IdentityCryptoService.mask(plainEpic, 'EPIC') : null;
    return {
      ...claim,
      epic_no: plainEpic,
      epic_no_masked: maskedEpic,
      state:
        (claim as any).state === "TitleCleared" || (claim as any).state === "CLEAR" || (claim as any).status === "TitleCleared" || (claim as any).status === "CLEAR" || (claim as any).ecl_approval_status === "TitleCleared" || (claim as any).ecl_approval_status === "CLEAR"
          ? "APPROVED"
          : (claim.state || null),
      status:
        (claim as any).state === "TitleCleared" || (claim as any).state === "CLEAR" || (claim as any).status === "TitleCleared" || (claim as any).status === "CLEAR" || (claim as any).ecl_approval_status === "TitleCleared" || (claim as any).ecl_approval_status === "CLEAR"
          ? "APPROVED"
          : ((claim as any).status || null),
      ecl_approval_status:
        (claim as any).state === "TitleCleared" || (claim as any).state === "CLEAR" || (claim as any).status === "TitleCleared" || (claim as any).status === "CLEAR" || (claim as any).ecl_approval_status === "TitleCleared" || (claim as any).ecl_approval_status === "CLEAR"
          ? "APPROVED"
          : (claim.ecl_approval_status || null),
      form_i_claim_plot: plotsWithNormalizedOpted,
      plots: plotsWithNormalizedOpted,
      land_owner,
      citizen_account: citizenAcc,
      pan_number: plainPan || null,
      claimant_name: citizenAcc?.full_name || land_owner?.full_name || (claim as any).claimant_name || null,
      father_husband_name: citizenAcc?.father_husband_name || (land_owner as any)?.father_husband_name || (claim as any).father_husband_name || null,
      present_address: (land_owner as any)?.present_address || (claim as any).present_address || null,
      permanent_address: (land_owner as any)?.permanent_address || (claim as any).permanent_address || null,
      occupation: (land_owner as any)?.occupation || (claim as any).occupation || null,
      gender: citizenAcc?.gender || (land_owner as any)?.gender || (claim as any).gender || null,
      nationality: (land_owner as any)?.nationality || (claim as any).nationality || 'Indian',
      religion: (land_owner as any)?.religion || (claim as any).religion || null,
      caste_category: (land_owner as any)?.caste_category || (claim as any).caste_category || null,
      primary_mobile_no: (citizenAcc?.mobile_number_enc ? IdentityCryptoService.decrypt(citizenAcc.mobile_number_enc) : null) || (land_owner as any)?.primary_mobile_no || (claim as any).primary_mobile_no || null,
      bank_name: (claim as any).bank_name || (land_owner as any)?.bank_name || null,
      bank_branch: (claim as any).bank_branch || (land_owner as any)?.bank_branch || null,
      bank_account_number: (claim as any).bank_account_number || (land_owner as any)?.bank_account_number || null,
      bank_ifsc: (claim as any).bank_ifsc || (land_owner as any)?.bank_ifsc || null,
      date_of_birth: citizenAcc?.date_of_birth || (land_owner as any)?.date_of_birth || metaDecl?.date_of_birth || (claim as any).date_of_birth || null,
      village_lgd: (land_owner as any)?.village_lgd ? String((land_owner as any).village_lgd) : (metaDecl?.village_lgd ? String(metaDecl.village_lgd) : null),
      state_lgd: (land_owner as any)?.state_lgd ? String((land_owner as any).state_lgd) : (metaDecl?.state_lgd ? String(metaDecl.state_lgd) : null),
      district_lgd: (land_owner as any)?.district_lgd ? String((land_owner as any).district_lgd) : (metaDecl?.district_lgd ? String(metaDecl.district_lgd) : null),
      block_lgd: (land_owner as any)?.block_lgd ? String((land_owner as any).block_lgd) : (metaDecl?.block_lgd ? String(metaDecl.block_lgd) : null),
      mouza_lgd: metaDecl?.mouza_lgd ? String(metaDecl.mouza_lgd) : null,
      pincode: (land_owner as any)?.pincode || metaDecl?.pincode || null,
      photo_doc_id:
        claim.photo_doc_id ||
        photoAtt?.file_id ||
        (citizenAcc as any)?.photo_doc_id ||
        (land_owner as any)?.photo_doc_id ||
        null,
      signed_form_i_doc_id:
        signedAtt?.file_id || (claim as any).signed_form_i_doc_id || null,
      dispute_doc_id: disputeAtt?.file_id || q12?.doc_id || null,
      dispute_doc_type: q12?.doc_type || null,
    };
  }

  async findByCitizenAndPlot(
    citizen_id_hash: string,
    plot_id: string,
  ): Promise<any | null> {
    return db.form_i_claim.findFirst({
      where: {
        OR: [
          { citizen_id_hash },
          { meta: { contains: citizen_id_hash } },
        ],
        form_i_claim_plot: {
          some: {
            OR: [{ plot_schedule_id: plot_id }, { plot_no: plot_id }],
          },
        },
      },
      include: { form_i_claim_plot: true },
    });
  }

  async findByCitizen(criteria: { pan_hash?: string | null; citizen_id?: string | null }): Promise<any[]> {
    const orConditions: any[] = [];
    if (criteria.pan_hash) {
      orConditions.push({ citizen_id_hash: criteria.pan_hash });
      orConditions.push({ meta: { contains: criteria.pan_hash } });
    }
    if (criteria.citizen_id) {
      orConditions.push({ citizen_id: criteria.citizen_id });
    }
    if (orConditions.length === 0) return [];
    const rawClaims = await db.form_i_claim.findMany({
      where: { OR: orConditions },
      include: { form_i_claim_plot: true },
      orderBy: { entry_ts: 'desc' },
    });
    return rawClaims.map((c) => {
      let metaEpic: string | null = null;
      if (c.meta) {
        try {
          const metaObj = typeof c.meta === "string" ? JSON.parse(c.meta) : c.meta;
          metaEpic = metaObj?.epic_no || metaObj?.epicNo || metaObj?.EpicNumber || null;
        } catch {}
      }
      const plainEpic =
        (c.epic_no_enc ? IdentityCryptoService.decrypt(c.epic_no_enc) : null) ||
        (c as any).epic_no ||
        metaEpic ||
        null;
      const maskedEpic = plainEpic ? IdentityCryptoService.mask(plainEpic, 'EPIC') : null;
      return {
        ...c,
        epic_no: plainEpic,
        epic_no_masked: maskedEpic,
      };
    });
  }

  async create(data: any): Promise<any> {
    const {
      plots,
      signed_form_i_doc_id,
      dispute_doc_id,
      dispute_doc_type,
      date_of_birth,
      village_lgd,
      state_lgd,
      district_lgd,
      block_lgd,
      mouza_lgd,
      pincode,
      claimant_name,
      father_husband_name,
      present_address,
      permanent_address,
      occupation,
      gender,
      nationality,
      religion,
      caste_category,
      primary_mobile_no,
      pan_number_enc,
      epic_no_enc,
      bank_name,
      bank_branch,
      bank_account_number,
      bank_ifsc,
      ...claimData
    } = data;
    const resolvedEpicEnc = epic_no_enc || (data.epicNo ? IdentityCryptoService.encrypt(data.epicNo) : (data.epic_no ? IdentityCryptoService.encrypt(data.epic_no) : null));
    const citizenId = data.citizen_id || claimData.citizen_id || null;
    const resolvedFather = father_husband_name || claimData.father_husband_name || null;
    const resolvedGender = gender || claimData.gender || null;
    const resolvedDob = date_of_birth || claimData.date_of_birth || null;

    // Sync demographic fields to citizen.account (where father_husband_name, gender, dob belong)
    if (citizenId && (resolvedFather || resolvedGender || resolvedDob)) {
      try {
        await db.account.update({
          where: { id: citizenId },
          data: {
            ...(resolvedFather ? { father_husband_name: resolvedFather } : {}),
            ...(resolvedGender ? { gender: resolvedGender } : {}),
            ...(resolvedDob ? { date_of_birth: resolvedDob } : {}),
          },
        }).catch(() => null);
      } catch {}
    } else if (claimData.citizen_id_hash && (resolvedFather || resolvedGender || resolvedDob)) {
      try {
        await db.account.updateMany({
          where: { pan_hash: claimData.citizen_id_hash.trim() },
          data: {
            ...(resolvedFather ? { father_husband_name: resolvedFather } : {}),
            ...(resolvedGender ? { gender: resolvedGender } : {}),
            ...(resolvedDob ? { date_of_birth: resolvedDob } : {}),
          },
        }).catch(() => null);
      } catch {}
    }

    const payload: any = {
      id: (claimData.id && String(claimData.id).trim()) || randomUUID(),
      claim_code: claimData.claim_code,
      proposal_id: claimData.proposal_id || null,
      share_reg_id: claimData.share_reg_id || null,
      owner_id: data.owner_id || claimData.owner_id || null,
      citizen_id: citizenId,
      acq_mode_id: claimData.acq_mode_id || null,
      intake_mode: claimData.intake_mode || 'PORTAL',
      claim_source: claimData.claim_source || 'CITIZEN',
      payee_type: claimData.payee_type || 'INDIVIDUAL',
      ownership_source: claimData.ownership_source || 'RECORDED_OWNER',
      match_status: claimData.match_status || 'PENDING_REVIEW',
      match_score: claimData.match_score != null ? claimData.match_score : null,
      match_detail: claimData.match_detail || null,
      status: claimData.status || claimData.state || 'Drafting',
      state: claimData.state || 'Drafting',
      submitted_at: claimData.submitted_at || null,
      transparency_window_ends_at: claimData.transparency_window_ends_at || null,
      form_v_eligible: claimData.form_v_eligible ?? false,
      ecl_approval_status: claimData.ecl_approval_status || null,
      ecl_approved_at: claimData.ecl_approved_at || null,
      ecl_approved_by: claimData.ecl_approved_by || null,
      statutory_declarations: claimData.statutory_declarations || null,
      photo_doc_id: claimData.photo_doc_id || null,
      passbook_doc_id: claimData.passbook_doc_id || null,
      magistrate_affidavit_doc_id: claimData.magistrate_affidavit_doc_id || null,
      title_deed_doc_id: claimData.title_deed_doc_id || null,
      entry_by: claimData.entry_by || 'citizen',
      entry_ts: claimData.entry_ts || new Date(),
      updt_ts: new Date(),
      updt_by: claimData.updt_by || null,
      nationality: nationality || claimData.nationality || null,
      religion: religion || claimData.religion || null,
      caste_category: caste_category || claimData.caste_category || null,
      occupation: occupation || claimData.occupation || null,
      epic_no_enc: resolvedEpicEnc || claimData.epic_no_enc || null,
      present_address: present_address || claimData.present_address || null,
      permanent_address: permanent_address || claimData.permanent_address || null,
      state_lgd: state_lgd || claimData.state_lgd || null,
      district_lgd: district_lgd || claimData.district_lgd || null,
      block_lgd: block_lgd || claimData.block_lgd || null,
      village_lgd: village_lgd || claimData.village_lgd || null,
      pincode: pincode || claimData.pincode || null,
      bank_name: bank_name || claimData.bank_name || null,
      bank_branch: bank_branch || claimData.bank_branch || null,
      bank_account_number: bank_account_number || claimData.bank_account_number || null,
      bank_ifsc: bank_ifsc || claimData.bank_ifsc || null,
      signed_form_i_doc_id: signed_form_i_doc_id || claimData.signed_form_i_doc_id || null,
      dispute_doc_id: dispute_doc_id || claimData.dispute_doc_id || null,
      dispute_doc_type: dispute_doc_type || claimData.dispute_doc_type || null,
      citizen_id_hash: claimData.citizen_id_hash || null,
      claimant_name: claimant_name || claimData.claimant_name || null,
      plot_id: claimData.plot_id || null,
      own_share_acres: claimData.own_share_acres || null,
      opted_monetary_in_lieu_of_employment: claimData.opted_monetary_in_lieu_of_employment ?? null,
      meta: claimData.meta || null,
      ...(plots && Array.isArray(plots) && plots.length > 0
        ? {
            form_i_claim_plot: {
              create: plots.map((p: any) => ({
                id: randomUUID(),
                plot_schedule_id: p.plot_schedule_id || p.plot_id || null,
                plot_no: p.plot_no || p.plot_id || null,
                khatian_no: p.khatian_no || null,
                khatian_type: p.khatian_type ? String(p.khatian_type) : null,
                own_share_acres: p.own_share_acres
                  ? String(p.own_share_acres)
                  : "0.0000",
                total_ror_area: p.total_ror_area
                  ? String(p.total_ror_area)
                  : null,
                link_deed_no: p.link_deed_no || null,
                ownership_date: p.ownership_date
                  ? new Date(p.ownership_date)
                  : null,
                transferor_name: p.transferor_name || null,
                opted_monetary_in_lieu:
                  p.opted_monetary_in_lieu === true ||
                  p.opted_monetary_in_lieu_of_employment === true ||
                  String(p.opted_monetary_in_lieu).toLowerCase() === "true" ||
                  String(p.opted_monetary_in_lieu_of_employment).toLowerCase() === "true",
              })),
            },
          }
        : {}),
    };
    const createdClaim = await db.form_i_claim.create({
      data: payload,
      include: { form_i_claim_plot: true },
    });

    await syncFileAttachments(createdClaim.id, data);
    return createdClaim;
  }

  async update(id: string, data: any): Promise<any> {
    const {
      plots,
      plot_entries,
      form_i_claim_plot,
      authType,
      panNumber,
      aadhaarNumber,
      same_as_present,
      certified_accurate,
      total_claim_share_acres,
      prior_compensation_received,
      prior_compensation_details,
      prior_employment_linked,
      prior_employment_details,
      is_free_from_disputes,
      dispute_details,
      dispute_doc_id,
      dispute_doc_type,
      is_free_from_encumbrances,
      encumbrance_details,
      can_handover_possession,
      possession_reason,
      possession_handover_reasons,
      opted_monetary_in_lieu_of_employment,
      monetary_opt_reason,
      plot_id,
      khatian_no,
      own_share_acres,
      state_lgd,
      district_lgd,
      block_lgd,
      mouza_lgd,
      village_lgd,
      pincode,
      date_of_birth,
      daysRemaining,
      display_plot_no,
      primary_mobile_no,
      signed_form_i_doc_id,
      claimant_name,
      father_husband_name,
      present_address,
      permanent_address,
      occupation,
      gender,
      nationality,
      religion,
      caste_category,
      pan_number_enc,
      epic_no_enc,
      bank_name,
      bank_branch,
      bank_account_number,
      bank_ifsc,
      ...validClaimData
    } = data;

    const plotList = plots || plot_entries || form_i_claim_plot || [];

    if (Array.isArray(plotList) && plotList.length > 0) {
      await db.form_i_claim_plot.deleteMany({ where: { form_i_claim_id: id } });
      await db.form_i_claim_plot.createMany({
        data: plotList.map((p: any) => {
          const val =
            p.opted_monetary_in_lieu === true ||
            p.opted_monetary_in_lieu === 1 ||
            String(p.opted_monetary_in_lieu).toLowerCase() === "true" ||
            String(p.opted_monetary_in_lieu) === "1" ||
            p.opted_monetary_in_lieu_of_employment === true ||
            p.opted_monetary_in_lieu_of_employment === 1 ||
            String(p.opted_monetary_in_lieu_of_employment).toLowerCase() === "true" ||
            String(p.opted_monetary_in_lieu_of_employment) === "1";
          return {
            id: randomUUID(),
            form_i_claim_id: id,
            plot_schedule_id: p.plot_schedule_id || p.plot_id || null,
            plot_no: p.plot_no || p.plot_id || null,
            khatian_no: p.khatian_no || null,
            own_share_acres: p.own_share_acres
              ? String(p.own_share_acres)
              : "0.0000",
            total_ror_area: p.total_ror_area ? String(p.total_ror_area) : null,
            link_deed_no: p.link_deed_no || null,
            ownership_date: p.ownership_date ? new Date(p.ownership_date) : null,
            transferor_name: p.transferor_name || null,
            opted_monetary_in_lieu: val,
          };
        }),
      });
    }

    const existing = await db.form_i_claim.findUnique({
      where: { id },
      select: { statutory_declarations: true },
    });
    const existingDecls = Array.isArray(existing?.statutory_declarations)
      ? (existing?.statutory_declarations as any[])
      : [];
    const existingMeta = existingDecls.find(
      (d: any) => d.q_no === 0 || d.date_of_birth || d.village_lgd
    );

    // Resolve opted_monetary_in_lieu_of_employment preserving existing declaration if omitted
    let isOptedMonetary = false;
    if (Array.isArray(plotList) && plotList.length > 0) {
      isOptedMonetary =
        plotList.some(
          (p: any) =>
            p.opted_monetary_in_lieu === true ||
            p.opted_monetary_in_lieu === 1 ||
            String(p.opted_monetary_in_lieu).toLowerCase() === "true" ||
            p.opted_monetary_in_lieu_of_employment === true ||
            p.opted_monetary_in_lieu_of_employment === 1 ||
            String(p.opted_monetary_in_lieu_of_employment).toLowerCase() === "true"
        ) || opted_monetary_in_lieu_of_employment === true;
    } else if (typeof opted_monetary_in_lieu_of_employment === "boolean") {
      isOptedMonetary = opted_monetary_in_lieu_of_employment;
    } else {
      const q15 = existingDecls.find((d: any) => d.q_no === 15);
      if (q15 && typeof q15.answer_boolean === "boolean") {
        isOptedMonetary = q15.answer_boolean;
      }
    }

    const statutory_declarations = [
      {
        q_no: 0,
        question: "Demographic Location & DOB Metadata",
        date_of_birth:
          date_of_birth || data.date_of_birth || existingMeta?.date_of_birth || null,
        village_lgd:
          village_lgd || data.village_lgd || existingMeta?.village_lgd || null,
        state_lgd:
          state_lgd || data.state_lgd || existingMeta?.state_lgd || null,
        district_lgd:
          district_lgd || data.district_lgd || existingMeta?.district_lgd || null,
        block_lgd:
          block_lgd || data.block_lgd || existingMeta?.block_lgd || null,
        mouza_lgd:
          mouza_lgd || data.mouza_lgd || existingMeta?.mouza_lgd || null,
        pincode:
          pincode || data.pincode || existingMeta?.pincode || null,
      },
      {
        q_no: 9,
        answer_boolean: !!prior_compensation_received,
        details: prior_compensation_details || null,
        question:
          "If any compensation has been received earlier for these plots of lands from ECL or any other Authority by him/her or his/her family? If so, give details:",
      },
      {
        q_no: 11,
        answer_boolean: !!prior_employment_linked,
        details: prior_employment_details || null,
        question:
          "If any part of these plots was included in another employment in ECL? If so, give details:",
      },
      {
        q_no: 12,
        answer_boolean: is_free_from_disputes ?? true,
        details: dispute_details || null,
        doc_id: dispute_doc_id || data.dispute_doc_id || null,
        doc_type: dispute_doc_type || data.dispute_doc_type || null,
        question:
          "Whether these plots/lands are presently free from any disputes or court case with the co-shares, bargadar or adjacent landowners? If not so, give detail:",
      },
      {
        q_no: 13,
        answer_boolean: is_free_from_encumbrances ?? true,
        details: encumbrance_details || null,
        question:
          "Whether these plots/lands are presently free from any encumbrances? If not, give details:",
      },
      {
        q_no: 14,
        answer_boolean: can_handover_possession ?? true,
        details: possession_reason || possession_handover_reasons || null,
        question:
          "Whether he/she has able to handover peaceful and encumbrance-free possession of above lands to the ECL? If not, give reasons:",
      },
      {
        q_no: 15,
        answer_boolean: isOptedMonetary,
        details: monetary_opt_reason || null,
        question:
          "Has he/she agreed to accept 'One time Monetary compensation of CIL R&R Policy / One Time lumpsum / modified annuity scheme of ECL in lieu of employment' against above land? If not, give reason:",
      },
    ];

    const updatePayload: Record<string, any> = {
      ...validClaimData,
      statutory_declarations,
      updt_by: "system",
      updt_ts: new Date(),
    };

    if (claimant_name !== undefined) updatePayload.claimant_name = claimant_name;
    if (present_address !== undefined) updatePayload.present_address = present_address;
    if (permanent_address !== undefined) updatePayload.permanent_address = permanent_address;
    if (occupation !== undefined) updatePayload.occupation = occupation;
    if (nationality !== undefined) updatePayload.nationality = nationality;
    if (religion !== undefined) updatePayload.religion = religion;
    if (caste_category !== undefined) updatePayload.caste_category = caste_category;
    if (bank_name !== undefined) updatePayload.bank_name = bank_name;
    if (epic_no_enc !== undefined) {
      updatePayload.epic_no_enc = epic_no_enc;
    } else if (data.epicNo) {
      updatePayload.epic_no_enc = IdentityCryptoService.encrypt(data.epicNo);
    } else if (data.epic_no) {
      updatePayload.epic_no_enc = IdentityCryptoService.encrypt(data.epic_no);
    }
    if (bank_branch !== undefined) updatePayload.bank_branch = bank_branch;
    if (bank_account_number !== undefined) updatePayload.bank_account_number = bank_account_number;
    if (bank_ifsc !== undefined) updatePayload.bank_ifsc = bank_ifsc;
    if (pincode !== undefined) updatePayload.pincode = pincode;
    if (state_lgd !== undefined) updatePayload.state_lgd = state_lgd;
    if (district_lgd !== undefined) updatePayload.district_lgd = district_lgd;
    if (block_lgd !== undefined) updatePayload.block_lgd = block_lgd;
    if (village_lgd !== undefined) updatePayload.village_lgd = village_lgd;
    if (data.photo_doc_id !== undefined) updatePayload.photo_doc_id = data.photo_doc_id;

    if (signed_form_i_doc_id !== undefined || data.signed_form_i_doc_id !== undefined) {
      updatePayload.signed_form_i_doc_id = signed_form_i_doc_id || data.signed_form_i_doc_id;
    }

    if (data.signed_form_i_doc_id && !data.state) {
      updatePayload.state = "UnitSubmitted";
    }

    delete updatePayload.plots;
    delete updatePayload.plot_entries;
    delete updatePayload.form_i_claim_plot;
    delete updatePayload.father_husband_name;
    delete updatePayload.gender;
    delete updatePayload.date_of_birth;
    delete updatePayload.epicNo;
    delete updatePayload.epic_no;

    const updatedClaim = await db.form_i_claim.update({
      where: { id },
      data: updatePayload,
      include: { form_i_claim_plot: true },
    });

    await syncFileAttachments(id, data);
    return updatedClaim;
  }

  async findByIdsOrCodes(ids: string[]): Promise<any[]> {
    if (!ids || ids.length === 0) return [];
    return db.form_i_claim.findMany({
      where: {
        OR: [
          { id: { in: ids } },
          { claim_code: { in: ids } },
        ],
      },
      include: {
        form_i_claim_plot: true,
      },
    });
  }

  async certifyPlots(
    claimId: string,
    plotIds: string[],
    titleApprovalStatus: string,
    scrutinyRemarks?: string,
    legalSearchingDocId?: string
  ): Promise<{ updatedCount: number; allPlotsApproved: boolean }> {
    return db.$transaction(async (tx) => {
      const updateResult = await tx.form_i_claim_plot.updateMany({
        where: {
          form_i_claim_id: claimId,
          id: { in: plotIds },
        },
        data: {
          title_approval_status: titleApprovalStatus,
          ...(legalSearchingDocId ? { legal_searching_doc_id: legalSearchingDocId } : {}),
          ...(scrutinyRemarks !== undefined ? { scrutiny_remarks: scrutinyRemarks } : {}),
          updt_ts: new Date(),
        },
      });

      const unapprovedCount = await tx.form_i_claim_plot.count({
        where: {
          form_i_claim_id: claimId,
          title_approval_status: { not: 'APPROVED' },
        },
      });

      return {
        updatedCount: updateResult.count,
        allPlotsApproved: unapprovedCount === 0,
      };
    });
  }

  async recordPublicationNotice(params: {
    claimId: string
    proposalId: string
    windowDays: number
    now: Date
    expiresAt: Date
    userId?: string
  }): Promise<void> {
    const { claimId, proposalId, windowDays, now, expiresAt, userId } = params;

    // 1. Try creating/updating claims.notification_publication
    try {
      await db.$executeRaw`
        INSERT INTO claims.notification_publication (
          publication_id,
          publication_type,
          claim_id,
          proposal_id,
          window_days,
          published_ts,
          window_expires_ts,
          is_window_clear,
          web_url,
          entry_by
        ) VALUES (
          gen_random_uuid(),
          'FORM_III',
          ${claimId},
          ${proposalId},
          ${windowDays},
          ${now},
          ${expiresAt},
          false,
          ${'/public/form-iii/' + claimId},
          ${userId || 'system'}
        )
      `;
    } catch {
      // Table may not be created in dev db; non-blocking fallback
    }

    // 2. Apply workflow freezes in disbursement schema
    try {
      await db.$executeRaw`
        INSERT INTO disbursement.workflow_freeze (
          id,
          entity_type,
          entity_id,
          freeze_type,
          reason,
          status,
          created_at
        ) VALUES
          (gen_random_uuid(), 'form_i_claim', ${claimId}, 'PAYOUT_FROZEN', 'Form-III 21-day statutory public objection window', 'ACTIVE', ${now}),
          (gen_random_uuid(), 'form_i_claim', ${claimId}, 'POSSESSION_FROZEN', 'Form-III 21-day statutory public objection window', 'ACTIVE', ${now})
        ON CONFLICT DO NOTHING
      `;
    } catch {
      // Non-blocking fallback
    }
  }
}

async function syncFileAttachments(claimId: string, data: any) {
  const docs = [
    { fileId: data.photo_doc_id, module: "LAND_LOSER_PHOTO" },
    { fileId: data.magistrate_affidavit_doc_id, module: "MAG_AFFIDAVIT" },
    { fileId: data.passbook_doc_id, module: "BANK_PASSBOOK" },
    { fileId: data.title_deed_doc_id, module: "LINK_DEED" },
    { fileId: data.signed_form_i_doc_id, module: "SIGNED_FORM_I" },
    { fileId: data.dispute_doc_id, module: "DISPUTE_LEGAL_DOC" },
  ];

  for (const doc of docs) {
    if (!doc.fileId || typeof doc.fileId !== "string") continue;
    try {
      const existing = await db.file_attachment.findFirst({
        where: {
          entity_type: { in: [CHECKABLE_ENTITY_TYPES.FORM_I_CLAIM, "form_i_claim", "FORM_I_CLAIM"] },
          entity_id: claimId,
          OR: [
            { module: doc.module },
            { file_id: doc.fileId },
          ],
        },
      });

      if (!existing) {
        await db.file_attachment.create({
          data: {
            file_attachment_id: randomUUID(),
            file_id: doc.fileId,
            entity_type: CHECKABLE_ENTITY_TYPES.FORM_I_CLAIM,
            entity_id: claimId,
            module: doc.module,
            attached_by: "system",
            updt_ts: new Date(),
          },
        });
      } else {
        await db.file_attachment.update({
          where: { file_attachment_id: existing.file_attachment_id },
          data: {
            file_id: doc.fileId,
            module: doc.module,
            updt_ts: new Date(),
          },
        });
      }
    } catch (e) {
      console.warn("syncFileAttachments error:", e);
    }
  }
}
