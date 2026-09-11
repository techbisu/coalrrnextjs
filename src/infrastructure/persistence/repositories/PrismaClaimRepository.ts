import { UserScopeService } from "@/core/authorization/services/UserScopeService";
import { fromGenderCode, toGenderCode } from "@/shared/utils/gender.utils";
import { db } from "@/lib/db";
import { IClaimRepository } from "@/modules/land-acquisition/interfaces/IClaimRepository";
import { IdentityCryptoService } from "@/core/security/IdentityCryptoService";
import { randomUUID } from "crypto";

/**
 * Identity model (M33 cut-over, DB is authoritative):
 *   claims.form_i_claim.owner_id   → master.land_owner.owner_id  (the KYC profile;
 *                                    its pan_hash IS the canonical identity hash)
 *   claims.form_i_claim.citizen_id → citizen.account.id          (the login identity)
 * The old `citizen_id_hash` column no longer exists. Every claim read projects a
 * VIRTUAL `citizen_id_hash` (= owner.pan_hash) so downstream consumers keep their
 * hash-keyed maps working without change.
 */

type ClaimWithOwner = { owner?: { pan_hash?: string | null } | null; citizen?: { id?: string | null; pan_hash?: string | null; pan_number_enc?: string | null; mobile_number_enc?: string | null } | null };

function withVirtualHash<T extends ClaimWithOwner>(claim: T): T & { citizen_id_hash: string | null } {
  return {
    ...claim,
    citizen_id_hash: claim.owner?.pan_hash || (claim as any).citizen?.pan_hash || null,
  };
}

const CLAIM_INCLUDE = {
  owner: true,
  citizen: true,
  form_i_claim_plot: true,
} as const;

export class PrismaClaimRepository implements IClaimRepository {
  async findAll(): Promise<any[]> {
    const claims = await db.form_i_claim.findMany({
      include: {
        ...CLAIM_INCLUDE,
        nominee_pool_contribution: true,
      },
      orderBy: { entry_ts: "desc" },
    });

    // owner.pan_hash is already included via CLAIM_INCLUDE — no separate map needed,
    // but keep a full-profile map for the demographic projection below.
    const losers = await db.land_owner.findMany();
    const loserMap = new Map(losers.map((l: any) => [l.pan_hash, l]));

    const attachments = await db.file_attachment.findMany({
      where: { entity_type: "form_i_claim" },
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

    return claims.map((raw) => {
      const c = withVirtualHash(raw) as any;
      const loser: any = loserMap.get(c.citizen_id_hash);
      const panNo =
        IdentityCryptoService.decrypt((raw as any).citizen?.pan_number_enc) ||
        (raw as any).citizen?.pan_hash ||
        (raw as any).owner?.pan_hash ||
        null;
      const epicNo =
        IdentityCryptoService.decrypt(c.epic_no_enc) ||
        IdentityCryptoService.decrypt(loser?.epic_no_enc) ||
        null;
      const mobileNo =
        IdentityCryptoService.decrypt((raw as any).citizen?.mobile_number_enc) ||
        null;

      return {
        ...c,
        owner: undefined,
        citizen: undefined,
        full_name: (raw as any).citizen?.full_name || null,
        claimant_name: (raw as any).citizen?.full_name || null,
        father_husband_name: (raw as any).citizen?.father_husband_name || null,
        present_address: c.present_address || loser?.present_address || null,
        permanent_address: c.permanent_address || loser?.permanent_address || c.present_address || null,
        occupation: c.occupation || loser?.occupation || null,
        gender: fromGenderCode((raw as any).citizen?.gender || null),
        nationality: c.nationality || loser?.nationality || "Indian",
        religion: c.religion || loser?.religion || null,
        caste_category: c.caste_category || loser?.caste_category || null,
        primary_mobile_no: mobileNo,
        pan_number: panNo,
        epic_no: epicNo,
        status: c.status || (c as any).state || "Drafting",
        state: c.status || (c as any).state || "Drafting",
        date_of_birth: (raw as any).citizen?.date_of_birth || null,
        bank_name: c.bank_name || null,
        bank_branch: c.bank_branch || null,
        bank_account_number: c.bank_account_number || null,
        bank_ifsc: c.bank_ifsc || null,
        state_lgd: c.state_lgd || loser?.state_lgd || null,
        district_lgd: c.district_lgd || loser?.district_lgd || null,
        block_lgd: c.block_lgd || loser?.block_lgd || null,
        village_lgd: c.village_lgd || loser?.village_lgd || null,
        pincode: c.pincode || loser?.pincode || null,
        signed_form_i_doc_id:
          signedAttachmentMap.get(c.id) || c.signed_form_i_doc_id || null,
        dispute_doc_id:
          disputeAttachmentMap.get(c.id) || c.dispute_doc_id || null,
        dispute_doc_type: c.dispute_doc_type || null,
        form_i_claim_plot: (c.form_i_claim_plot || []).map((p: any) => ({
          ...p,
          opted_monetary_in_lieu: Boolean(p.opted_monetary_in_lieu),
          opted_monetary_in_lieu_of_employment: Boolean(p.opted_monetary_in_lieu),
        })),
        plots: (c.form_i_claim_plot || []).map((p: any) => ({
          ...p,
          opted_monetary_in_lieu: Boolean(p.opted_monetary_in_lieu),
          opted_monetary_in_lieu_of_employment: Boolean(p.opted_monetary_in_lieu),
        })),
        opted_monetary_in_lieu_of_employment: (c.form_i_claim_plot || []).some((p: any) => Boolean(p.opted_monetary_in_lieu)),
      };
    });
  }

  async findById(id: string): Promise<any | null> {
    const claim = await db.form_i_claim.findUnique({
      where: { id },
      include: CLAIM_INCLUDE,
    });
    if (!claim) return null;
    const c = withVirtualHash(claim) as any;
    const land_loser_master = c.citizen_id_hash
      ? await db.land_owner.findUnique({
          where: { pan_hash: c.citizen_id_hash },
        })
      : null;
    const attachments = await db.file_attachment.findMany({
      where: { entity_type: "form_i_claim", entity_id: id },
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
    const q15 = decls.find((d: any) => d.q_no === 15);
    const panNo =
      IdentityCryptoService.decrypt((claim as any).citizen?.pan_number_enc) ||
      (claim as any).citizen?.pan_hash ||
      (claim as any).owner?.pan_hash ||
      null;
    const epicNo =
      IdentityCryptoService.decrypt(c.epic_no_enc) ||
      IdentityCryptoService.decrypt(land_loser_master?.epic_no_enc) ||
      null;
    const mobileNo =
      IdentityCryptoService.decrypt((claim as any).citizen?.mobile_number_enc) ||
      null;

    const mappedPlots = (c.form_i_claim_plot || []).map((p: any) => ({
      ...p,
      opted_monetary_in_lieu: Boolean(p.opted_monetary_in_lieu),
      opted_monetary_in_lieu_of_employment: Boolean(p.opted_monetary_in_lieu),
    }));

    return {
      ...c,
      owner: undefined,
      citizen: undefined,
      land_loser_master,
      full_name: (claim as any).citizen?.full_name || null,
      claimant_name: (claim as any).citizen?.full_name || null,
      father_husband_name: (claim as any).citizen?.father_husband_name || null,
      present_address: c.present_address || land_loser_master?.present_address || null,
      permanent_address: c.permanent_address || land_loser_master?.permanent_address || c.present_address || null,
      occupation: c.occupation || land_loser_master?.occupation || null,
      gender: fromGenderCode((claim as any).citizen?.gender || null),
      nationality: c.nationality || land_loser_master?.nationality || "Indian",
      religion: c.religion || land_loser_master?.religion || null,
      caste_category: c.caste_category || land_loser_master?.caste_category || null,
      primary_mobile_no: mobileNo,
      pan_number: panNo,
      epic_no: epicNo,
      bank_name: c.bank_name || null,
      bank_branch: c.bank_branch || null,
      bank_account_number: c.bank_account_number || null,
      bank_ifsc: c.bank_ifsc || null,
      status: c.status || (c as any).state || "Drafting",
      state: c.status || (c as any).state || "Drafting",
      date_of_birth: (claim as any).citizen?.date_of_birth || null,
      village_lgd: c.village_lgd ? String(c.village_lgd) : (land_loser_master?.village_lgd ? String(land_loser_master.village_lgd) : (metaDecl?.village_lgd ? String(metaDecl.village_lgd) : null)),
      state_lgd: c.state_lgd ? String(c.state_lgd) : (land_loser_master?.state_lgd ? String(land_loser_master.state_lgd) : (metaDecl?.state_lgd ? String(metaDecl.state_lgd) : null)),
      district_lgd: c.district_lgd ? String(c.district_lgd) : (land_loser_master?.district_lgd ? String(land_loser_master.district_lgd) : (metaDecl?.district_lgd ? String(metaDecl.district_lgd) : null)),
      block_lgd: c.block_lgd ? String(c.block_lgd) : (land_loser_master?.block_lgd ? String(land_loser_master.block_lgd) : (metaDecl?.block_lgd ? String(metaDecl.block_lgd) : null)),
      mouza_lgd: metaDecl?.mouza_lgd ? String(metaDecl.mouza_lgd) : null,
      pincode: c.pincode || land_loser_master?.pincode || metaDecl?.pincode || null,
      signed_form_i_doc_id:
        signedAtt?.file_id || c.signed_form_i_doc_id || null,
      dispute_doc_id: disputeAtt?.file_id || q12?.doc_id || null,
      dispute_doc_type: q12?.doc_type || null,
      form_i_claim_plot: mappedPlots,
      plots: mappedPlots,
      opted_monetary_in_lieu_of_employment:
        mappedPlots.some((p: any) => p.opted_monetary_in_lieu) ||
        Boolean(q15?.answer_boolean),
    };
  }

  async findByCitizenAndPlot(
    citizen_id_hash: string,
    plot_id: string,
  ): Promise<any | null> {
    return db.form_i_claim.findFirst({
      where: {
        OR: [
          { citizen: { pan_hash: citizen_id_hash } },
          { owner: { pan_hash: citizen_id_hash } },
        ],
        form_i_claim_plot: {
          some: {
            OR: [{ plot_schedule_id: plot_id }, { plot_no: plot_id }],
          },
        },
      },
      include: CLAIM_INCLUDE,
    });
  }

  async create(data: any): Promise<any> {
    const {
      plots,
      owner_id,
      citizen_id,
      owner,
      citizen,
    } = data;

    const payload: any = {
      id: (data.id && String(data.id).trim()) || randomUUID(),
      claim_code: data.claim_code,
      acq_mode_id: data.acq_mode_id ? BigInt(String(data.acq_mode_id)) : undefined,
      intake_mode: data.intake_mode || "PORTAL",
      claim_source: data.claim_source || "CITIZEN",
      payee_type: data.payee_type || "INDIVIDUAL",
      ownership_source: data.ownership_source || "RECORDED_OWNER",
      status: data.status || data.state || (data.signed_form_i_doc_id ? "UnitSubmitted" : "Drafting"),
      submitted_at: data.submitted_at ? new Date(data.submitted_at) : new Date(),
      transparency_window_ends_at: data.transparency_window_ends_at
        ? new Date(data.transparency_window_ends_at)
        : new Date(Date.now() + 21 * 24 * 60 * 60 * 1000),
      entry_by: data.entry_by || "system",
      updt_by: data.updt_by || "system",

      // Personal / Demographic Info
      nationality: data.nationality || "Indian",
      religion: data.religion || null,
      caste_category: data.caste_category || null,
      occupation: data.occupation || null,
      epic_no_enc: data.epic_no_enc || null,
      present_address: data.present_address || null,
      permanent_address: data.permanent_address || null,

      // LGD / Address Info
      state_lgd: data.state_lgd ? String(data.state_lgd) : null,
      district_lgd: data.district_lgd ? String(data.district_lgd) : null,
      block_lgd: data.block_lgd ? String(data.block_lgd) : null,
      village_lgd: data.village_lgd ? String(data.village_lgd) : null,
      pincode: data.pincode ? String(data.pincode) : null,

      // Bank Info
      bank_name: data.bank_name || null,
      bank_branch: data.bank_branch || null,
      bank_account_number: data.bank_account_number || null,
      bank_ifsc: data.bank_ifsc || null,

      // Document attachments & Declarations
      photo_doc_id: data.photo_doc_id || null,
      passbook_doc_id: data.passbook_doc_id || null,
      form_v_eligible: Boolean(data.form_v_eligible),
      magistrate_affidavit_doc_id: data.magistrate_affidavit_doc_id || null,
      title_deed_doc_id: data.title_deed_doc_id || null,
      signed_form_i_doc_id: data.signed_form_i_doc_id || null,
      dispute_doc_id: data.dispute_doc_id || null,
      dispute_doc_type: data.dispute_doc_type || null,
      statutory_declarations: data.statutory_declarations || null,

      ...(citizen_id ? { citizen: { connect: { id: citizen_id } } } : {}),
      ...(owner_id ? { owner: { connect: { owner_id } } } : {}),
      ...(plots && Array.isArray(plots) && plots.length > 0
        ? {
            form_i_claim_plot: {
              create: plots.map((p: any) => ({
                id: randomUUID(),
                plot_schedule_id: p.plot_schedule_id || p.plot_id || null,
                plot_no: p.plot_no || p.plot_id || null,
                khatian_no: p.khatian_no || null,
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
                  p.opted_monetary_in_lieu_of_employment === true ||
                  p.opted_monetary_in_lieu === true ||
                  p.opted_monetary_in_lieu_of_employment === 1 ||
                  p.opted_monetary_in_lieu === 1 ||
                  String(p.opted_monetary_in_lieu_of_employment).toLowerCase() === "true" ||
                  String(p.opted_monetary_in_lieu).toLowerCase() === "true" ||
                  String(p.opted_monetary_in_lieu_of_employment) === "1" ||
                  String(p.opted_monetary_in_lieu) === "1",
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
      opted_monetary_in_lieu,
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
            p.opted_monetary_in_lieu_of_employment === true ||
            p.opted_monetary_in_lieu === true ||
            p.opted_monetary_in_lieu_of_employment === 1 ||
            p.opted_monetary_in_lieu === 1 ||
            String(p.opted_monetary_in_lieu_of_employment).toLowerCase() === "true" ||
            String(p.opted_monetary_in_lieu).toLowerCase() === "true" ||
            String(p.opted_monetary_in_lieu_of_employment) === "1" ||
            String(p.opted_monetary_in_lieu) === "1";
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
            p.opted_monetary_in_lieu_of_employment === true ||
            p.opted_monetary_in_lieu_of_employment === 1 ||
            String(p.opted_monetary_in_lieu_of_employment).toLowerCase() === "true" ||
            String(p.opted_monetary_in_lieu_of_employment) === "1"
        ) || opted_monetary_in_lieu_of_employment === true;
    } else if (opted_monetary_in_lieu_of_employment !== undefined) {
      isOptedMonetary = opted_monetary_in_lieu_of_employment === true;
    } else {
      const q15Existing = existingDecls.find((d: any) => d.q_no === 15);
      isOptedMonetary = q15Existing?.answer_boolean ?? false;
    }

    const statutory_declarations = [
      {
        q_no: 9,
        answer_boolean: prior_compensation_received ?? false,
        details: prior_compensation_details || null,
        question:
          "If any compensation has been received earlier for these plots of lands from ECL or any other Authority by him/her or his/her family? If so, give details:",
      },
      {
        q_no: 11,
        answer_boolean: prior_employment_linked ?? false,
        details: prior_employment_details || null,
        question:
          "If any part of these plots was included in another employment in ECL? If so, give details:",
      },
      {
        q_no: 12,
        answer_boolean: is_free_from_disputes ?? true,
        details: dispute_details || null,
        doc_id: dispute_doc_id || null,
        doc_type: dispute_doc_type || null,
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
      statutory_declarations,
      updt_by: "system",
      updt_ts: new Date(),
    };

    if (data.nationality !== undefined) updatePayload.nationality = data.nationality;
    if (data.religion !== undefined) updatePayload.religion = data.religion;
    if (data.caste_category !== undefined) updatePayload.caste_category = data.caste_category;
    if (data.occupation !== undefined) updatePayload.occupation = data.occupation;
    if (data.epic_no_enc !== undefined) updatePayload.epic_no_enc = data.epic_no_enc;
    if (data.present_address !== undefined) updatePayload.present_address = data.present_address;
    if (data.permanent_address !== undefined) updatePayload.permanent_address = data.permanent_address;
    if ((data.state_lgd || state_lgd) !== undefined) updatePayload.state_lgd = data.state_lgd || state_lgd;
    if ((data.district_lgd || district_lgd) !== undefined) updatePayload.district_lgd = data.district_lgd || district_lgd;
    if ((data.block_lgd || block_lgd) !== undefined) updatePayload.block_lgd = data.block_lgd || block_lgd;
    if ((data.village_lgd || village_lgd) !== undefined) updatePayload.village_lgd = data.village_lgd || village_lgd;
    if ((data.pincode || pincode) !== undefined) updatePayload.pincode = data.pincode || pincode;
    if (data.bank_name !== undefined) updatePayload.bank_name = data.bank_name;
    if (data.bank_branch !== undefined) updatePayload.bank_branch = data.bank_branch;
    if (data.bank_account_number !== undefined) updatePayload.bank_account_number = data.bank_account_number;
    if (data.bank_ifsc !== undefined) updatePayload.bank_ifsc = data.bank_ifsc;
    if (data.signed_form_i_doc_id !== undefined) updatePayload.signed_form_i_doc_id = data.signed_form_i_doc_id;
    if (data.dispute_doc_id !== undefined) updatePayload.dispute_doc_id = data.dispute_doc_id;
    if (data.dispute_doc_type !== undefined) updatePayload.dispute_doc_type = data.dispute_doc_type;
    if (data.photo_doc_id !== undefined) updatePayload.photo_doc_id = data.photo_doc_id;
    if (data.passbook_doc_id !== undefined) updatePayload.passbook_doc_id = data.passbook_doc_id;
    if (data.title_deed_doc_id !== undefined) updatePayload.title_deed_doc_id = data.title_deed_doc_id;
    if (data.magistrate_affidavit_doc_id !== undefined) updatePayload.magistrate_affidavit_doc_id = data.magistrate_affidavit_doc_id;
    if (data.form_v_eligible !== undefined) updatePayload.form_v_eligible = Boolean(data.form_v_eligible);

    if (data.status !== undefined || data.state !== undefined) {
      updatePayload.status = data.status || data.state;
    } else if (data.signed_form_i_doc_id) {
      updatePayload.status = "UnitSubmitted";
    }

    if (data.citizen_id) updatePayload.citizen = { connect: { id: data.citizen_id } };
    if (data.owner_id) updatePayload.owner = { connect: { owner_id: data.owner_id } };

    const updatedClaim = await db.form_i_claim.update({
      where: { id },
      data: updatePayload,
      include: CLAIM_INCLUDE,
    });
    const c = withVirtualHash(updatedClaim) as any;

    if (c.citizen_id_hash) {
      const loserUpdate: Record<string, any> = {
        updt_ts: BigInt(Math.floor(Date.now() / 1000)),
      };
      if (data.claimant_name) loserUpdate.full_name = data.claimant_name;
      if (data.father_husband_name)
        loserUpdate.father_husband_name = data.father_husband_name;
      if (data.present_address)
        loserUpdate.present_address = data.present_address;
      if (data.permanent_address)
        loserUpdate.permanent_address = data.permanent_address;
      if (data.occupation) loserUpdate.occupation = data.occupation;
      if (data.gender) loserUpdate.gender = toGenderCode(data.gender);
      if (data.nationality) loserUpdate.nationality = data.nationality;
      if (data.religion) loserUpdate.religion = data.religion;
      if (data.caste_category) loserUpdate.caste_category = data.caste_category;
      if (data.photo_doc_id) loserUpdate.photo_doc_id = data.photo_doc_id;
      if (state_lgd || data.state_lgd)
        loserUpdate.state_lgd = state_lgd || data.state_lgd;
      if (district_lgd || data.district_lgd)
        loserUpdate.district_lgd = district_lgd || data.district_lgd;
      if (block_lgd || data.block_lgd)
        loserUpdate.block_lgd = block_lgd || data.block_lgd;
      if (village_lgd || data.village_lgd)
        loserUpdate.village_lgd = village_lgd || data.village_lgd;
      if (pincode || data.pincode)
        loserUpdate.pincode = pincode || data.pincode;

      await db.land_owner.updateMany({
        where: { pan_hash: c.citizen_id_hash },
        data: loserUpdate,
      }).catch(() => {});
    }

    await syncFileAttachments(id, data);
    return { ...c, owner: undefined, citizen: undefined };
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
          entity_type: "form_i_claim",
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
            id: randomUUID(),
            file_id: doc.fileId,
            entity_type: "form_i_claim",
            entity_id: claimId,
            module: doc.module,
            attached_by: "system",
            updt_ts: new Date(),
          },
        });
      } else {
        await db.file_attachment.update({
          where: { id: existing.id },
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
