import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result, Ok, Fail } from '@/core/result/Result'
import { IClaimRepository } from '@/modules/land-acquisition/interfaces/IClaimRepository'
import { dec, iso } from '@/app/api/_lib'
import { db } from '@/lib/db'
import { getDisplayPlotNo, getPlotTypeLabel } from '@/shared/utils/plot.utils'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'
import { createHash } from 'crypto'
import fs from 'fs'
import path from 'path'

export class GetClaimsUseCase implements IUseCase<void, any[]> {
  constructor(private claimRepository: IClaimRepository) {}

  async execute(): Promise<Result<any[]>> {
    try {
      const claims = await this.claimRepository.findAll()
      const owners = await db.land_owner.findMany()
      const landOwnerMap = new Map(owners.map((o: any) => [o.pan_hash?.trim(), o]))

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

      const accountById = new Map<string, any>()
      const accountByOwnerId = new Map<string, any>()
      const accountByPanHash = new Map<string, any>()
      const accountByLegacyHash = new Map<string, any>()
      const decryptedPanMap = new Map<string, string>()

      for (const a of accounts) {
        if (a.id) accountById.set(a.id.toLowerCase().trim(), a)
        if (a.owner_id) accountByOwnerId.set(a.owner_id.toLowerCase().trim(), a)
        if (a.pan_hash) accountByPanHash.set(a.pan_hash.toLowerCase().trim(), a)

        if (a.pan_number_enc) {
          try {
            const plainPan = IdentityCryptoService.decrypt(a.pan_number_enc)
            if (plainPan) {
              const cleanPan = plainPan.trim().toUpperCase()
              decryptedPanMap.set(a.id, cleanPan)
              const legHash = createHash('sha256').update(`PAN:${cleanPan}`).digest('hex').slice(0, 16).toLowerCase()
              accountByLegacyHash.set(legHash, a)
            }
          } catch {}
        }
      }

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
      const proposalMap = new Map(proposals.map((pr: any) => [String(pr.proposal_id), pr]))
      const plotMap = new Map(plots.map((p) => [String(p.schedule_id), p]))

      const photoAttachments = await db.file_attachment.findMany({
        where: {
          OR: [
            { module: 'LAND_LOSER_PHOTO' },
            { module: { contains: 'PHOTO', mode: 'insensitive' } },
          ],
        },
        select: { entity_id: true, file_id: true },
      })
      const photoMap = new Map<string, string>()
      for (const pa of photoAttachments) {
        if (pa.entity_id && pa.file_id) {
          photoMap.set(pa.entity_id, pa.file_id)
        }
      }

      const now = Date.now()

      const result = claims.map((c) => {
        const decls = Array.isArray(c.statutory_declarations) ? (c.statutory_declarations as any[]) : []
        const metaDecl = decls.find((d: any) => d.q_no === 0 || d.date_of_birth || d.village_lgd)
        const owner: any = landOwnerMap.get(c.citizen_id_hash)
        const getDecl = (qNo: number) => decls.find((d: any) => d.q_no === qNo)

        const rawPlots: any[] = Array.isArray(c.form_i_claim_plot) && c.form_i_claim_plot.length > 0
          ? c.form_i_claim_plot
          : (Array.isArray(c.plots) && c.plots.length > 0 ? c.plots : [])

        const mappedPlots = rawPlots.map((cp: any) => {
          const plotInfo = plotMap.get(String(cp.plot_schedule_id))
          const rawNo = cp.plot_no || plotInfo?.plot_no || plotInfo?.plot_number || cp.plot_schedule_id
          const cleanPlotNo = getDisplayPlotNo(rawNo, plotInfo?.state_lgd, plotInfo?.mouza_lgd || plotInfo?.mouza?.mouza_lgd, plotInfo?.plot_ty)
          const shareVal = Number(cp.own_share_acres ?? cp.share_acres ?? 0)
          const proposalObj: any = proposalMap.get(String(plotInfo?.proposal_id))
          const projObj = proposalObj?.project
          return {
            id: cp.id,
            plot_schedule_id: cp.plot_schedule_id,
            project_id: projObj?.id || proposalObj?.proj_cd || plotInfo?.proposal_id || (c as any).project_id || null,
            proposal_id: plotInfo?.proposal_id || null,
            project_name: projObj?.name || (projObj as any)?.proj_name || null,
            plot_no: rawNo,
            display_plot_no: cleanPlotNo,
            khatian_no: cp.khatian_no || '-',
            khatian_type: getPlotTypeLabel(cp.khatian_type || plotInfo?.plot_ty || 'LR'),
            plot_ty: getPlotTypeLabel(plotInfo?.plot_ty || cp.khatian_type || 'LR'),
            own_share_acres: shareVal,
            total_ror_area: Number(cp.total_ror_area ?? 0),
            mouza: plotInfo?.mouza?.mouza_en || (plotInfo?.jl_no ? `JL-${plotInfo.jl_no} Mouza` : "N/A"),
            land_type: plotInfo?.plot_ty === '1' || plotInfo?.plot_ty === 'LR' ? 'Agricultural' : (plotInfo?.plot_ty || "Agricultural"),
            opted_monetary_in_lieu_of_employment: Boolean(cp.opted_monetary_in_lieu_of_employment),
            title_approval_status:
              cp.title_approval_status === 'CLEAR' || cp.title_approval_status === 'APPROVED'
                ? 'APPROVED'
                : (cp.title_approval_status || 'PENDING'),
            legal_searching_doc_id: cp.legal_searching_doc_id || null,
            scrutiny_remarks: cp.scrutiny_remarks || null,
          }
        })

        // Resolve primary fallback plot schedule
        const primarySchedId = mappedPlots[0]?.plot_schedule_id || c.plot_id
        const p = primarySchedId ? plotMap.get(String(primarySchedId)) : null

        // Display string for plot numbers
        let formattedPlotNumber = ''
        if (mappedPlots.length > 0) {
          formattedPlotNumber = mappedPlots.map(mp => mp.display_plot_no).join(', ')
        } else if (p) {
          formattedPlotNumber = getDisplayPlotNo(p.plot_no || p.plot_number || `Plot #${p.schedule_id}`, p.state_lgd, p.mouza_lgd || p.mouza?.mouza_lgd, p.plot_ty)
        } else if (c.plot_id) {
          formattedPlotNumber = `Plot #${c.plot_id}`
        } else {
          formattedPlotNumber = '—'
        }

        // Sum share acres across plots or fallback to claim level
        let totalShareAcres = 0
        if (mappedPlots.length > 0) {
          totalShareAcres = mappedPlots.reduce((acc, mp) => acc + (Number(mp.own_share_acres) || 0), 0)
        } else {
          totalShareAcres = Number(dec(c.own_share_acres) ?? 0)
        }

        // Resolve mouza name
        const mouzaName = mappedPlots[0]?.mouza || p?.mouza?.mouza_en || (p?.jl_no ? `JL-${p.jl_no} Mouza` : "N/A")

        // Resolve khatian nos
        const khatianNoStr = mappedPlots.length > 0
          ? Array.from(new Set(mappedPlots.map(mp => mp.khatian_no).filter((k: string) => k && k !== '-'))).join(', ') || c.khatian_no || '-'
          : (c.khatian_no || '-')

        const submittedAtMs = c.submitted_at
          ? new Date(c.submitted_at).getTime()
          : (c.entry_ts ? new Date(c.entry_ts).getTime() : null)
        const twEnds = c.transparency_window_ends_at
          ? new Date(c.transparency_window_ends_at).getTime()
          : (submittedAtMs ? submittedAtMs + 21 * 86400000 : null)
        const daysRemaining = twEnds ? Math.ceil((twEnds - now) / 86400000) : null

        const primaryProposalObj: any = proposalMap.get(String((p as any)?.proposal_id || mappedPlots[0]?.proposal_id))
        const primaryProjObj = primaryProposalObj?.project
        const primaryProjectId = primaryProjObj?.id || primaryProposalObj?.proj_cd || (p as any)?.proposal_id || (c as any).project_id || mappedPlots[0]?.project_id || null
        const primaryProposalId = (p as any)?.proposal_id || mappedPlots[0]?.proposal_id || (c as any).proposal_id || null
        const primaryProjectName = primaryProjObj?.name || (primaryProjObj as any)?.proj_name || mappedPlots[0]?.project_name || "Kenda Coal Mine Acquisition Project"

        let acc: any = null
        if (c.citizen_id) acc = accountById.get(String(c.citizen_id).toLowerCase().trim())
        if (!acc && c.owner_id) acc = accountByOwnerId.get(String(c.owner_id).toLowerCase().trim())
        if (!acc && c.citizen_id_hash) {
          const h = String(c.citizen_id_hash).toLowerCase().trim()
          acc = accountByPanHash.get(h) || accountByLegacyHash.get(h)
        }
        let metaEpic: string | null = null
        if (c.meta) {
          try {
            const metaObj = typeof c.meta === 'string' ? JSON.parse(c.meta) : c.meta
            metaEpic = metaObj?.epic_no || metaObj?.epicNo || metaObj?.EpicNumber || null
            if (!acc && metaObj?.pan_hash) acc = accountByPanHash.get(String(metaObj.pan_hash).toLowerCase().trim())
            if (!acc && metaObj?.legacy_pan_hash) acc = accountByLegacyHash.get(String(metaObj.legacy_pan_hash).toLowerCase().trim())
            if (!acc && metaObj?.pan) {
              const stdH = IdentityCryptoService.hashPAN(metaObj.pan)?.toLowerCase()
              if (stdH) acc = accountByPanHash.get(stdH)
            }
          } catch {}
        }

        const plainPan = (acc ? decryptedPanMap.get(acc.id) : null) || IdentityCryptoService.decrypt((owner as any)?.pan_number_enc || c.pan_number_enc) || ''
        const maskedPan = plainPan ? IdentityCryptoService.mask(plainPan, 'PAN') : ''
        const photoDocId =
          c.photo_doc_id ||
          photoMap.get(c.id) ||
          (owner as any)?.photo_doc_id ||
          acc?.photo_doc_id ||
          null
        const fatherName = acc?.father_husband_name || (owner as any)?.father_husband_name || c.father_husband_name || ''
        const dob = acc?.date_of_birth || (owner as any)?.date_of_birth || metaDecl?.date_of_birth || (c as any).date_of_birth || ''
        const gender = acc?.gender || (owner as any)?.gender || c.gender || ''
        const claimantName = acc?.full_name || owner?.full_name || c.claimant_name || ''
        const mobileNo = (acc?.mobile_number_enc ? IdentityCryptoService.decrypt(acc.mobile_number_enc) : null) || (owner as any)?.primary_mobile_no || c.primary_mobile_no || ''

        return {
          id: c.id,
          project_id: primaryProjectId,
          proposal_id: primaryProposalId,
          project_name: primaryProjectName,
          claim_code: c.claim_code,
          claimant_name: claimantName,
          father_husband_name: fatherName,
          present_address: (owner as any)?.present_address || c.present_address || '',
          permanent_address: (owner as any)?.permanent_address || c.permanent_address || '',
          epic_no:
            IdentityCryptoService.decrypt((owner as any)?.epic_no_enc || c.epic_no_enc) ||
            c.epic_no ||
            (owner as any)?.epic_no ||
            metaEpic ||
            '',
          epic_no_masked:
            IdentityCryptoService.mask(
              IdentityCryptoService.decrypt((owner as any)?.epic_no_enc || c.epic_no_enc) ||
              c.epic_no ||
              (owner as any)?.epic_no ||
              metaEpic,
              'EPIC'
            ),
          pan_number: plainPan,
          pan_number_masked: maskedPan,
          citizen_id: c.citizen_id || acc?.id || null,
          owner_id: c.owner_id || acc?.owner_id || null,
          entry_by: c.entry_by || null,
          meta: c.meta || null,
          citizen_id_hash: c.citizen_id_hash,
          occupation: (owner as any)?.occupation || c.occupation || '',
          gender: gender,
          date_of_birth: dob,
          nationality: (owner as any)?.nationality || c.nationality || 'Indian',
          religion: (owner as any)?.religion || c.religion || '',
          caste_category: (owner as any)?.caste_category || c.caste_category || '',
          primary_mobile_no: mobileNo,
          photo_doc_id: photoDocId,
          bank_name: (c as any).bank_name || (owner as any)?.bank_name || '',
          bank_branch: (c as any).bank_branch || (owner as any)?.bank_branch || '',
          bank_account_number: (c as any).bank_account_number || (owner as any)?.bank_account_number || '',
          bank_ifsc: (c as any).bank_ifsc || (owner as any)?.bank_ifsc || '',
          passbook_doc_id: c.passbook_doc_id,
          magistrate_affidavit_doc_id: c.magistrate_affidavit_doc_id,
          title_deed_doc_id: c.title_deed_doc_id,
          signed_form_i_doc_id: c.signed_form_i_doc_id || null,
          plot_id: primarySchedId,
          plot_number: formattedPlotNumber,
          mouza: mouzaName,
          state_lgd: String(
            (owner as any)?.state_lgd ||
              metaDecl?.state_lgd ||
              p?.state_lgd ||
              c.state_lgd ||
              "19"
          ),
          district_lgd: String(
            (owner as any)?.district_lgd ||
              metaDecl?.district_lgd ||
              p?.district_lgd ||
              c.district_lgd ||
              "704"
          ),
          block_lgd: String(
            (owner as any)?.block_lgd ||
              metaDecl?.block_lgd ||
              p?.block_lgd ||
              c.block_lgd ||
              "2802"
          ),
          mouza_lgd: String(
            metaDecl?.mouza_lgd ||
              p?.mouza_lgd ||
              p?.mouza?.mouza_lgd ||
              c.mouza_lgd ||
              "2802004"
          ),
          village_lgd: (owner as any)?.village_lgd
            ? String((owner as any).village_lgd)
            : metaDecl?.village_lgd
            ? String(metaDecl.village_lgd)
            : (c as any).village_lgd
            ? String((c as any).village_lgd)
            : "",
          pincode:
            (owner as any)?.pincode || metaDecl?.pincode || c.pincode || "713363",
          land_type: p?.plot_ty || "Agricultural",
          own_share_acres: totalShareAcres,
          khatian_no: khatianNoStr,
          khatian_type: mappedPlots[0]?.khatian_type || 'LR',
          plots: mappedPlots,
          form_i_claim_plot: mappedPlots,
          plot_count: mappedPlots.length > 0 ? mappedPlots.length : 1,
          link_deed_no: c.link_deed_no,
          ownership_date: iso(c.ownership_date),
          transferor_name: c.transferor_name,
          statutory_declarations: decls,
          plot_entries: c.plot_entries || [],
          prior_compensation_received: getDecl(9)?.answer_boolean ?? false,
          prior_compensation_details: getDecl(9)?.details || undefined,
          prior_employment_linked: getDecl(11)?.answer_boolean ?? false,
          prior_employment_details: getDecl(11)?.details || undefined,
          is_free_from_disputes: getDecl(12)?.answer_boolean ?? true,
          dispute_details: getDecl(12)?.details || undefined,
          dispute_doc_id: c.dispute_doc_id || getDecl(12)?.doc_id || undefined,
          dispute_doc_type: c.dispute_doc_type || getDecl(12)?.doc_type || undefined,
          is_free_from_encumbrances: getDecl(13)?.answer_boolean ?? true,
          encumbrance_details: getDecl(13)?.details || undefined,
          can_handover_possession: getDecl(14)?.answer_boolean ?? true,
          possession_reason: getDecl(14)?.details || undefined,
          opted_monetary_in_lieu_of_employment:
            getDecl(15)?.answer_boolean === true ||
            mappedPlots.some((mp: any) => mp.opted_monetary_in_lieu_of_employment === true),
          monetary_opt_reason: getDecl(15)?.details || undefined,
          form_v_eligible: c.form_v_eligible ?? false,
          state:
            c.ecl_approval_status === "APPROVED" ||
            c.ecl_approval_status === "CLEAR" ||
            c.state === "APPROVED" ||
            c.state === "TitleCleared" ||
            (c as any).status === "APPROVED" ||
            (c as any).status === "TitleCleared"
              ? "APPROVED"
              : c.state || "Drafting",
          status:
            c.ecl_approval_status === "APPROVED" ||
            c.ecl_approval_status === "CLEAR" ||
            c.state === "APPROVED" ||
            c.state === "TitleCleared" ||
            (c as any).status === "APPROVED" ||
            (c as any).status === "TitleCleared"
              ? "APPROVED"
              : (c as any).status || c.state || "Drafting",
          ecl_approval_status:
            c.ecl_approval_status === "APPROVED" ||
            c.ecl_approval_status === "CLEAR" ||
            c.state === "APPROVED" ||
            c.state === "TitleCleared" ||
            (c as any).status === "APPROVED" ||
            (c as any).status === "TitleCleared"
              ? "APPROVED"
              : c.ecl_approval_status || "PENDING",
          submitted_at: iso(c.submitted_at),
          transparency_window_ends_at: iso(c.transparency_window_ends_at) || (twEnds ? new Date(twEnds).toISOString() : null),
          daysRemaining,
          entry_ts: c.entry_ts
            ? new Date(c.entry_ts).toISOString()
            : new Date().toISOString(),
        }
      })

      return Ok(result)
    } catch (error: any) {
      return Fail(error.message || 'Failed to load claims')
    }
  }
}
