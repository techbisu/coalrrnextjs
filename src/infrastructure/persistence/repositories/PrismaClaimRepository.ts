import { UserScopeService } from "@/core/authorization/services/UserScopeService";
import { db } from "@/lib/db";
import { IClaimRepository } from "@/modules/land-acquisition/interfaces/IClaimRepository";
import { randomUUID } from "crypto";
import { IdentityCryptoService } from "@/core/security/IdentityCryptoService";
import { CHECKABLE_ENTITY_TYPES } from "@/core/config/module-codes.config";
import { nowEpoch } from "@/shared/utils/epoch";
import { ITransactionManager, TxClient } from "@/core/database/ITransactionManager";
import { PrismaTransactionManager } from "@/infrastructure/persistence/PrismaTransactionManager";
import { CLAIM_STATES } from '@/core/config/claims.config'
import { resolveSignedFormIDocId } from '@/shared/utils/claim.utils'

export class PrismaClaimRepository implements IClaimRepository {
  private transactionManager: ITransactionManager

  constructor(transactionManager?: ITransactionManager) {
    this.transactionManager = transactionManager ?? new PrismaTransactionManager()
  }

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
            const canonicalPanHash = IdentityCryptoService.hashPAN(cleanPan)?.toLowerCase();
            if (canonicalPanHash) accountByPanHash.set(canonicalPanHash, a);

          }
        } catch {}
      }
    }

    const attachments = await db.file_attachment.findMany({
      where: { entity_type: { in: [CHECKABLE_ENTITY_TYPES.FORM_I_CLAIM, "form_i_claim", "FORM_I_CLAIM"] } },
    });

    const signedAttachmentMap = new Map<string, string>();
    const disputeAttachmentMap = new Map<string, string>();
    for (const a of attachments) {
      if (a.module && a.module.toUpperCase().includes("SIGNED_FORM_I")) {
        signedAttachmentMap.set(a.entity_id, a.file_id);
      }
      if (a.module && (a.module === "DISPUTE_LEGAL_DOC" || a.module.toUpperCase().includes("DISPUTE"))) {
        disputeAttachmentMap.set(a.entity_id, a.file_id);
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

      const plainPan = (acc ? decryptedPanMap.get(acc.id) : null) || null;
      return {
        ...c,
        citizen_id: c.citizen_id || acc?.id || null,
        owner_id: c.owner_id || acc?.owner_id || null,
        pan_number: plainPan,
        claimant_name: acc?.full_name || owner?.full_name || (c as any).claimant_name || null,
        father_husband_name: acc?.father_husband_name || (owner as any)?.father_husband_name || (c as any).father_husband_name || null,
        gender: acc?.gender || (owner as any)?.gender || (c as any).gender || null,
        date_of_birth: acc?.date_of_birth || (owner as any)?.date_of_birth || (c as any).date_of_birth || null,
        photo_doc_id: c.photo_doc_id || null,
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
        signed_form_i_doc_id: resolveSignedFormIDocId(
          c as any,
          signedAttachmentMap.get(c.id)
        ),
        dispute_doc_id:
          disputeAttachmentMap.get(c.id) ||
          (c as any).dispute_doc_id ||
          null,
      };
    });
  }

  async findById(id: string): Promise<any | null> {
    const claim = await db.form_i_claim.findUnique({
      where: { id },
      include: { form_i_claim_plot: true },
    });
    if (!claim) return null;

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
      where: { entity_type: { in: [CHECKABLE_ENTITY_TYPES.FORM_I_CLAIM, "form_i_claim", "FORM_I_CLAIM"] }, entity_id: id },
    });
    const signedAtt = attachments.find(
      (a) => a.module && a.module.toUpperCase().includes("SIGNED_FORM_I")
    );
    const disputeAtt = attachments.find(
      (a) => a.module && (a.module === "DISPUTE_LEGAL_DOC" || a.module.toUpperCase().includes("DISPUTE"))
    );
    const decls = Array.isArray(claim.statutory_declarations) ? (claim.statutory_declarations as any[]) : [];
    const metaDecl = decls.find((d: any) => d.q_no === 0 || d.date_of_birth || d.village_lgd);
    const q12 = decls.find((d: any) => d.q_no === 12);
    const plotsWithNormalizedOpted = (claim.form_i_claim_plot || []).map((p: any) => ({
      ...p,
      opted_monetary_in_lieu_of_employment:
        p.opted_monetary_in_lieu_of_employment ?? p.opted_monetary_in_lieu ?? false,
    }));
    return {
      ...claim,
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
      photo_doc_id: claim.photo_doc_id || null,
      signed_form_i_doc_id: resolveSignedFormIDocId(
        claim as any,
        signedAtt?.file_id
      ),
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

  async findBlockingClaimForCitizenAndPlot(
    citizen_id_hash: string,
    plot_id: string,
    exclude_states: readonly string[] = [],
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
        AND: [
          {
            OR: [
              { state: null },
              { state: { notIn: [...exclude_states] } },
            ],
          },
        ],
      },
      include: { form_i_claim_plot: true },
    });
  }

  async countOpenUnverifiedClaimsByPanAndProposal(params: {
    pan_hash: string;
    proposal_id?: string | null;
    exclude_states: readonly string[];
  }): Promise<number> {
    const where: any = {
      match_status: 'UNVERIFIED',
      AND: [
        {
          OR: [
            { state: null },
            { state: { notIn: [...params.exclude_states] } },
          ],
        },
      ],
    };
    if (params.pan_hash) {
      where.OR = [
        { citizen_id_hash: params.pan_hash },
        { meta: { contains: params.pan_hash } },
      ];
    }
    if (params.proposal_id) where.proposal_id = params.proposal_id;
    return db.form_i_claim.count({ where });
  }

  async countPayrollLinesForClaim(claimId: string): Promise<number> {
    try {
      return await db.compensation_payroll_line.count({ where: { claim_id: claimId } });
    } catch {
      return 0;
    }
  }

  async releaseClaimedShareSlice(claimId: string): Promise<boolean> {
    const claim = await db.form_i_claim.findUnique({
      where: { id: claimId },
      select: { id: true, state: true, share_reg_id: true },
    });
    if (!claim?.share_reg_id) return false;
    if (claim.state === CLAIM_STATES.PAYMENT_ELIGIBLE || claim.state === CLAIM_STATES.APPROVED_FOR_COMPENSATION) return false;

    const payrollLines = await db.compensation_payroll_line.count({ where: { claim_id: claimId } });
    if (payrollLines > 0) return false;

    const released = await db.share_register.updateMany({
      where: { share_reg_id: claim.share_reg_id, claim_id: claimId },
      data: { share_status: 'UNCLAIMED', claim_id: null, updt_ts: nowEpoch() },
    });
    return released.count > 0;
  }

  async findByCitizen(criteria: {
    pan_hash?: string | null;
    pan_hashes?: string[];
    citizen_id?: string | null;
    owner_id?: string | null;
  }): Promise<any[]> {
    const orConditions: any[] = [];
    const hashes = new Set<string>();
    if (criteria.pan_hash) hashes.add(criteria.pan_hash.trim());
    if (Array.isArray(criteria.pan_hashes)) {
      for (const h of criteria.pan_hashes) {
        if (h && h.trim()) hashes.add(h.trim());
      }
    }
    if (hashes.size > 0) {
      const hashList = Array.from(hashes);
      orConditions.push({ citizen_id_hash: { in: hashList } });
      for (const h of hashList) {
        orConditions.push({ meta: { contains: h } });
      }
    }
    if (criteria.citizen_id) {
      orConditions.push({ citizen_id: criteria.citizen_id });
      orConditions.push({ entry_by: criteria.citizen_id });
    }
    if (criteria.owner_id) {
      orConditions.push({ owner_id: criteria.owner_id });
    }
    if (orConditions.length === 0) return [];

    const claims = await db.form_i_claim.findMany({
      where: { OR: orConditions },
      include: { form_i_claim_plot: true },
      orderBy: { entry_ts: 'desc' },
    });

    if (claims.length === 0) {
      return claims;
    }

    const photoMap = new Map<string, string>();
    const signedMap = new Map<string, string>();

    if (typeof db.file_attachment?.findMany === 'function') {
      const claimIds = claims.map((c) => c.id);
      const attachments = await db.file_attachment.findMany({
        where: {
          entity_id: { in: claimIds },
          module: { in: ['LAND_LOSER_PHOTO', 'SIGNED_FORM_I'] },
        },
        select: { entity_id: true, file_id: true, module: true },
      });
      for (const att of attachments) {
        if (!att.entity_id || !att.file_id) continue;
        if (att.module === 'LAND_LOSER_PHOTO' && !photoMap.has(att.entity_id)) {
          photoMap.set(att.entity_id, att.file_id);
        }
        if (att.module === 'SIGNED_FORM_I' && !signedMap.has(att.entity_id)) {
          signedMap.set(att.entity_id, att.file_id);
        }
      }
    }

    const candidatePhotoIds = Array.from(
      new Set(
        claims
          .map((c) => c.photo_doc_id || photoMap.get(c.id) || null)
          .filter((id): id is string => Boolean(id))
      )
    );

    let validPhotoIds: Set<string> | null = null;
    if (candidatePhotoIds.length > 0 && typeof db.file_record?.findMany === 'function') {
      try {
        const existingFiles = await db.file_record.findMany({
          where: {
            file_id: { in: candidatePhotoIds },
            is_active: true,
          },
          select: { file_id: true },
        });
        if (Array.isArray(existingFiles)) {
          validPhotoIds = new Set(existingFiles.map((f: { file_id: string }) => f.file_id));
        }
      } catch {
        // Non-blocking fallback if file_record is unavailable in mocked environments
      }
    }

    return claims.map((c) => {
      const resolvedPhotoId = c.photo_doc_id || photoMap.get(c.id) || null;
      const verifiedPhotoId =
        resolvedPhotoId && validPhotoIds !== null
          ? validPhotoIds.has(resolvedPhotoId)
            ? resolvedPhotoId
            : null
          : resolvedPhotoId;

      return {
        ...c,
        photo_doc_id: verifiedPhotoId,
        signed_form_i_doc_id: resolveSignedFormIDocId(
          c as any,
          signedMap.get(c.id)
        ),
      };
    });
  }

  async findCitizenAccountById(citizenId: string): Promise<{
    id: string;
    owner_id?: string | null;
    pan_hash?: string | null;
    pan_number_enc?: string | null;
  } | null> {
    if (!citizenId) return null;
    return db.account.findUnique({
      where: { id: citizenId },
      select: { id: true, owner_id: true, pan_hash: true, pan_number_enc: true },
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
      state: claimData.state || CLAIM_STATES.DRAFTING,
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
    const runCreate = async (client: any) => {
      const claim = await client.form_i_claim.create({
        data: payload,
        include: { form_i_claim_plot: true },
      });
      if (payload.share_reg_id && typeof client.share_register?.update === 'function') {
        try {
          await client.share_register.update({
            where: { share_reg_id: payload.share_reg_id },
            data: {
              share_status: 'CLAIMED',
              claim_id: claim.id,
              claim_source: 'CITIZEN',
              owner_id: payload.owner_id || undefined,
              pan_hash: claimData.citizen_id_hash || undefined,
              updt_by: claimData.entry_by || 'citizen',
            },
          });
        } catch (err: any) {
          console.warn('[PrismaClaimRepository] Warning on share_register update during claim create:', err?.message);
        }
      }
      return claim;
    };

    let createdClaim: any;
    if (typeof db.$transaction === 'function') {
      try {
        createdClaim = await db.$transaction(async (tx) => runCreate(tx));
      } catch {
        createdClaim = await runCreate(db);
      }
    } else {
      createdClaim = await runCreate(db);
    }

    await this.syncFileAttachments(createdClaim.id, data);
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

    const hasStatutoryDeclarationPatch =
      (Array.isArray(plotList) && plotList.length > 0) ||
      [
        'date_of_birth',
        'village_lgd',
        'state_lgd',
        'district_lgd',
        'block_lgd',
        'mouza_lgd',
        'pincode',
        'prior_compensation_received',
        'prior_compensation_details',
        'prior_employment_linked',
        'prior_employment_details',
        'is_free_from_disputes',
        'dispute_details',
        'dispute_doc_id',
        'dispute_doc_type',
        'is_free_from_encumbrances',
        'encumbrance_details',
        'can_handover_possession',
        'possession_reason',
        'possession_handover_reasons',
        'opted_monetary_in_lieu_of_employment',
        'monetary_opt_reason',
      ].some((key) => Object.prototype.hasOwnProperty.call(data, key));

    let statutory_declarations: any[] | undefined = undefined;
    if (hasStatutoryDeclarationPatch) {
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

      statutory_declarations = [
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
    }

    const updatePayload: Record<string, any> = {
      ...validClaimData,
      ...(statutory_declarations ? { statutory_declarations } : {}),
      updt_by: validClaimData.updt_by || "system",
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
      updatePayload.state = CLAIM_STATES.UNIT_SUBMITTED;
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

    await this.syncFileAttachments(id, data);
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
      return this.transactionManager.runInTransaction(async (tx: TxClient) => {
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

  async ensureClaimIntakePublication(proposalId: string, gazetteRef?: string | null): Promise<void> {
    try {
      const existingPub = await db.$queryRaw<any[]>`
        SELECT publication_id FROM claims.notification_publication
        WHERE proposal_id = ${proposalId}::uuid AND publication_type = 'CLAIM_INTAKE'
        LIMIT 1;
      `.catch(() => [] as any[])

      if (!existingPub || existingPub.length === 0) {
        const nowTs = nowEpoch()
        const expiresTs = nowEpoch() + BigInt(21 * 24 * 60 * 60)
        await db.$executeRaw`
          INSERT INTO claims.notification_publication (
            publication_type, entity_type, entity_id, proposal_id, window_days, published_ts, window_expires_ts, is_window_clear, gazette_ref
          ) VALUES (
            'CLAIM_INTAKE', ${CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE}, ${proposalId}::uuid, ${proposalId}::uuid, 21, ${nowTs}, ${expiresTs}, false, ${gazetteRef ?? null}
          );
        `.catch(() => {})
      }
    } catch (e) {
      console.warn("ensureClaimIntakePublication error:", e)
    }
  }

  async findClaimById(id: string): Promise<any | null> {
    return db.form_i_claim.findUnique({
      where: { id },
      include: { form_i_claim_plot: true },
    })
  }

  async findClaimByIdOrCode(identifier: string): Promise<any | null> {
    return db.form_i_claim.findFirst({
      where: {
        OR: [{ id: identifier }, { claim_code: identifier }],
      },
      include: {
        form_i_claim_plot: true,
      },
    })
  }

  async findAccountByOwnerId(identifier: string): Promise<any | null> {
    return db.account.findFirst({
      where: {
        OR: [
          { id: identifier },
          { owner_id: identifier },
          { pan_hash: identifier },
        ],
      },
    })
  }

  async updateClaimApprovalStatus(claimId: string, data: any, tx?: any): Promise<any> {
    const client = tx?.form_i_claim ? tx : db
    return client.form_i_claim.update({
      where: { id: claimId },
      data,
    })
  }

  async clearDisbursementFreezesForClaim(claimId: string, remarks?: string, now: Date = new Date()): Promise<void> {
    try {
      await db.$executeRaw`
        UPDATE disbursement.workflow_freeze
        SET status = 'CLEARED',
            cleared_ts = ${now},
            cleared_reason = ${remarks || 'Form-III 21-day statutory window completed successfully'}
        WHERE entity_id = ${claimId} AND status = 'ACTIVE'
      `
    } catch {
      // Non-blocking fallback
    }
  }

  /**
   * Close any open Form-III publication window and deactivate the PAYOUT_FROZEN /
   * POSSESSION_FROZEN workflow freezes that were created when the claim was published to
   * Form-III. Safe to call when the claim is being rejected / withdrawn / cancelled.
   */
  async closeFinalisedClaimNoticeAndFreezes(
    claimId: string,
    now: Date = new Date(),
    remarks?: string
  ): Promise<{ window_closed: boolean; freezes_cleared: boolean }> {
    let windowClosed = false
    let freezesCleared = false

    // 1. Close the open Form-III publication window, if any.
    try {
      const rows = await db.$executeRaw`
        UPDATE claims.notification_publication
        SET is_window_clear = true,
            cleared_at = ${now},
            cleared_reason = ${remarks || 'Claim finalised (rejected/withdrawn/cancelled); Form-III window closed'},
            updt_ts = ${now}
        WHERE claim_id = ${claimId}
          AND is_window_clear = false
          AND publication_type IN ('FORM_III', 'FORM_III_PUBLIC_NOTICE')
      `
      // $executeRaw returns the number of affected rows for UPDATE.
      windowClosed = Number(rows) > 0
    } catch {
      // Table may not exist in dev; non-blocking fallback.
    }

    // 2. Deactivate disbursement.workflow_freeze entries for this claim.
    try {
      const rows = await db.$executeRaw`
        UPDATE disbursement.workflow_freeze
        SET status = 'CLEARED',
            cleared_ts = ${now},
            cleared_reason = ${remarks || 'Claim finalised; dual freezes cleared'},
            is_active = false
        WHERE entity_id = ${claimId}
          AND freeze_type IN ('PAYOUT_FROZEN', 'POSSESSION_FROZEN')
          AND status = 'ACTIVE'
      `
      freezesCleared = Number(rows) > 0
    } catch {
      // Non-blocking fallback.
    }

    return { window_closed: windowClosed, freezes_cleared: freezesCleared }
  }

  async updateClaimState(claimId: string, data: any): Promise<any> {
    return db.form_i_claim.update({
      where: { id: claimId },
      data,
    })
  }

  private async syncFileAttachments(claimId: string, data: any) {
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

  async getClaimsLookupContext(): Promise<{ owners: any[]; accounts: any[]; plots: any[]; proposals: any[] }> {
    const owners = await db.land_owner.findMany()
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
    })
    const plots = await db.plot_schedule.findMany({
      include: { mouza: true },
    })
    const proposals = await db.acq_proposal.findMany({
      select: {
        proposal_id: true,
        proposal_no: true,
        proj_cd: true,
        project: true,
      },
    })
    return { owners, accounts, plots, proposals }
  }

  async findPlotScheduleByNoOrId(params: { plotNo?: string | null; scheduleId?: string | bigint | null; includeProposal?: boolean }): Promise<any | null> {
    const orConditions: any[] = []
    if (params.plotNo) orConditions.push({ plot_no: String(params.plotNo) })
    if (params.scheduleId) orConditions.push({ schedule_id: BigInt(params.scheduleId) })
    if (orConditions.length === 0) return null

    return db.plot_schedule.findFirst({
      where: {
        del_ts: null,
        OR: orConditions,
      },
      include: params.includeProposal ? {
        acq_proposal: {
          select: {
            proposal_id: true,
            proposal_no: true,
            acq_mode_id: true,
            overall_status: true,
            del_ts: true,
          },
        },
      } : undefined,
    })
  }

  async isProposalShareRegisterLocked(proposalId: string): Promise<boolean> {
    const lockedShare = await db.share_register.findFirst({
      where: {
        proposal_id: proposalId,
        register_locked_ts: { not: null },
      },
      select: { share_reg_id: true },
    })
    return !!lockedShare
  }

  async upsertLandOwnerFromClaim(data: any): Promise<void> {
    await (db.land_owner as any).upsert({
      where: { pan_hash: data.pan_hash },
      update: {
        full_name: data.full_name,
        mobile: data.mobile || undefined,
        address: data.address || undefined,
        bank_account_no: data.bank_account_no || undefined,
        ifsc_code: data.ifsc_code || undefined,
        bank_name: data.bank_name || undefined,
        remarks: data.remarks || 'Updated via Form-I Claim Submission',
      },
      create: {
        pan_hash: data.pan_hash,
        pan_last4: data.pan_last4,
        full_name: data.full_name,
        mobile: data.mobile || null,
        address: data.address || null,
        bank_account_no: data.bank_account_no || null,
        ifsc_code: data.ifsc_code || null,
        bank_name: data.bank_name || null,
        remarks: data.remarks || 'Created via Form-I Claim Submission',
      },
    })
  }

  async findAccountByPanOrUserId(params: { panHash?: string | null; userId?: string | null }): Promise<{ id: string; owner_id?: string | null } | null> {
    const orConditions: any[] = []
    if (params.panHash) orConditions.push({ pan_hash: params.panHash })
    if (params.userId) orConditions.push({ id: params.userId })
    if (orConditions.length === 0) return null

    return db.account.findFirst({
      where: { OR: orConditions },
      select: { id: true, owner_id: true },
    })
  }

  async findShareRegisterWithKhatian(shareRegId: string): Promise<any | null> {
    return db.share_register.findUnique({
      where: { share_reg_id: shareRegId },
      include: {
        khatian_share: {
          include: {
            khatian: true,
            land_owner: true,
          },
        },
      },
    })
  }

  async findCandidateSharesForSchedule(params: { scheduleId: bigint | string; claimantName?: string; ownerId?: string | null }): Promise<any[]> {
    let rows: any[] = []
    if (typeof db.share_register?.findMany === 'function') {
      rows = await db.share_register.findMany({
        where: { schedule_id: BigInt(params.scheduleId) },
        include: {
          khatian_share: {
            include: {
              khatian: true,
              land_owner: true,
            },
          },
        },
      })
    }
    if (rows.length === 0 && typeof db.share_register?.findFirst === 'function') {
      const orList: any[] = []
      if (params.ownerId) orList.push({ owner_id: params.ownerId })
      if (params.claimantName) {
        orList.push({ owner_name: { contains: params.claimantName, mode: 'insensitive' as const } })
        orList.push({ raw_name_in_ror: { contains: params.claimantName, mode: 'insensitive' as const } })
      }
      orList.push({ share_status: 'UNCLAIMED' })

      const single = await db.share_register.findFirst({
        where: {
          schedule_id: BigInt(params.scheduleId),
          OR: orList,
        },
        include: {
          khatian_share: {
            include: {
              khatian: true,
              land_owner: true,
            },
          },
        },
      })
      if (single) rows.push(single)
    }

    if (rows.length === 0) {
      // Direct Purchase / unpopulated register: query title holders via plot_schedule -> land_plot -> khatian_plot -> khatian_share
      // These are VIRTUAL candidates — no real share_reg_id exists yet. Mark as is_virtual=true and share_reg_id=null.
      // Do NOT fabricate acreage from schedule-level data; use only the khatian_share's own share_acres.
      try {
        const sched = await db.plot_schedule.findUnique({
          where: { schedule_id: BigInt(params.scheduleId) },
          select: { plot_id: true, proposal_id: true },
        })
        if (sched?.plot_id && typeof db.khatian_plot?.findMany === 'function') {
          const kps = await db.khatian_plot.findMany({
            where: { plot_id: sched.plot_id },
            include: {
              khatian: true,
              khatian_share: {
                where: { status: 'ACTIVE' },
                include: { land_owner: true },
              },
            },
          })
          for (const kp of kps) {
            for (const ks of kp.khatian_share) {
              if (!ks.share_acres) continue // incomplete candidate — skip
              rows.push({
                share_reg_id: null,
                is_virtual: true,
                schedule_id: BigInt(params.scheduleId),
                khatian_id: kp.khatian_id,
                khatian_no: kp.khatian?.khatian_no || '',
                share_acres: ks.share_acres,
                owner_name: ks.land_owner?.full_name || '',
                share_status: 'UNCLAIMED',
                khatian_share: ks,
              })
            }
          }
        }
      } catch {
        // No synthetic fallback — return empty rows
      }
    }
    return rows
  }

  async linkShareToClaim(shareRegId: string | null, data: { claimId: string; ownerId?: string | null; updtBy?: string }): Promise<void> {
    if (!shareRegId) {
      throw new Error(
        'claims.linkShareToClaim_virtual: Cannot link a virtual or unresolved share register entry to claim ' +
          data.claimId + '. No real share_reg_id exists in the database.'
      )
    }
    await db.share_register.update({
      where: { share_reg_id: shareRegId },
      data: {
        share_status: 'CLAIMED',
        claim_id: data.claimId,
        claim_source: 'CITIZEN',
        owner_id: data.ownerId,
        updt_by: data.updtBy || 'system',
      },
    })
  }

  async allocateClaimCode(year: number = new Date().getFullYear()): Promise<string> {
    try {
      if (typeof (db as any).$queryRawUnsafe === 'function') {
        const rows = await (db as any).$queryRawUnsafe(
          `SELECT claims.allocate_claim_code($1) AS code`,
          year
        )
        if (rows?.[0]?.code) {
          return rows[0].code
        }
      }
    } catch {}

    try {
      if (typeof db.form_i_claim?.count === 'function') {
        const count = await db.form_i_claim.count({
          where: {
            claim_code: { startsWith: `FORM1-${year}-` },
          },
        })
        return `FORM1-${year}-${String((count || 0) + 1).padStart(5, '0')}`
      }
    } catch {}

    return `FORM1-${year}-00001`
  }
}
