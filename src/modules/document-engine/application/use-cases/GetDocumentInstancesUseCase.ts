import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result, Ok, Fail } from '@/core/result/Result'
import type { IDocumentInstanceRepository } from '../../domain/IDocumentInstanceRepository'
import type { DocumentSignatureRequirementResolver } from '@/core/document-requirement/DocumentSignatureRequirementResolver'
import type { IClaimRepository } from '@/modules/land-acquisition/interfaces/IClaimRepository'

export interface GetDocumentInstancesDTO {
  templateCode: string
  applicationId?: string
  contextId?: string
}

export interface DocumentInstanceSignatureSummary {
  signed: boolean
  isFullySigned: boolean
  signedCount: number
  totalSignatures: number
  pendingRole: string | null
  role: string | null
  signeeName: string | null
  signedAt: string | null
  rules?: {
    sig_permission: string
    display_order: number
    is_required: boolean
    workflow_state?: string | null
  }[]
  applied?: {
    permission: string
    role?: string
    signedAt?: string
  }[]
}

export interface DocumentInstanceSummaryDTO {
  batchId: string
  instanceId: string
  contextId?: string
  templateCode: string
  status: string
  claimIds: string[]
  claimCodes: string[]
  claimantNames: string[]
  mouza: string
  totalPlots: number
  totalShareAcres: number
  signatureInfo: DocumentInstanceSignatureSummary
  createdAt: string
  // Form III specific fields (inherited from final_fields_json / form_data)
  proposalRef?: string
  boardSanctionNo?: string
  employmentCategory?: string
  nomineeName?: string
  nomineeRelation?: string
  compensationAmount?: string
  landLosers?: any[]
  // Raw fields for generic consumer extension
  finalFields?: Record<string, any>
  formData?: Record<string, any>
}

export class GetDocumentInstancesUseCase
  implements IUseCase<GetDocumentInstancesDTO, DocumentInstanceSummaryDTO[]>
{
  constructor(
    private readonly instanceRepository: IDocumentInstanceRepository,
    private readonly signatureResolver: DocumentSignatureRequirementResolver,
    private readonly claimRepository?: IClaimRepository
  ) {}

  async execute(request: GetDocumentInstancesDTO): Promise<Result<DocumentInstanceSummaryDTO[]>> {
    try {
      const { templateCode, applicationId, contextId } = request

      if (!templateCode || typeof templateCode !== 'string') {
        return Fail('validation.required')
      }

      // 1. Fetch document instances from repository
      const instances = await this.instanceRepository.findManyByTemplateCode(templateCode.trim().toUpperCase())

      if (!instances || instances.length === 0) {
        return Ok([])
      }

      // Filter by applicationId and contextId if provided
      let filteredInstances = applicationId
        ? instances.filter((inst) => inst.application_id === applicationId)
        : instances

      if (contextId) {
        const trimmed = contextId.trim()
        filteredInstances = filteredInstances.filter((inst) => (inst.context_id || '').trim() === trimmed)
      }

      if (filteredInstances.length === 0) {
        return Ok([])
      }

      // 2. Fetch DB signature rules for this template dynamically
      const signatureRules = await this.signatureResolver.getSignatureRules(templateCode)
      const totalSignatures = signatureRules.length

      // 3. Collect unique claim IDs across instances for claim metadata enrichment
      const allClaimIdsSet = new Set<string>()
      for (const inst of filteredInstances) {
        if (inst.application_id) {
          const ids = inst.application_id
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
          ids.forEach((id) => allClaimIdsSet.add(id))
        }
      }

      const allClaimIds = Array.from(allClaimIdsSet)
      let claimMap = new Map<string, any>()

      if (this.claimRepository && allClaimIds.length > 0) {
        try {
          const claims = await this.claimRepository.findByIdsOrCodes(allClaimIds)
          claims.forEach((c: any) => {
            if (c.id) claimMap.set(c.id, c)
            if (c.claim_code) claimMap.set(c.claim_code, c)
          })
        } catch (claimErr) {
          console.warn('[GetDocumentInstancesUseCase] Claim repository enrichment warning:', claimErr)
        }
      }

      // 4. Transform instances to summary DTOs
      const result: DocumentInstanceSummaryDTO[] = []

      for (const inst of filteredInstances) {
        if (!inst.application_id) continue

        const ids = inst.application_id
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)

        const matchedClaims = ids.map((id) => claimMap.get(id)).filter(Boolean)

        const claimCodes = matchedClaims.map((c) => c.claim_code).filter(Boolean)
        const claimantNames = matchedClaims.map((c) => c.claimant_name).filter(Boolean)
        const mouzas = Array.from(new Set(matchedClaims.map((c) => c.mouza || 'N/A')))

        let sumPlots = 0
        let sumAcres = 0

        matchedClaims.forEach((c) => {
          const plotsArr =
            Array.isArray(c.form_i_claim_plot) && c.form_i_claim_plot.length > 0
              ? c.form_i_claim_plot
              : Array.isArray(c.plots) && c.plots.length > 0
              ? c.plots
              : []

          const pCount = plotsArr.length > 0 ? plotsArr.length : Number(c.plot_count || 1)
          sumPlots += pCount

          const claimAcresFromPlots = plotsArr.reduce((acc: number, p: any) => {
            const val = Number(
              p.own_share_acres ?? p.share_area_acres ?? p.share_acres ?? p.acquired_area_acres ?? 0
            )
            return acc + val
          }, 0)

          const claimAcres = claimAcresFromPlots > 0 ? claimAcresFromPlots : Number(c.own_share_acres || 0)
          sumAcres += claimAcres
        })

        // 5. Compute dynamic signature status using DB rules
        const sigs = Array.isArray(inst.signature_data_json)
          ? (inst.signature_data_json as any[])
          : []

        const signedRolePerms = new Set(
          sigs.map((s: any) => (s.sig_permission || s.role || '').toLowerCase())
        )

        const nextPending = signatureRules.find(
          (r) => !signedRolePerms.has((r.sig_permission || '').toLowerCase())
        )

        const isFullySigned = totalSignatures > 0 ? sigs.length >= totalSignatures : sigs.length > 0
        const lastSig = sigs.length > 0 ? sigs[sigs.length - 1] : null

        const signatureInfo: DocumentInstanceSignatureSummary = {
          signed: sigs.length > 0,
          isFullySigned,
          signedCount: sigs.length,
          totalSignatures: totalSignatures > 0 ? totalSignatures : sigs.length,
          pendingRole: isFullySigned ? null : (nextPending?.sig_permission || null),
          role: lastSig?.role || lastSig?.sig_permission || null,
          signeeName: lastSig?.signatureText || lastSig?.userName || null,
          signedAt: lastSig?.signedAt
            ? new Date(lastSig.signedAt).toLocaleDateString('en-IN')
            : null,
          rules: signatureRules.map((r) => ({
            sig_permission: r.sig_permission,
            display_order: r.display_order,
            is_required: r.is_required,
            workflow_state: r.workflow_state ?? null,
          })),
          applied: sigs.map((s: any) => ({
            permission: s.sig_permission || s.permission || s.role || '',
            role: s.role,
            signedAt: s.signedAt,
          })),
        }

        // 6. Extract template-specific fields from final_fields_json or form_data
        const finalFields = (inst.final_fields_json as Record<string, any>) || {}
        const formData = (inst.form_data as Record<string, any>) || {}

        // Fallback for acres/plots from final_fields_json if available
        if (sumAcres === 0 && finalFields.CombinedApprovedArea) {
          sumAcres = Number(finalFields.CombinedApprovedArea) || 0
        }
        if (sumAcres === 0 && finalFields.TotalCompensationAcres) {
          sumAcres = Number(finalFields.TotalCompensationAcres) || 0
        }

        const proposalRef =
          finalFields.ProposalRefNo || formData.ProposalRefNo || `PROP/${templateCode}/${inst.application_id}`
        const boardSanctionNo =
          finalFields.BoardSanctionNo || formData.BoardSanctionNo || `ECL/BOARD/SANCTION/${new Date().getFullYear()}`
        const employmentCategory =
          finalFields.EmploymentCategory || formData.EmploymentCategory || 'Group C / Group D Employment'
        const nomineeName =
          finalFields.NomineeName || formData.NomineeName || (claimantNames[0] || 'Land Loser')
        const nomineeRelation =
          finalFields.NomineeRelation || formData.NomineeRelation || 'Self'
        const compensationAmount =
          finalFields.TotalCompensationAmount || formData.TotalCompensationAmount || 'As Per Statutory Schedule'

        const landLosers = matchedClaims.map((c, i) => {
          const plotsArr =
            Array.isArray(c.form_i_claim_plot) && c.form_i_claim_plot.length > 0
              ? c.form_i_claim_plot
              : Array.isArray(c.plots) && c.plots.length > 0
              ? c.plots
              : []

          const claimAcresFromPlots = plotsArr.reduce((acc: number, p: any) => {
            const val = Number(
              p.own_share_acres ?? p.share_area_acres ?? p.share_acres ?? p.acquired_area_acres ?? 0
            )
            return acc + val
          }, 0)

          const claimAcres = claimAcresFromPlots > 0 ? claimAcresFromPlots : Number(c.own_share_acres || 0)

          return {
            slNo: i + 1,
            claimId: c.id,
            claimCode: c.claim_code,
            claimantName: c.claimant_name,
            fatherName: c.father_husband_name || 'N/A',
            mouza: c.mouza || 'N/A',
            shareAcres: claimAcres,
            employmentCategory,
            nomineeName: matchedClaims.length > 1 ? c.claimant_name : nomineeName,
            nomineeRelation: matchedClaims.length > 1 ? 'Self' : nomineeRelation,
          }
        })

        result.push({
          batchId: inst.application_id,
          instanceId: inst.document_instance_id,
          contextId: inst.context_id || undefined,
          templateCode: inst.template_code,
          status: inst.status || 'DRAFT',
          claimIds: ids,
          claimCodes: claimCodes.length > 0 ? claimCodes : ids,
          claimantNames: claimantNames.length > 0 ? claimantNames : ['Land Loser'],
          mouza: mouzas.join(', '),
          totalPlots: sumPlots > 0 ? sumPlots : 1,
          totalShareAcres: sumAcres,
          signatureInfo,
          createdAt: inst.entry_ts
            ? new Date(inst.entry_ts).toLocaleDateString('en-IN')
            : new Date().toLocaleDateString('en-IN'),
          proposalRef,
          boardSanctionNo,
          employmentCategory,
          nomineeName,
          nomineeRelation,
          compensationAmount,
          landLosers:
            landLosers.length > 0
              ? landLosers
              : [
                  {
                    slNo: 1,
                    claimCode: ids[0],
                    claimantName: claimantNames[0] || 'Land Loser',
                    fatherName: 'N/A',
                    mouza: mouzas[0] || 'N/A',
                    shareAcres: sumAcres,
                    employmentCategory,
                    nomineeName,
                    nomineeRelation,
                  },
                ],
          finalFields,
          formData,
        })
      }

      return Ok(result)
    } catch (error: any) {
      console.error('[GetDocumentInstancesUseCase] Error:', error)
      return Fail(`error.failed_to_fetch_instances: ${error?.message || 'internal'}`)
    }
  }
}
