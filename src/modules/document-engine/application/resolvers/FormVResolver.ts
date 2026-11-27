import { IDocumentResolver, DocumentResolverResult } from '../../domain/IDocumentResolver'
import { db } from '@/lib/db'
import { getDisplayPlotNo } from '@/shared/utils/plot.utils'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'
import { formatDOB, formatFixedNumber } from '@/lib/utils/formatters'
import { storageProvider } from '@/infrastructure/di/modules/file.di'

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function pickStr(fallback: string, ...candidates: unknown[]): string {
  for (const val of candidates) {
    if (val !== null && val !== undefined) {
      const s = String(val).trim()
      if (s.length > 0 && s !== 'null' && s !== 'undefined') {
        return s
      }
    }
  }
  return fallback
}

function toNum(val: unknown): number {
  if (val === null || val === undefined) return 0
  const n = Number(val)
  return Number.isFinite(n) ? n : 0
}

/**
 * FormVResolver — Statutory Form-V (Application of Nominee for Employment Against Land)
 *
 * Resolves nominee demographics, educational/technical qualifications, ECL/CIL relative
 * employment particulars, offered/pooled land parcel table rows, and possession summary
 * for `src/lib/engines/docx/templates/FORM-V-Template.docx`.
 *
 * Template Codes: FORM_V, EMP_FORM_V
 */
export class FormVResolver implements IDocumentResolver {
  async resolve(
    applicationId: string,
    context?: Record<string, unknown>
  ): Promise<DocumentResolverResult> {
    try {
      const cleanId = String(applicationId || '').trim()
      const isUuid = UUID_REGEX.test(cleanId)

      // 1. Resolve employment.application -> employment.nominee_pool -> fallback claims.form_i_claim
      let app = cleanId
        ? await db.application.findFirst({
            where: {
              OR: [
                ...(isUuid ? [{ application_id: cleanId }] : []),
                { application_code: cleanId },
                ...(isUuid ? [{ nominee_pool_id: cleanId }] : []),
              ],
            },
            include: {
              project: true,
              nominee_pool: {
                include: {
                  land_owner: true,
                  project: true,
                  nominee_pool_contribution: {
                    include: {
                      share_register: true,
                    },
                  },
                },
              },
            },
          })
        : null

      let pool = app?.nominee_pool ?? null

      if (!pool && cleanId) {
        pool = await db.employment_nominee_pool.findFirst({
          where: {
            OR: [
              ...(isUuid ? [{ pool_id: cleanId }] : []),
              { nominee_pan_hash: cleanId },
              { nominee_name: cleanId },
            ],
          },
          include: {
            land_owner: true,
            project: true,
            nominee_pool_contribution: {
              include: {
                share_register: true,
              },
            },
          },
        })
      }

      if (!app && pool?.pool_id) {
        app = await db.application.findFirst({
          where: { nominee_pool_id: pool.pool_id },
          include: {
            project: true,
            nominee_pool: {
              include: {
                land_owner: true,
                project: true,
                nominee_pool_contribution: {
                  include: {
                    share_register: true,
                  },
                },
              },
            },
          },
        })
      }

      // Fallback: if applicationId is a form_i_claim id or claim_code
      type ClaimWithPlots = NonNullable<
        Awaited<ReturnType<typeof db.form_i_claim.findFirst<{ include: { form_i_claim_plot: true } }>>>
      >
      let directClaim: ClaimWithPlots | null = null

      if (!pool && !app && cleanId) {
        directClaim = await db.form_i_claim.findFirst({
          where: {
            OR: [{ id: cleanId }, { claim_code: cleanId }],
          },
          include: {
            form_i_claim_plot: true,
          },
        })

        if (directClaim) {
          const linkedContrib = await db.employment_nominee_pool_contribution.findFirst({
            where: { form_i_claim_id: directClaim.id },
          })
          if (linkedContrib?.pool_id) {
            pool = await db.employment_nominee_pool.findUnique({
              where: { pool_id: linkedContrib.pool_id },
              include: {
                land_owner: true,
                project: true,
                nominee_pool_contribution: {
                  include: {
                    share_register: true,
                  },
                },
              },
            })
            if (pool?.pool_id) {
              app = await db.application.findFirst({
                where: { nominee_pool_id: pool.pool_id },
                include: {
                  project: true,
                  nominee_pool: {
                    include: {
                      land_owner: true,
                      project: true,
                      nominee_pool_contribution: {
                        include: {
                          share_register: true,
                        },
                      },
                    },
                  },
                },
              })
            }
          }
        }
      }

      if (!app && !pool && !directClaim) {
        return this.emptyResult()
      }

      // Merge saved form_v_data with runtime context
      const appFormVData =
        app?.form_v_data && typeof app.form_v_data === 'object' && !Array.isArray(app.form_v_data)
          ? (app.form_v_data as Record<string, unknown>)
          : {}
      const ctxFormData =
        context?.form_data && typeof context.form_data === 'object' && !Array.isArray(context.form_data)
          ? (context.form_data as Record<string, unknown>)
          : {}
      const formData: Record<string, unknown> = {
        ...appFormVData,
        ...(context || {}),
        ...ctxFormData,
      }

      // 2. Batch-fetch linked claims for contributions
      const allContribs = pool?.nominee_pool_contribution ?? []
      const activeContribs = allContribs.filter((c) => c.status !== 'REVOKED')
      const contribsToUse = activeContribs.length > 0 ? activeContribs : allContribs

      const claimIds = Array.from(
        new Set(
          contribsToUse
            .map((c) => c.form_i_claim_id ?? c.share_register?.claim_id)
            .filter((id): id is string => Boolean(id))
        )
      )

      const claimRows: ClaimWithPlots[] =
        claimIds.length > 0
          ? await db.form_i_claim.findMany({
              where: { id: { in: claimIds } },
              include: { form_i_claim_plot: true },
            })
          : directClaim
            ? [directClaim]
            : []

      const claimMap = new Map<string, ClaimWithPlots>(claimRows.map((c) => [c.id, c]))
      const primaryClaim: ClaimWithPlots | null = claimRows[0] ?? directClaim ?? null

      // 3. Resolve Nominee Profile (citizen.account + master.land_owner)
      const nomineeOwnerId = app?.nominee_owner_id || pool?.owner_id || primaryClaim?.owner_id || null
      const nomineePanHash = (app?.nominee_pan_hash || pool?.nominee_pan_hash || primaryClaim?.citizen_id_hash || '').trim()

      let nomineeAcc = nomineeOwnerId
        ? await db.account.findFirst({ where: { owner_id: nomineeOwnerId } }).catch(() => null)
        : null
      if (!nomineeAcc && nomineePanHash) {
        nomineeAcc = await db.account.findUnique({ where: { pan_hash: nomineePanHash } }).catch(() => null)
      }
      if (!nomineeAcc && primaryClaim?.citizen_id) {
        nomineeAcc = await db.account.findUnique({ where: { id: primaryClaim.citizen_id } }).catch(() => null)
      }

      let nomineeLandOwner = pool?.land_owner ?? null
      if (!nomineeLandOwner && nomineeOwnerId) {
        nomineeLandOwner = await db.land_owner.findUnique({ where: { owner_id: nomineeOwnerId } }).catch(() => null)
      }
      if (!nomineeLandOwner && nomineePanHash) {
        nomineeLandOwner = await db.land_owner.findFirst({ where: { pan_hash: nomineePanHash } }).catch(() => null)
      }

      // 4. Resolve Nominee Photo Buffer
      const photoDocId = pickStr(
        '',
        formData.NomineePhotoDocId,
        formData.photo_doc_id,
        primaryClaim?.photo_doc_id
      )
      let photoBuffer: Buffer | null = null
      if (photoDocId) {
        try {
          const fileRec = await db.file_record.findFirst({
            where: { OR: [{ file_id: photoDocId }, { original_name: photoDocId }] },
            include: { file_version: { orderBy: { version_number: 'desc' }, take: 1 } },
          })
          if (fileRec?.file_version?.[0]?.storage_path) {
            photoBuffer = await storageProvider.download(fileRec.file_version[0].storage_path)
          }
        } catch (err) {
          console.warn('FormVResolver: failed to download nominee photo:', err)
        }
      }

      // 5. Resolve Nominee Personal & Qualification Fields
      const nomineeName = pickStr(
        'N/A',
        formData.NomineeName,
        formData.nominee_name,
        app?.nominee_name,
        pool?.nominee_name,
        nomineeAcc?.full_name,
        nomineeLandOwner?.full_name,
        primaryClaim?.claimant_name
      )

      const nomineeFatherName = pickStr(
        'N/A',
        formData.NomineeFatherName,
        formData.nominee_father_name,
        formData.FatherOrHusbandName,
        formData.father_husband_name,
        nomineeAcc?.father_husband_name
      )

      const presentAddress = pickStr(
        'N/A',
        formData.PresentAddress,
        formData.present_address,
        app?.nominee_address,
        nomineeLandOwner?.present_address,
        primaryClaim?.present_address
      )

      const permanentAddress = pickStr(
        presentAddress,
        formData.PermanentAddress,
        formData.permanent_address,
        nomineeLandOwner?.permanent_address,
        primaryClaim?.permanent_address,
        app?.nominee_address
      )

      const rawDob =
        formData.DateOfBirth ??
        formData.date_of_birth ??
        formData.nominee_dob ??
        app?.nominee_dob ??
        nomineeAcc?.date_of_birth
      const formattedDob = formatDOB(rawDob as string | Date | null | undefined, 'N/A')

      const educationalQualification = pickStr(
        'N/A',
        formData.EducationalQualification,
        formData.educational_qualification,
        formData.nominee_education,
        app?.nominee_education
      )

      const technicalQualification = pickStr(
        'N/A',
        formData.TechnicalQualification,
        formData.technical_qualification
      )

      // Identity numbers (Aadhaar & Voter Card / EPIC)
      let epicNo = pickStr('', formData.VoterCardNo, formData.VoterNo, formData.epic_no, formData.EpicNumber)
      if (!epicNo && primaryClaim?.epic_no_enc) {
        try {
          epicNo = IdentityCryptoService.decrypt(primaryClaim.epic_no_enc) || ''
        } catch {
          epicNo = ''
        }
      }
      if (!epicNo) epicNo = 'N/A'

      const rawAadhaar = pickStr(
        '',
        formData.AadhaarNo,
        formData.aadhaar_no,
        formData.nominee_aadhaar
      )
      const panLast4 = pool?.nominee_pan_last4 || nomineeLandOwner?.pan_last4 || ''
      const aadhaarNo = rawAadhaar || (panLast4 ? `XXXX-XXXX-${panLast4.toUpperCase()}` : 'N/A')

      const religion = pickStr(
        'N/A',
        formData.Religion,
        formData.religion,
        nomineeLandOwner?.religion,
        primaryClaim?.religion
      )

      const nationality = pickStr(
        'Indian',
        formData.Nationality,
        formData.nationality,
        nomineeLandOwner?.nationality,
        primaryClaim?.nationality
      )

      const gender = pickStr(
        'N/A',
        formData.Gender,
        formData.gender,
        app?.nominee_gender,
        nomineeAcc?.gender
      )

      const communityCategory = pickStr(
        'General',
        formData.CommunityCategory,
        formData.caste_category,
        app?.nominee_category,
        nomineeLandOwner?.caste_category,
        primaryClaim?.caste_category
      )

      const occupation = pickStr(
        'N/A',
        formData.Occupation,
        formData.occupation,
        nomineeLandOwner?.occupation,
        primaryClaim?.occupation
      )

      const maritalStatus = pickStr(
        'N/A',
        formData.MaritalStatus,
        formData.marital_status
      )

      // 6. ECL / CIL Relative Employee Details
      const eclEmployeeName = pickStr(
        'N/A',
        formData.ECLEmployeeName,
        formData.ecl_employee_name,
        formData.relative_employee_name
      )
      const employeeDesignation = pickStr(
        'N/A',
        formData.EmployeeDesignation,
        formData.employee_designation,
        formData.relative_designation
      )
      const employeeUMNo = pickStr(
        'N/A',
        formData.EmployeeUMNo,
        formData.employee_um_no,
        formData.um_no
      )
      const employeeEIN = pickStr(
        'N/A',
        formData.EmployeeEIN,
        formData.employee_ein,
        formData.ein
      )
      const postingPlace = pickStr(
        'N/A',
        formData.PostingPlace,
        formData.posting_place,
        formData.present_posting_place
      )

      // 7. Build Offered/Pooled Land Parcel Rows
      const contributorOwnerIds = Array.from(
        new Set(
          [
            ...contribsToUse.map((c) => c.owner_id || c.share_register?.owner_id),
            ...claimRows.map((c) => c.owner_id),
          ].filter((id): id is string => Boolean(id))
        )
      )
      const contributorOwners =
        contributorOwnerIds.length > 0
          ? await db.land_owner.findMany({
              where: { owner_id: { in: contributorOwnerIds } },
            })
          : []
      const ownerMap = new Map(contributorOwners.map((o) => [o.owner_id, o]))

      const scheduleIds = Array.from(
        new Set(
          contribsToUse
            .map((c) => c.share_register?.schedule_id)
            .filter((id): id is bigint => id !== null && id !== undefined)
        )
      )
      const plotSchedules =
        scheduleIds.length > 0
          ? await db.plot_schedule.findMany({
              where: { schedule_id: { in: scheduleIds } },
              include: {
                mouza: true,
                acq_proposal: {
                  include: { acqu_mode: true },
                },
              },
            })
          : []
      const scheduleMap = new Map(plotSchedules.map((ps) => [ps.schedule_id.toString(), ps]))

      const tableRows: Array<Record<string, unknown>> = []
      let totalOfferedSum = 0
      const matchedScheduleIds = new Set<bigint>()

      if (contribsToUse.length > 0) {
        let slIdx = 1
        for (const contrib of contribsToUse) {
          const claimId = contrib.form_i_claim_id ?? contrib.share_register?.claim_id ?? ''
          const claim = claimId ? claimMap.get(claimId) : undefined
          const claimPlot = (claim?.form_i_claim_plot || []).find(
            (fp) => fp.id === contrib.form_i_claim_plot_id || fp.share_reg_id === contrib.share_reg_id
          ) ?? claim?.form_i_claim_plot?.[0]

          const schedId = contrib.share_register?.schedule_id
          let sched = schedId ? scheduleMap.get(schedId.toString()) : undefined
          if (!sched && (claimPlot?.plot_schedule_id || claimPlot?.plot_no)) {
            const psIdStr = claimPlot.plot_schedule_id
            sched = (await db.plot_schedule.findFirst({
              where: {
                OR: [
                  ...(psIdStr && !isNaN(Number(psIdStr)) ? [{ schedule_id: BigInt(psIdStr) }] : []),
                  ...(claimPlot.plot_no ? [{ plot_no: claimPlot.plot_no }] : []),
                ],
              },
              include: {
                mouza: true,
                acq_proposal: { include: { acqu_mode: true } },
              },
            })) ?? undefined
          }

          if (sched?.schedule_id) {
            matchedScheduleIds.add(sched.schedule_id)
          }

          const shareAcres = toNum(contrib.share_acres ?? claimPlot?.own_share_acres)
          totalOfferedSum += shareAcres

          const totalPlotArea = toNum(claimPlot?.total_ror_area ?? sched?.total_ror_area ?? shareAcres)
          const ownShareArea = toNum(claimPlot?.own_share_acres ?? shareAcres)

          const acqMethod = String(sched?.acq_proposal?.acqu_mode?.aquisition_method || 'Direct Purchase')
          const acqUpper = acqMethod.toUpperCase()
          const isDirect = acqUpper.includes('DIRECT') || acqUpper.includes('PURCHASE')
          const isCBAOrLA = !isDirect

          const rawPlotNo = claimPlot?.plot_no || sched?.plot_no || sched?.plot_number || contrib.plot_id || 'N/A'
          const displayPlotNo = getDisplayPlotNo(
            rawPlotNo,
            sched?.state_lgd ?? sched?.mouza?.state_lgd,
            sched?.mouza_lgd ?? sched?.mouza?.mouza_lgd,
            sched?.plot_ty
          )

          const mouzaName = pickStr(
            'N/A',
            sched?.mouza?.mouza_en,
            sched?.jl_no ? `JL-${sched.jl_no}` : ''
          )

          const ownerId = contrib.owner_id || contrib.share_register?.owner_id || claim?.owner_id
          const ownerRec = ownerId ? ownerMap.get(ownerId) : undefined
          const landOwnerName = pickStr('N/A', ownerRec?.full_name, claim?.claimant_name, nomineeName)

          const ownershipSource = claimPlot?.link_deed_no
            ? `Purchase (Deed ${claimPlot.link_deed_no})`
            : pickStr('Inherited', claim?.ownership_source)

          tableRows.push({
            SlNo: slIdx++,
            NameOfNominee: nomineeName,
            LandOwnerName: landOwnerName,
            RelationWithNominee: pickStr('Self', pool?.relationship_with_landloser, formData.RelationWithNominee),
            MouzaName: mouzaName,
            PlotNo: displayPlotNo,
            TotalPlotArea: formatFixedNumber(totalPlotArea, 4),
            KhatianNo: pickStr('N/A', claimPlot?.khatian_no),
            OwnShareArea: formatFixedNumber(ownShareArea, 4),
            OwnershipSource: ownershipSource,
            DirectPurchaseArea: isDirect ? formatFixedNumber(shareAcres, 4) : 'NA',
            CBALAArea: isCBAOrLA ? formatFixedNumber(shareAcres, 4) : 'NA',
            TotalArea: formatFixedNumber(shareAcres, 4),
            DirectPurchaseReference: isDirect ? 'Direct Purchase' : 'NA',
            CBALAReference: isCBAOrLA ? acqMethod : 'NA',
            Remarks: pickStr('NA', sched?.remarks, claimPlot?.scrutiny_remarks),
          })
        }
      } else if (primaryClaim?.form_i_claim_plot && primaryClaim.form_i_claim_plot.length > 0) {
        let slIdx = 1
        for (const fp of primaryClaim.form_i_claim_plot as Array<Record<string, unknown>>) {
          const shareAcres = toNum(fp.own_share_acres)
          totalOfferedSum += shareAcres
          const totalPlotArea = toNum(fp.total_ror_area ?? shareAcres)

          const psIdStr = fp.plot_schedule_id ? String(fp.plot_schedule_id) : ''
          const plotNoStr = fp.plot_no ? String(fp.plot_no) : ''
          const sched = (psIdStr || plotNoStr)
            ? await db.plot_schedule.findFirst({
                where: {
                  OR: [
                    ...(psIdStr && !isNaN(Number(psIdStr)) ? [{ schedule_id: BigInt(psIdStr) }] : []),
                    ...(plotNoStr ? [{ plot_no: plotNoStr }] : []),
                  ],
                },
                include: {
                  mouza: true,
                  acq_proposal: { include: { acqu_mode: true } },
                },
              }).catch(() => null)
            : null

          if (sched?.schedule_id) {
            matchedScheduleIds.add(sched.schedule_id)
          }

          const acqMethod = String(sched?.acq_proposal?.acqu_mode?.aquisition_method || 'Direct Purchase')
          const isDirect = acqMethod.toUpperCase().includes('DIRECT') || acqMethod.toUpperCase().includes('PURCHASE')
          const displayPlotNo = getDisplayPlotNo(
            plotNoStr || sched?.plot_no || 'N/A',
            sched?.state_lgd ?? sched?.mouza?.state_lgd,
            sched?.mouza_lgd ?? sched?.mouza?.mouza_lgd,
            sched?.plot_ty
          )

          tableRows.push({
            SlNo: slIdx++,
            NameOfNominee: nomineeName,
            LandOwnerName: pickStr('N/A', primaryClaim.claimant_name, nomineeName),
            RelationWithNominee: pickStr('Self', pool?.relationship_with_landloser, formData.RelationWithNominee),
            MouzaName: pickStr('N/A', sched?.mouza?.mouza_en, sched?.jl_no ? `JL-${sched.jl_no}` : ''),
            PlotNo: displayPlotNo,
            TotalPlotArea: formatFixedNumber(totalPlotArea, 4),
            KhatianNo: pickStr('N/A', fp.khatian_no),
            OwnShareArea: formatFixedNumber(shareAcres, 4),
            OwnershipSource: fp.link_deed_no ? `Purchase (Deed ${String(fp.link_deed_no)})` : 'Inherited',
            DirectPurchaseArea: isDirect ? formatFixedNumber(shareAcres, 4) : 'NA',
            CBALAArea: !isDirect ? formatFixedNumber(shareAcres, 4) : 'NA',
            TotalArea: formatFixedNumber(shareAcres, 4),
            DirectPurchaseReference: isDirect ? 'Direct Purchase' : 'NA',
            CBALAReference: !isDirect ? acqMethod : 'NA',
            Remarks: pickStr('NA', sched?.remarks, fp.scrutiny_remarks),
          })
        }
      }

      const pooledAcreage = toNum(pool?.pooled_acreage) || totalOfferedSum
      const formattedTotalOffered = formatFixedNumber(totalOfferedSum > 0 ? totalOfferedSum : pooledAcreage, 4)

      // 8. Possession Date & Area Summary
      let possessionDate = pickStr('', formData.PossessionDate, formData.possession_date)
      let possessionAreaNum = toNum(formData.PossessionArea ?? formData.possession_area)

      if ((!possessionDate || possessionAreaNum === 0) && (claimIds.length > 0 || matchedScheduleIds.size > 0)) {
        const possRecords = await db.record
          .findMany({
            where: {
              superseded_by: null,
              OR: [
                ...(claimIds.length > 0 ? [{ claim_id: { in: claimIds } }] : []),
                ...(matchedScheduleIds.size > 0 ? [{ schedule_ids: { hasSome: Array.from(matchedScheduleIds) } }] : []),
              ],
            },
            orderBy: { taken_ts: 'desc' },
            take: 5,
          })
          .catch(() => [])

        if (possRecords.length > 0 && !possessionDate) {
          const latest = possRecords[0]
          const rawPossDate = latest.collector_signed_date ?? new Date(Number(latest.taken_ts) * 1000)
          possessionDate = formatDOB(rawPossDate, 'N/A')
        }
      }

      if (possessionAreaNum === 0 && plotSchedules.length > 0) {
        possessionAreaNum = plotSchedules.reduce((acc, ps) => acc + toNum(ps.total_poss_area), 0)
      }

      const firstRow = tableRows[0] ?? {}

      return {
        fields: {
          NomineePhoto: photoBuffer || null,
          NomineeName: nomineeName,
          NomineeFatherName: nomineeFatherName,
          PresentAddress: presentAddress,
          PermanentAddress: permanentAddress,
          DateOfBirth: formattedDob,
          EducationalQualification: educationalQualification,
          TechnicalQualification: technicalQualification,
          AadhaarNo: aadhaarNo,
          VoterCardNo: epicNo,
          VoterNo: epicNo,
          Religion: religion,
          Nationality: nationality,
          Gender: gender,
          CommunityCategory: communityCategory,
          Occupation: occupation,
          MaritalStatus: maritalStatus,
          EmployeeDesignation: employeeDesignation,
          EmployeeUMNo: employeeUMNo,
          ECLEmployeeName: eclEmployeeName,
          EmployeeEIN: employeeEIN,
          PostingPlace: postingPlace,

          // Top-level fallbacks for single-row / summary template tags
          SlNo: firstRow.SlNo ?? 1,
          NameOfNominee: nomineeName,
          LandOwnerName: firstRow.LandOwnerName ?? nomineeName,
          RelationWithNominee: firstRow.RelationWithNominee ?? 'Self',
          MouzaName: firstRow.MouzaName ?? 'N/A',
          PlotNo: firstRow.PlotNo ?? 'N/A',
          TotalPlotArea: firstRow.TotalPlotArea ?? '0.0000',
          KhatianNo: firstRow.KhatianNo ?? 'N/A',
          OwnShareArea: firstRow.OwnShareArea ?? '0.0000',
          OwnershipSource: firstRow.OwnershipSource ?? 'Inherited',
          DirectPurchaseArea: firstRow.DirectPurchaseArea ?? 'NA',
          CBALAArea: firstRow.CBALAArea ?? 'NA',
          TotalArea: firstRow.TotalArea ?? '0.0000',
          DirectPurchaseReference: firstRow.DirectPurchaseReference ?? 'NA',
          CBALAReference: firstRow.CBALAReference ?? 'NA',
          Remarks: firstRow.Remarks ?? 'NA',

          TotalOfferedArea: formattedTotalOffered,
          TotalAreaInvolved: formattedTotalOffered,
          PossessionDate: possessionDate || 'N/A',
          PossessionArea: formatFixedNumber(possessionAreaNum > 0 ? possessionAreaNum : totalOfferedSum, 4),
        },
        tables: {
          NominatedPlots: tableRows,
          LandParcels: tableRows,
        },
      }
    } catch (err) {
      console.error('Error resolving FormVResolver:', err)
      return this.emptyResult()
    }
  }

  private emptyResult(): DocumentResolverResult {
    return {
      fields: {
        NomineePhoto: null,
        NomineeName: 'N/A',
        NomineeFatherName: 'N/A',
        PresentAddress: 'N/A',
        PermanentAddress: 'N/A',
        DateOfBirth: 'N/A',
        EducationalQualification: 'N/A',
        TechnicalQualification: 'N/A',
        AadhaarNo: 'N/A',
        VoterCardNo: 'N/A',
        VoterNo: 'N/A',
        Religion: 'N/A',
        Nationality: 'Indian',
        Gender: 'N/A',
        CommunityCategory: 'General',
        Occupation: 'N/A',
        MaritalStatus: 'N/A',
        EmployeeDesignation: 'N/A',
        EmployeeUMNo: 'N/A',
        ECLEmployeeName: 'N/A',
        EmployeeEIN: 'N/A',
        PostingPlace: 'N/A',
        SlNo: 1,
        NameOfNominee: 'N/A',
        LandOwnerName: 'N/A',
        RelationWithNominee: 'N/A',
        MouzaName: 'N/A',
        PlotNo: 'N/A',
        TotalPlotArea: '0.0000',
        KhatianNo: 'N/A',
        OwnShareArea: '0.0000',
        OwnershipSource: 'N/A',
        DirectPurchaseArea: 'NA',
        CBALAArea: 'NA',
        TotalArea: '0.0000',
        DirectPurchaseReference: 'NA',
        CBALAReference: 'NA',
        Remarks: 'NA',
        TotalOfferedArea: '0.0000',
        TotalAreaInvolved: '0.0000',
        PossessionDate: 'N/A',
        PossessionArea: '0.0000',
      },
      tables: {
        NominatedPlots: [],
        LandParcels: [],
      },
    }
  }
}
