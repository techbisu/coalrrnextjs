import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result, Ok, Fail } from '@/core/result/Result'
import { IClaimRepository } from '@/modules/land-acquisition/interfaces/IClaimRepository'
import { ScopeEnforcement, type EffectiveScope } from '@/core/authorization/services/ScopeEnforcement'
import { dec, iso } from '@/app/api/_lib'
import { db } from '@/lib/db'
import { getDisplayPlotNo } from '@/shared/utils/plot.utils'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'

export interface GetClaimsContext {
  /** Org scope of the requesting user (from auth.user.scope). Omitted = unrestricted. */
  scope?: EffectiveScope | null
}

export class GetClaimsUseCase implements IUseCase<GetClaimsContext | void, any[]> {
  constructor(private claimRepository: IClaimRepository) {}

  async execute(ctx?: GetClaimsContext): Promise<Result<any[]>> {
    try {
      const claims = await this.claimRepository.findAll()
      const landLosers = await db.land_owner.findMany()
      const landLoserMap = new Map(landLosers.map((l: any) => [l.pan_hash, l]))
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

      const now = Date.now()

      const result = claims.map((c) => {
        const decls = Array.isArray(c.statutory_declarations) ? (c.statutory_declarations as any[]) : []
        const metaDecl = decls.find((d: any) => d.q_no === 0 || d.date_of_birth || d.village_lgd)
        const loser: any = landLoserMap.get(c.citizen_id_hash)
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
            own_share_acres: shareVal,
            total_ror_area: Number(cp.total_ror_area ?? 0),
            mouza: plotInfo?.mouza?.mouza_en || (plotInfo?.jl_no ? `JL-${plotInfo.jl_no} Mouza` : "N/A"),
            land_type: plotInfo?.plot_ty === '1' || plotInfo?.plot_ty === 'LR' ? 'Agricultural' : (plotInfo?.plot_ty || "Agricultural"),
            opted_monetary_in_lieu_of_employment: Boolean(cp.opted_monetary_in_lieu_of_employment),
            title_approval_status: cp.title_approval_status || 'PENDING',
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

        const twEnds = c.transparency_window_ends_at
          ? new Date(c.transparency_window_ends_at).getTime()
          : null
        const daysRemaining = twEnds ? Math.ceil((twEnds - now) / 86400000) : null

        const primaryProposalObj: any = proposalMap.get(String((p as any)?.proposal_id || mappedPlots[0]?.proposal_id))
        const primaryProjObj = primaryProposalObj?.project
        const primaryProjectId = primaryProjObj?.id || primaryProposalObj?.proj_cd || (p as any)?.proposal_id || (c as any).project_id || mappedPlots[0]?.project_id || null
        const primaryProposalId = (p as any)?.proposal_id || mappedPlots[0]?.proposal_id || (c as any).proposal_id || null
        const primaryProjectName = primaryProjObj?.name || (primaryProjObj as any)?.proj_name || mappedPlots[0]?.project_name || "Kenda Coal Mine Acquisition Project"

        return {
          id: c.id,
          entry_by: c.entry_by,
          citizen_id: c.citizen_id ?? null,
          owner_id: c.owner_id ?? null,
          project_id: primaryProjectId,
          proposal_id: primaryProposalId,
          project_name: primaryProjectName,
          claim_code: c.claim_code,
          claimant_name: c.full_name || (c as any).citizen?.full_name || c.claimant_name || '',
          full_name: c.full_name || (c as any).citizen?.full_name || c.claimant_name || '',
          father_husband_name: c.father_husband_name || (c as any).citizen?.father_husband_name || '',
          present_address: c.present_address || loser?.present_address || '',
          permanent_address: c.permanent_address || loser?.permanent_address || c.present_address || '',
          epic_no: c.epic_no || IdentityCryptoService.decrypt(c.epic_no_enc || loser?.epic_no_enc) || '',
          epic_no_masked: IdentityCryptoService.mask(c.epic_no || IdentityCryptoService.decrypt(c.epic_no_enc || loser?.epic_no_enc), 'EPIC'),
          pan_number: c.pan_number || IdentityCryptoService.decrypt((c as any).citizen?.pan_number_enc) || c.pan_hash || loser?.pan_hash || '',
          pan_number_masked: IdentityCryptoService.mask(c.pan_number || IdentityCryptoService.decrypt((c as any).citizen?.pan_number_enc) || c.pan_hash || loser?.pan_hash, 'PAN'),
          citizen_id_hash: c.citizen_id_hash,
          occupation: c.occupation || loser?.occupation || '',
          gender: c.gender || (c as any).citizen?.gender || '',
          date_of_birth:
            c.date_of_birth ||
            (c as any).citizen?.date_of_birth ||
            metaDecl?.date_of_birth ||
            "",
          nationality: c.nationality || loser?.nationality || 'Indian',
          religion: c.religion || loser?.religion || '',
          caste_category: c.caste_category || loser?.caste_category || '',
          primary_mobile_no: c.primary_mobile_no || IdentityCryptoService.decrypt((c as any).citizen?.mobile_number_enc) || '',
          photo_doc_id: loser?.photo_doc_id || c.photo_doc_id,
          bank_name: c.bank_name || '',
          bank_branch: c.bank_branch || loser?.bank_branch || '',
          bank_account_number: c.bank_account_number || loser?.bank_account_number || '',
          bank_ifsc: c.bank_ifsc || loser?.bank_ifsc || '',
          passbook_doc_id: c.passbook_doc_id,
          magistrate_affidavit_doc_id: c.magistrate_affidavit_doc_id,
          title_deed_doc_id: c.title_deed_doc_id,
          signed_form_i_doc_id: c.signed_form_i_doc_id || null,
          plot_id: primarySchedId,
          plot_number: formattedPlotNumber,
          mouza: mouzaName,
          state_lgd: String(
            c.state_lgd ||
              loser?.state_lgd ||
              metaDecl?.state_lgd ||
              p?.state_lgd ||
              "19"
          ),
          district_lgd: String(
            c.district_lgd ||
              loser?.district_lgd ||
              metaDecl?.district_lgd ||
              p?.district_lgd ||
              "704"
          ),
          block_lgd: String(
            c.block_lgd ||
              loser?.block_lgd ||
              metaDecl?.block_lgd ||
              p?.block_lgd ||
              "2802"
          ),
          village_lgd: String(
            c.village_lgd ||
              loser?.village_lgd ||
              metaDecl?.village_lgd ||
              "2802004"
          ),
          pincode: c.pincode || loser?.pincode || metaDecl?.pincode || '',
          mouza_lgd: String(
            metaDecl?.mouza_lgd ||
              p?.mouza_lgd ||
              p?.mouza?.mouza_lgd ||
              c.mouza_lgd ||
              "2802004"
          ),
          land_type: p?.plot_ty || "Agricultural",
          own_share_acres: totalShareAcres,
          khatian_no: khatianNoStr,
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
          status: c.ecl_approval_status === "APPROVED" ? "APPROVED" : c.status || c.state || "Drafting",
          state: c.ecl_approval_status === "APPROVED" ? "APPROVED" : c.status || c.state || "Drafting",
          ecl_approval_status: c.ecl_approval_status || "PENDING",
          submitted_at: iso(c.submitted_at),
          transparency_window_ends_at: iso(c.transparency_window_ends_at),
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
