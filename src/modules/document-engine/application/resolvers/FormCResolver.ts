import { IDocumentResolver, DocumentResolverResult } from '../../domain/IDocumentResolver'
import {
  FormCClaimPlotProjection,
  FormCClaimProjection,
  FormCContributionProjection,
  FormCLandOwnerProjection,
  FormCPafFamilyProjection,
  FormCPlotScheduleProjection,
  FormCProposalProjection,
  IDocumentQueryService,
} from '../queries/IDocumentQueryService'
import { getDisplayPlotNo } from '@/shared/utils/plot.utils'
import { formatFixedNumber, maskAadhaar } from '@/lib/utils/formatters'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'
import { FORM_C_CONFIG } from '@/core/config/document-engine.config'

/**
 * FormCResolver — Statutory Form-C Certificate of Relationship Verification
 * (Scrutiny Certificate of Unit Personnel Officer & Area Personnel Manager)
 *
 * Implements CIL R&R Policy / ECL SOP Form-C aligned with Form-C-Template.docx:
 * - Consumes IDocumentQueryService.getFormCContext via constructor DI (zero direct Prisma calls)
 * - Emits all 28 canonical Form-C-Template.docx placeholder keys + Status / ApplicationId / ApplicationCode
 * - Supports context.form_data overrides for editable scrutiny/verification items
 * - Eliminates hardcoded demographic/qualification defaults and synthetic family/schedule rows
 */
export class FormCResolver implements IDocumentResolver {
  constructor(private readonly queryService?: IDocumentQueryService) {}

  async resolve(
    applicationId: string,
    context?: Record<string, any>
  ): Promise<DocumentResolverResult> {
    if (!this.queryService) {
      throw new Error('QueryService not injected into FormCResolver')
    }

    const rawContext = context && typeof context === 'object' ? context : {}
    const nestedFormData =
      rawContext.form_data && typeof rawContext.form_data === 'object'
        ? (rawContext.form_data as Record<string, any>)
        : {}
    const formData: Record<string, any> = { ...rawContext, ...nestedFormData }
    const cleanId = String(applicationId || '').trim()

    try {
      const batch = await this.queryService.getFormCContext(cleanId)

      if (!batch) {
        return this.buildEmptyResult(FORM_C_CONFIG.notFoundStatus, cleanId, formData)
      }

      const {
        application,
        pool,
        project,
        claimsById,
        ownersById,
        plotSchedulesById,
        proposalsById,
        pafFamily,
      } = batch

      const formV = this.asObject(application?.form_v_data)
      const formVI = this.asObject(application?.form_vi_data)
      const formC = this.asObject(application?.form_c_data)
      const screening = this.asObject(application?.screening_data)
      const pafSocio = this.asObject(pafFamily?.socioeconomic)

      const contributions = pool?.contributions ?? []
      const getContribClaim = (c: FormCContributionProjection): FormCClaimProjection | null => {
        const claimId = c.form_i_claim_id ?? c.share_register?.claim_id ?? ''
        return claimId ? (claimsById[claimId] ?? null) : null
      }

      const claimsList = Object.values(claimsById)
      const primaryClaim: FormCClaimProjection | null =
        contributions.map(getContribClaim).find((cl): cl is FormCClaimProjection => cl != null) ??
        claimsList[0] ??
        null

      const primaryOwnerId =
        pool?.owner_id ??
        primaryClaim?.owner_id ??
        contributions[0]?.share_register?.owner_id ??
        contributions[0]?.owner_id ??
        application?.nominee_owner_id ??
        null
      const landOwner: FormCLandOwnerProjection | null =
        (primaryOwnerId ? ownersById[primaryOwnerId] : null) ??
        pool?.land_owner ??
        Object.values(ownersById)[0] ??
        null

      const primaryProposal: FormCProposalProjection | null =
        contributions
          .map((c) => (c.share_register?.proposal_id ? proposalsById[c.share_register.proposal_id] : null))
          .find((pr): pr is FormCProposalProjection => pr != null) ??
        Object.values(proposalsById)[0] ??
        null

      const primaryProjectMine =
        project?.mines?.find((m) => m.is_primary) ?? project?.mines?.[0] ?? null

      const unitName =
        this.pickNonEmpty(
          formData.UnitName,
          formData.unit_name,
          primaryProposal?.mine?.mine_en,
          primaryProjectMine?.mine_en,
          project?.proj_nm,
          primaryProposal?.mine_cd,
          primaryProjectMine?.mine_cd,
          project?.proj_cd,
          application?.proj_cd,
          pool?.proj_cd
        ) ?? FORM_C_CONFIG.emptyRefLabel

      const areaName =
        this.pickNonEmpty(
          formData.AreaName,
          formData.area_name,
          primaryProposal?.area?.area_en,
          primaryProjectMine?.area_en,
          primaryProposal?.area_cd,
          primaryProjectMine?.area_cd
        ) ?? FORM_C_CONFIG.emptyRefLabel

      const nomineeName =
        this.pickNonEmpty(
          formData.NomineeName,
          formData.nominee_name,
          formC.candidate_name,
          formC.nominee_name,
          formV.NomineeName,
          formV.nominee_name,
          application?.nominee_name,
          pool?.nominee_name
        ) ?? FORM_C_CONFIG.notAvailableLabel

      const nomineeFatherName =
        this.pickNonEmpty(
          formData.NomineeFatherName,
          formData.nominee_father_name,
          formData.father_husband_name,
          formData.FatherHusbandName,
          formC.nominee_father_name,
          formC.father_husband_name,
          formC.candidate_father_husband,
          formV.NomineeFatherName,
          formV.FatherHusbandName,
          formV.father_husband_name,
          formV.father_name,
          formVI.FatherHusbandName,
          formVI.father_husband_name
        ) ?? FORM_C_CONFIG.emptyRefLabel

      const presentAddress =
        this.pickNonEmpty(
          formData.PresentAddress,
          formData.present_address,
          formC.present_address,
          formV.PresentAddress,
          formV.present_address,
          application?.nominee_address,
          landOwner?.present_address,
          primaryClaim?.present_address
        ) ?? FORM_C_CONFIG.emptyRefLabel

      const permanentAddress =
        this.pickNonEmpty(
          formData.PermanentAddress,
          formData.permanent_address,
          formC.permanent_address,
          formV.PermanentAddress,
          formV.permanent_address,
          landOwner?.permanent_address,
          primaryClaim?.permanent_address,
          presentAddress !== FORM_C_CONFIG.emptyRefLabel ? presentAddress : null
        ) ?? FORM_C_CONFIG.emptyRefLabel

      const decryptedClaimEpic = primaryClaim?.epic_no_enc
        ? IdentityCryptoService.decrypt(primaryClaim.epic_no_enc)
        : null
      const voterCardNo =
        this.pickNonEmpty(
          formData.VoterCardNo,
          formData.voter_card_no,
          formData.epic_no,
          formC.voter_card_no,
          formC.epic_no,
          formV.VoterCardNo,
          formV.EpicNo,
          formV.voter_epic,
          decryptedClaimEpic
        ) ?? FORM_C_CONFIG.emptyRefLabel

      const pafAadhaarLast4 = this.resolvePafAadhaarLast4(pafFamily, nomineeName)
      const decryptedFormAadhaar = this.decryptFirstNonEmpty(
        formData.aadhaar_no_enc,
        formC.aadhaar_no_enc,
        formV.aadhaar_no_enc
      )
      const rawAadhaarCandidate = this.pickNonEmpty(
        formData.AadhaarNo,
        formData.aadhaar_no,
        formData.nominee_aadhaar,
        decryptedFormAadhaar,
        formC.aadhaar_no,
        formV.AadhaarNo,
        formV.aadhaar_no,
        pafAadhaarLast4
      )
      const resolvedPlainAadhaar =
        rawAadhaarCandidate &&
        rawAadhaarCandidate.length > 24 &&
        !rawAadhaarCandidate.includes('•')
          ? IdentityCryptoService.decrypt(rawAadhaarCandidate) ?? rawAadhaarCandidate
          : rawAadhaarCandidate
      const aadhaarNo = resolvedPlainAadhaar
        ? maskAadhaar(resolvedPlainAadhaar)
        : FORM_C_CONFIG.emptyRefLabel

      const rawGender = this.pickNonEmpty(
        formData.Gender,
        formData.gender,
        formC.gender,
        formV.Gender,
        formV.gender,
        application?.nominee_gender
      )
      const gender = this.resolveGenderLabel(rawGender)

      const nationality =
        this.pickNonEmpty(
          formData.Nationality,
          formData.nationality,
          formC.nationality,
          formV.Nationality,
          formV.nationality,
          landOwner?.nationality,
          primaryClaim?.nationality,
          pafSocio.nationality
        ) ?? FORM_C_CONFIG.defaultNationality

      const religion =
        this.pickNonEmpty(
          formData.Religion,
          formData.religion,
          formC.religion,
          formV.Religion,
          formV.religion,
          landOwner?.religion,
          primaryClaim?.religion,
          pafSocio.religion
        ) ?? FORM_C_CONFIG.emptyRefLabel

      const educationalQualification =
        this.pickNonEmpty(
          formData.EducationalQualification,
          formData.educational_qualification,
          formC.educational_qualification,
          application?.nominee_education,
          formV.EducationalQualification,
          formV.educational_qualification
        ) ?? FORM_C_CONFIG.emptyRefLabel

      const technicalQualification =
        this.pickNonEmpty(
          formData.TechnicalQualification,
          formData.technical_qualification,
          formC.technical_qualification,
          formV.TechnicalQualification,
          formV.technical_qualification
        ) ?? FORM_C_CONFIG.notAvailableLabel

      const communityCategory =
        this.pickNonEmpty(
          formData.CommunityCategory,
          formData.community_category,
          formData.caste_category,
          formC.community_category,
          formC.caste_category,
          application?.nominee_category,
          formV.CasteCategory,
          formV.caste_category,
          landOwner?.caste_category,
          primaryClaim?.caste_category,
          pafFamily?.sc_st_obc,
          pafFamily?.category
        ) ?? FORM_C_CONFIG.defaultCommunityCategory

      const isPhysicallyChallenged =
        this.normalizeBooleanLabel(
          formData.IsPhysicallyChallenged ??
            formData.is_physically_challenged ??
            formData.physically_challenged_flag ??
            formC.is_physically_challenged ??
            formC.physically_challenged_flag ??
            formV.IsPhysicallyChallenged ??
            formV.PhysicallyChallengedFlag ??
            formV.is_physically_challenged
        ) ?? FORM_C_CONFIG.defaultBooleanNo

      const disabilityDetails =
        this.pickNonEmpty(
          formData.DisabilityDetails,
          formData.disability_details,
          formData.physically_challenged_details,
          formC.disability_details,
          formC.physically_challenged_details,
          formV.DisabilityDetails,
          formV.physically_challenged_details
        ) ?? FORM_C_CONFIG.notAvailableLabel

      const medicalCertificatePageNo =
        this.pickNonEmpty(
          formData.MedicalCertificatePageNo,
          formData.medical_certificate_page_no,
          formData.medical_cert_page_no,
          formC.medical_certificate_page_no,
          formC.medical_cert_page_no,
          formV.MedicalCertificatePageNo,
          formV.medical_cert_page_no
        ) ?? FORM_C_CONFIG.notAvailableLabel

      const belongsToECLFamily =
        this.normalizeBooleanLabel(
          formData.BelongsToECLFamily ??
            formData.belongs_to_ecl_family ??
            formData.ecl_family_flag ??
            formC.belongs_to_ecl_family ??
            formC.ecl_family_flag ??
            formV.BelongsToECLFamily ??
            formV.ecl_family_flag ??
            pafSocio.ecl_family_flag
        ) ?? FORM_C_CONFIG.defaultBooleanNo

      const eclEmployeeName =
        this.pickNonEmpty(
          formData.ECLEmployeeName,
          formData.ecl_employee_name,
          formC.ecl_employee_name,
          formV.ECLEmployeeName,
          formV.ecl_employee_name,
          pafSocio.ecl_employee_name
        ) ?? FORM_C_CONFIG.notAvailableLabel

      const postingPlace =
        this.pickNonEmpty(
          formData.PostingPlace,
          formData.posting_place,
          formData.ecl_posting,
          formC.posting_place,
          formC.ecl_posting,
          formV.PostingPlace,
          formV.ecl_posting,
          pafSocio.ecl_posting
        ) ?? FORM_C_CONFIG.notAvailableLabel

      const employeeDesignation =
        this.pickNonEmpty(
          formData.EmployeeDesignation,
          formData.employee_designation,
          formData.ecl_designation,
          formC.employee_designation,
          formC.ecl_designation,
          formV.EmployeeDesignation,
          formV.ecl_designation,
          pafSocio.ecl_designation
        ) ?? FORM_C_CONFIG.notAvailableLabel

      const employeeUMNo =
        this.pickNonEmpty(
          formData.EmployeeUMNo,
          formData.employee_um_no,
          formData.ecl_um_no,
          formC.employee_um_no,
          formC.ecl_um_no,
          formV.EmployeeUMNo,
          formV.ecl_um_no,
          pafSocio.ecl_um_no
        ) ?? FORM_C_CONFIG.notAvailableLabel

      const genealogyVerified =
        this.normalizeGenealogyLabel(
          formData.GenealogyVerified ??
            formData.genealogy_verified ??
            formC.genealogy_verified ??
            formC.genealogical_chart_verified ??
            formC.genealogy_verified_status ??
            screening.genealogy_status ??
            screening.genealogy_verified
        ) ?? FORM_C_CONFIG.defaultGenealogyStatus

      const relationshipVerified =
        this.normalizeBooleanLabel(
          formData.RelationshipVerified ??
            formData.relationship_verified ??
            formData.relationship_complying_norms ??
            formC.relationship_verified ??
            formC.relationship_complying_norms ??
            screening.relationship_verified
        ) ?? FORM_C_CONFIG.defaultBooleanNo

      const verifiedNominator =
        this.pickNonEmpty(
          formData.VerifiedNominator,
          formData.verified_nominator,
          formData.nominator_name,
          formC.verified_nominator,
          formC.nominator_name,
          landOwner?.full_name,
          primaryClaim?.claimant_name,
          pafFamily?.family_head_name,
          pool?.nominee_name
        ) ?? FORM_C_CONFIG.emptyRefLabel

      const relationshipWithNominee =
        this.pickNonEmpty(
          formData.RelationshipWithNominee,
          formData.relationship_with_nominee,
          formC.relationship_with_nominee,
          formC.candidate_relation_to_owner,
          formC.relationship,
          formVI.Relationship,
          formVI.relationship,
          pool?.relationship_with_landloser
        ) ?? FORM_C_CONFIG.emptyRefLabel

      const familyMembersTable = this.buildFamilyMembersTable(
        formData.family_members ?? formC.family_members,
        pafFamily
      )

      const landSchedulesTable = this.buildLandSchedulesTable(
        contributions,
        claimsById,
        ownersById,
        plotSchedulesById,
        verifiedNominator
      )

      return {
        fields: {
          ApplicationId: application?.application_id || pool?.pool_id || cleanId,
          ApplicationCode: application?.application_code || pool?.pool_id || cleanId,
          UnitName: unitName,
          AreaName: areaName,
          NomineeName: nomineeName,
          NomineeFatherName: nomineeFatherName,
          PresentAddress: presentAddress,
          PermanentAddress: permanentAddress,
          VoterCardNo: voterCardNo,
          AadhaarNo: aadhaarNo,
          Gender: gender,
          Nationality: nationality,
          Religion: religion,
          EducationalQualification: educationalQualification,
          TechnicalQualification: technicalQualification,
          CommunityCategory: communityCategory,
          IsPhysicallyChallenged: isPhysicallyChallenged,
          DisabilityDetails: disabilityDetails,
          MedicalCertificatePageNo: medicalCertificatePageNo,
          BelongsToECLFamily: belongsToECLFamily,
          ECLEmployeeName: eclEmployeeName,
          PostingPlace: postingPlace,
          EmployeeDesignation: employeeDesignation,
          EmployeeUMNo: employeeUMNo,
          GenealogyVerified: genealogyVerified,
          RelationshipVerified: relationshipVerified,
          VerifiedNominator: verifiedNominator,
          RelationshipWithNominee: relationshipWithNominee,
          UnitPersonnelOfficerSignature: '',
          AreaPersonnelManagerSignature: '',
          Status: application?.state || pool?.status || FORM_C_CONFIG.verifiedStatus,
        },
        tables: {
          FamilyMembersTable: familyMembersTable,
          LandSchedulesTable: landSchedulesTable,
        },
      }
    } catch (err: unknown) {
      const errorMessage =
        err instanceof Error ? err.message : FORM_C_CONFIG.errorMessageFallback
      console.error('Error resolving FormCResolver:', errorMessage)
      return this.buildEmptyResult(FORM_C_CONFIG.errorStatus, cleanId, formData, errorMessage)
    }
  }

  private buildEmptyResult(
    status: string,
    cleanId: string,
    formData: Record<string, any>,
    errorMessage?: string
  ): DocumentResolverResult {
    const fields: Record<string, unknown> = {
      ApplicationId: cleanId,
      ApplicationCode: cleanId,
      UnitName: this.pickNonEmpty(formData.UnitName) ?? FORM_C_CONFIG.emptyRefLabel,
      AreaName: this.pickNonEmpty(formData.AreaName) ?? FORM_C_CONFIG.emptyRefLabel,
      NomineeName: this.pickNonEmpty(formData.NomineeName) ?? FORM_C_CONFIG.notAvailableLabel,
      NomineeFatherName:
        this.pickNonEmpty(formData.NomineeFatherName) ?? FORM_C_CONFIG.emptyRefLabel,
      PresentAddress: this.pickNonEmpty(formData.PresentAddress) ?? FORM_C_CONFIG.emptyRefLabel,
      PermanentAddress:
        this.pickNonEmpty(formData.PermanentAddress) ?? FORM_C_CONFIG.emptyRefLabel,
      VoterCardNo: this.pickNonEmpty(formData.VoterCardNo) ?? FORM_C_CONFIG.emptyRefLabel,
      AadhaarNo: formData.AadhaarNo
        ? maskAadhaar(String(formData.AadhaarNo))
        : FORM_C_CONFIG.emptyRefLabel,
      Gender: this.resolveGenderLabel(this.pickNonEmpty(formData.Gender)),
      Nationality:
        this.pickNonEmpty(formData.Nationality) ?? FORM_C_CONFIG.defaultNationality,
      Religion: this.pickNonEmpty(formData.Religion) ?? FORM_C_CONFIG.emptyRefLabel,
      EducationalQualification:
        this.pickNonEmpty(formData.EducationalQualification) ?? FORM_C_CONFIG.emptyRefLabel,
      TechnicalQualification:
        this.pickNonEmpty(formData.TechnicalQualification) ?? FORM_C_CONFIG.notAvailableLabel,
      CommunityCategory:
        this.pickNonEmpty(formData.CommunityCategory) ?? FORM_C_CONFIG.defaultCommunityCategory,
      IsPhysicallyChallenged:
        this.normalizeBooleanLabel(formData.IsPhysicallyChallenged) ??
        FORM_C_CONFIG.defaultBooleanNo,
      DisabilityDetails:
        this.pickNonEmpty(formData.DisabilityDetails) ?? FORM_C_CONFIG.notAvailableLabel,
      MedicalCertificatePageNo:
        this.pickNonEmpty(formData.MedicalCertificatePageNo) ?? FORM_C_CONFIG.notAvailableLabel,
      BelongsToECLFamily:
        this.normalizeBooleanLabel(formData.BelongsToECLFamily) ??
        FORM_C_CONFIG.defaultBooleanNo,
      ECLEmployeeName:
        this.pickNonEmpty(formData.ECLEmployeeName) ?? FORM_C_CONFIG.notAvailableLabel,
      PostingPlace: this.pickNonEmpty(formData.PostingPlace) ?? FORM_C_CONFIG.notAvailableLabel,
      EmployeeDesignation:
        this.pickNonEmpty(formData.EmployeeDesignation) ?? FORM_C_CONFIG.notAvailableLabel,
      EmployeeUMNo: this.pickNonEmpty(formData.EmployeeUMNo) ?? FORM_C_CONFIG.notAvailableLabel,
      GenealogyVerified:
        this.normalizeGenealogyLabel(formData.GenealogyVerified) ??
        FORM_C_CONFIG.defaultGenealogyStatus,
      RelationshipVerified:
        this.normalizeBooleanLabel(formData.RelationshipVerified) ??
        FORM_C_CONFIG.defaultBooleanNo,
      VerifiedNominator:
        this.pickNonEmpty(formData.VerifiedNominator) ?? FORM_C_CONFIG.emptyRefLabel,
      RelationshipWithNominee:
        this.pickNonEmpty(formData.RelationshipWithNominee) ?? FORM_C_CONFIG.emptyRefLabel,
      UnitPersonnelOfficerSignature: '',
      AreaPersonnelManagerSignature: '',
      Status: status,
    }
    if (errorMessage) {
      fields.Error = errorMessage
    }
    return {
      fields,
      tables: {
        FamilyMembersTable: [],
        LandSchedulesTable: [],
      },
    }
  }

  private buildFamilyMembersTable(
    rawFamilyMembers: unknown,
    pafFamily: FormCPafFamilyProjection | null
  ): Array<Record<string, string>> {
    if (Array.isArray(rawFamilyMembers) && rawFamilyMembers.length > 0) {
      return rawFamilyMembers.map((m: any, idx: number) => ({
        sl_no: String(idx + 1),
        member_name:
          this.pickNonEmpty(m?.name, m?.member_name) ?? FORM_C_CONFIG.emptyRefLabel,
        relationship:
          this.pickNonEmpty(m?.relationship, m?.relation) ?? FORM_C_CONFIG.emptyRefLabel,
        age: m?.age != null && String(m.age).trim() !== '' ? String(m.age).trim() : FORM_C_CONFIG.emptyRefLabel,
        employment_claimed:
          this.pickNonEmpty(m?.employment_claimed) ?? FORM_C_CONFIG.defaultBooleanNo,
      }))
    }

    if (pafFamily?.paf_family_member && pafFamily.paf_family_member.length > 0) {
      return pafFamily.paf_family_member.map((m, idx) => ({
        sl_no: String(idx + 1),
        member_name: this.pickNonEmpty(m.member_name) ?? FORM_C_CONFIG.emptyRefLabel,
        relationship: this.pickNonEmpty(m.relation) ?? FORM_C_CONFIG.emptyRefLabel,
        age: m.age != null ? String(m.age) : FORM_C_CONFIG.emptyRefLabel,
        employment_claimed: FORM_C_CONFIG.defaultBooleanNo,
      }))
    }

    return []
  }

  private buildLandSchedulesTable(
    contributions: FormCContributionProjection[],
    claimsById: Record<string, FormCClaimProjection>,
    ownersById: Record<string, FormCLandOwnerProjection>,
    plotSchedulesById: Record<string, FormCPlotScheduleProjection>,
    fallbackNominator: string
  ): Array<Record<string, string>> {
    const scheduleList = Object.values(plotSchedulesById)

    return contributions.map((contrib, idx) => {
      const claimId = contrib.form_i_claim_id ?? contrib.share_register?.claim_id ?? ''
      const claim = claimId ? claimsById[claimId] ?? null : null
      const claimPlots = claim?.form_i_claim_plot ?? []

      const matchedPlot: FormCClaimPlotProjection | null =
        (contrib.form_i_claim_plot_id
          ? claimPlots.find((pl) => pl.id === contrib.form_i_claim_plot_id)
          : undefined) ??
        (contrib.share_reg_id
          ? claimPlots.find((pl) => pl.share_reg_id === contrib.share_reg_id)
          : undefined) ??
        (contrib.share_register?.schedule_id
          ? claimPlots.find((pl) => pl.plot_schedule_id === contrib.share_register?.schedule_id)
          : undefined) ??
        claimPlots[0] ??
        null

      const scheduleId = contrib.share_register?.schedule_id ?? matchedPlot?.plot_schedule_id ?? null
      const plotId = contrib.share_register?.plot_id ?? matchedPlot?.plot_id ?? contrib.plot_id ?? null

      const schedule: FormCPlotScheduleProjection | null =
        (scheduleId ? plotSchedulesById[scheduleId] : undefined) ??
        (plotId ? scheduleList.find((ps) => ps.plot_id === plotId) : undefined) ??
        (matchedPlot?.plot_no
          ? scheduleList.find((ps) => ps.plot_no === matchedPlot.plot_no)
          : undefined) ??
        null

      const rowOwnerId =
        contrib.owner_id ?? contrib.share_register?.owner_id ?? claim?.owner_id ?? null
      const owner = rowOwnerId ? ownersById[rowOwnerId] : null
      const landloserName =
        owner?.full_name || claim?.claimant_name || fallbackNominator

      const mouzaName = schedule?.mouza?.mouza_en || FORM_C_CONFIG.emptyRefLabel

      const sourcePlotNo =
        matchedPlot?.plot_no || schedule?.plot_no || schedule?.plot_number || ''
      const displayPlotNo =
        schedule?.plot_number && /^(LR|RS|CS)\s/i.test(schedule.plot_number.trim())
          ? schedule.plot_number.trim()
          : sourcePlotNo
          ? getDisplayPlotNo(
              sourcePlotNo,
              schedule?.state_lgd,
              schedule?.mouza_lgd,
              schedule?.plot_ty ?? matchedPlot?.khatian_type
            )
          : contrib.plot_id
          ? getDisplayPlotNo(contrib.plot_id)
          : FORM_C_CONFIG.emptyRefLabel

      const jlNo = schedule?.jl_no ?? schedule?.mouza?.jl_no ?? null
      const khatianNo =
        matchedPlot?.khatian_no ||
        (jlNo ? `JL ${jlNo}` : FORM_C_CONFIG.emptyRefLabel)

      const shareAcresNum = Number(contrib.share_acres ?? 0)

      return {
        sl_no: String(idx + 1),
        landloser_name: landloserName,
        mouza: mouzaName,
        plot_no: displayPlotNo,
        khatian_no: khatianNo,
        share_acres: formatFixedNumber(shareAcresNum, FORM_C_CONFIG.areaDecimals),
      }
    })
  }

  private resolvePafAadhaarLast4(
    pafFamily: FormCPafFamilyProjection | null,
    nomineeName: string
  ): string | null {
    if (!pafFamily) return null
    const cleanNominee = nomineeName.trim().toLowerCase()
    if (cleanNominee && pafFamily.paf_family_member?.length) {
      const matchedMember = pafFamily.paf_family_member.find(
        (m) => m.member_name?.trim().toLowerCase() === cleanNominee && m.aadhaar_last4
      )
      if (matchedMember?.aadhaar_last4) {
        return matchedMember.aadhaar_last4
      }
    }
    if (
      cleanNominee &&
      pafFamily.family_head_name?.trim().toLowerCase() === cleanNominee &&
      pafFamily.aadhaar_last4
    ) {
      return pafFamily.aadhaar_last4
    }
    return null
  }

  private decryptFirstNonEmpty(...tokens: unknown[]): string | null {
    for (const token of tokens) {
      if (typeof token === 'string' && token.trim().length > 0) {
        const decrypted = IdentityCryptoService.decrypt(token.trim())
        if (decrypted && decrypted.trim().length > 0) {
          return decrypted.trim()
        }
      }
    }
    return null
  }

  private resolveGenderLabel(rawGender: string | null): string {
    if (!rawGender) return FORM_C_CONFIG.emptyRefLabel
    const normalized = rawGender.trim().toUpperCase()
    const mapped = (FORM_C_CONFIG.genderLabels as Record<string, string>)[normalized]
    return mapped ?? rawGender.trim()
  }

  private normalizeBooleanLabel(val: unknown): string | null {
    if (typeof val === 'boolean') {
      return val ? FORM_C_CONFIG.defaultBooleanYes : FORM_C_CONFIG.defaultBooleanNo
    }
    if (typeof val === 'string') {
      const trimmed = val.trim()
      if (!trimmed) return null
      if (/^(true|yes|y|1)$/i.test(trimmed)) return FORM_C_CONFIG.defaultBooleanYes
      if (/^(false|no|n|0)$/i.test(trimmed)) return FORM_C_CONFIG.defaultBooleanNo
      return trimmed
    }
    return null
  }

  private normalizeGenealogyLabel(val: unknown): string | null {
    if (typeof val === 'boolean') {
      return val ? FORM_C_CONFIG.defaultBooleanYes : FORM_C_CONFIG.defaultGenealogyStatus
    }
    if (typeof val === 'string') {
      const trimmed = val.trim()
      return trimmed.length > 0 ? trimmed : null
    }
    return null
  }

  private asObject(val: unknown): Record<string, any> {
    if (val && typeof val === 'object' && !Array.isArray(val)) {
      return val as Record<string, any>
    }
    return {}
  }

  private pickNonEmpty(...vals: unknown[]): string | null {
    for (const v of vals) {
      if (v !== undefined && v !== null) {
        const s = String(v).trim()
        if (s.length > 0) return s
      }
    }
    return null
  }
}
