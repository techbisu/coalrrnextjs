import { IDocumentResolver, DocumentResolverResult } from '../../domain/IDocumentResolver'
import { db } from '@/lib/db'
import { getDisplayPlotNo } from '@/shared/utils/plot.utils'
import fs from 'fs'
import path from 'path'

/**
 * FormAResolver — Statutory Form-A Employment Application Form Resolver
 *
 * Form-A captures the statutory nomination of family members for R&R Employment quota
 * in lieu of acquired land plots per CIL R&R Policy rules.
 *
 * Template: src/lib/engines/docx/templates/Form-A-Template.docx
 * Template Code: FORM_A
 */
export class FormAResolver implements IDocumentResolver {
  async resolve(
    applicationId: string,
    context?: Record<string, any>
  ): Promise<DocumentResolverResult> {
    try {
      const cleanId = String(applicationId || '').trim()

      // 1. Fetch nominee_pool by pool id, aadhaar hash, or via nominee_pool_contribution form_i_claim_id
      let pool = await db.nominee_pool.findFirst({
        where: {
          OR: [
            { id: cleanId },
            { nominee_aadhaar_hash: cleanId },
            { nominee_aadhaar_epic: cleanId },
          ],
        },
        include: {
          nominee_pool_contribution: {
            include: {
              form_i_claim: {
                include: {
                  form_i_claim_plot: true,
                },
              },
            },
          },
          nominee_plot_contribution: true,
          employment_application: true,
        },
      })

      // If not found by pool ID directly, try searching via contribution claim_id
      if (!pool) {
        const contrib = await db.nominee_pool_contribution.findFirst({
          where: { form_i_claim_id: cleanId },
          include: {
            nominee_pool: {
              include: {
                nominee_pool_contribution: {
                  include: {
                    form_i_claim: {
                      include: {
                        form_i_claim_plot: true,
                      },
                    },
                  },
                },
                nominee_plot_contribution: true,
                employment_application: true,
              },
            },
          },
        })
        if (contrib?.nominee_pool) {
          pool = contrib.nominee_pool as any
        }
      }

      if (!pool) {
        return {
          fields: {
            ApplicationCode: cleanId,
            NomineeName: 'N/A',
            LandloserName: 'N/A',
            LandOwnerName: 'N/A',
            ApplicationDate: new Date().toLocaleDateString('en-IN'),
            Status: 'NOT_FOUND',
          },
          tables: {
            NominatedPlots: [],
          },
        }
      }

      const p = pool as any
      const contributions = p.nominee_pool_contribution || []
      const plotContributions = p.nominee_plot_contribution || []

      // Primary claim and claimant information
      const claims = contributions.map((c: any) => c.form_i_claim).filter(Boolean)
      const primaryClaim = (claims[0] || {}) as any

      // Query Land Loser Master profile if available for full demographics & photo details
      const masterProfile = primaryClaim.citizen_id_hash
        ? await db.land_loser_master.findUnique({
            where: { citizen_id_hash: primaryClaim.citizen_id_hash },
          })
        : null

      // Land Loser Demographics (Strictly from form_i_claim & land_loser_master with 'N/A' fallback)
      const landloserName = primaryClaim.claimant_name || masterProfile?.full_name || 'N/A'
      const landloserFatherName = primaryClaim.father_husband_name || masterProfile?.father_husband_name || 'N/A'
      const landloserPresentAddr = primaryClaim.present_address || masterProfile?.present_address || 'N/A'
      const landloserPermAddr = primaryClaim.permanent_address || masterProfile?.permanent_address || landloserPresentAddr
      const landloserEpicNo = primaryClaim.epic_no || masterProfile?.epic_no || 'N/A'
      const landloserOccupation = primaryClaim.occupation || masterProfile?.occupation || 'N/A'

      const rawLandloserAadhaar = masterProfile?.citizen_id_hash || primaryClaim.citizen_id_hash || ''
      const landloserAadhaarNo = rawLandloserAadhaar && rawLandloserAadhaar.length >= 4
        ? `XXXX-XXXX-${rawLandloserAadhaar.slice(-4).toUpperCase()}`
        : 'N/A'

      // Land Loser Passport Photo File Resolution (Right-side photo tag)
      const photoDocId = primaryClaim.photo_doc_id || masterProfile?.photo_doc_id || ''
      let photoPath = ''
      if (photoDocId) {
        const fileRec = await db.file_record.findFirst({
          where: { OR: [{ id: photoDocId }, { original_name: photoDocId }] },
          include: { file_version: { orderBy: { version_number: 'desc' }, take: 1 } },
        })
        if (fileRec?.file_version[0]?.storage_path) {
          const fullPath = path.join(process.cwd(), 'uploads', fileRec.file_version[0].storage_path)
          if (fs.existsSync(fullPath)) {
            photoPath = fullPath
          }
        }
      }

      const claimantNamesStr = Array.from(new Set(claims.map((c: any) => c.claimant_name).filter(Boolean))).join(', ') || landloserName
      const claimCodesStr = Array.from(new Set(claims.map((c: any) => c.claim_code).filter(Boolean))).join(', ') || cleanId

      const pooledAcreage = Number(p.pooled_acreage ?? 0)
      const isEligibleForEmployment = pooledAcreage >= 2.0 || p.apply_button_unlocked === true

      // Format Nominee Date of Birth as DD/MM/YYYY (e.g. 01/01/2000)
      const formatDOB = (dateVal: any) => {
        if (!dateVal) return 'N/A'
        const d = new Date(dateVal)
        if (isNaN(d.getTime())) return String(dateVal)
        const day = String(d.getDate()).padStart(2, '0')
        const month = String(d.getMonth() + 1).padStart(2, '0')
        const year = d.getFullYear()
        return `${day}/${month}/${year}`
      }

      const nomineeNameUpper = p.nominee_name ? String(p.nominee_name).toUpperCase() : 'N/A'
      const nomineeFatherNameUpper = p.father_husband_name ? String(p.father_husband_name).toUpperCase() : 'N/A'
      const nominationReasonStr = p.reason_for_nomination || 'N/A'

      // Format Nominee Aadhaar/EPIC
      const rawNomineeAadhaarEpic = p.nominee_aadhaar_epic || 'N/A'
      const maskedNomineeAadhaar = rawNomineeAadhaarEpic.length >= 4
        ? `XXXX-XXXX-${rawNomineeAadhaarEpic.slice(-4).toUpperCase()}`
        : 'N/A'

      // Build nominated plots table rows
      const tableRows: any[] = []
      const mouzaSet = new Set<string>()
      const plotNoSet = new Set<string>()

      if (plotContributions.length > 0) {
        for (const pc of plotContributions) {
          const plotNo = pc.plot_number || 'N/A'
          const shareAcres = Number(pc.nominated_share_acres ?? 0)
          
          let mouza = ''
          let khatianNo = 'NA'
          let matchedPlot: any = null
          for (const c of claims) {
            matchedPlot = (c.form_i_claim_plot || []).find((fip: any) => fip.id === pc.form_i_claim_plot_id || fip.plot_no === pc.plot_number)
            if (matchedPlot) {
              mouza = matchedPlot.mouza || c.mouza || mouza
              khatianNo = matchedPlot.khatian_no || c.khatian_no || khatianNo
              break
            }
          }

          const totalPlotAreaVal = matchedPlot?.total_ror_area ? Number(matchedPlot.total_ror_area).toFixed(4) : shareAcres.toFixed(4)
          const ownShareAreaVal = matchedPlot?.own_share_acres ? Number(matchedPlot.own_share_acres).toFixed(4) : shareAcres.toFixed(4)

          // Query authoritative acquisition mode & mouza name from acquisition.plot_schedule + master.mouza & acq_proposal
          let acqMethodName = ''
          let displayPlotNo = plotNo
          try {
            const rawSched: any = await db.$queryRawUnsafe(
              `SELECT am.aquisition_method, m.mouza_en, ps.state_lgd, ps.mouza_lgd, ps.plot_ty, ps.plot_number
               FROM acquisition.plot_schedule ps
               JOIN acquisition.acq_proposal ap ON ap.proposal_id = ps.proposal_id
               LEFT JOIN master.acqu_mode am ON am.acq_mode_id = ap.acq_mode_id
               LEFT JOIN master.mouza m ON m.mouza_lgd = ps.mouza_lgd
               WHERE ps.plot_no = $1 
               LIMIT 1`,
              plotNo
            )
            if (rawSched?.[0]?.aquisition_method) {
              acqMethodName = rawSched[0].aquisition_method
            }
            if (rawSched?.[0]?.mouza_en && (!mouza || mouza === 'NA')) {
              mouza = rawSched[0].mouza_en
            }
            if (rawSched?.[0]) {
              displayPlotNo = getDisplayPlotNo(plotNo, rawSched[0].state_lgd, rawSched[0].mouza_lgd, rawSched[0].plot_ty)
            } else {
              displayPlotNo = getDisplayPlotNo(plotNo)
            }
          } catch (_) {
            displayPlotNo = getDisplayPlotNo(plotNo)
          }

          if (!mouza) mouza = 'NA'

          const acqMode = (acqMethodName || 'DIRECT_PURCHASE').toUpperCase()

          let directPurchaseArea = 'NA'
          let cbaArea = 'NA'
          let laArea = 'NA'
          let directPurchaseRef = 'NA'
          let cbaLaRef = 'NA'

          if (acqMode.includes('DIRECT') || acqMode.includes('PURCHASE')) {
            directPurchaseArea = shareAcres.toFixed(4)
            directPurchaseRef = 'Direct Purchase'
          } else if (acqMode.includes('LA') || acqMode.includes('RFCTLARR')) {
            laArea = shareAcres.toFixed(4)
            cbaLaRef = 'LA Act'
          } else if (acqMode.includes('CBA')) {
            cbaArea = shareAcres.toFixed(4)
            cbaLaRef = 'CBA Act'
          } else {
            directPurchaseArea = shareAcres.toFixed(4)
            directPurchaseRef = 'Direct Purchase'
          }

          mouzaSet.add(mouza)
          plotNoSet.add(displayPlotNo)

          tableRows.push({
            SlNo: tableRows.length + 1,
            NomineeName: p.nominee_name || 'NA',
            LandOwnerName: landloserName,
            RelationWithNominee: p.relationship_with_landloser || 'NA',
            Relationship: p.relationship_with_landloser || 'NA',
            RelationshipWithLandloser: p.relationship_with_landloser || 'NA',
            MouzaName: mouza,
            Mouza: mouza,
            PlotNumber: displayPlotNo,
            PlotNo: displayPlotNo,
            TotalPlotArea: totalPlotAreaVal,
            KhatianNo: khatianNo,
            OwnShareArea: ownShareAreaVal,
            NominatedShareAcres: shareAcres.toFixed(4),
            OwnershipSource: 'NA',
            OwnershipReference: 'NA',
            DirectPurchaseArea: directPurchaseArea,
            CBAArea: cbaArea,
            LAArea: laArea,
            TotalArea: shareAcres.toFixed(4),
            DirectPurchaseReference: directPurchaseRef,
            CBALAReference: cbaLaRef,
            Remarks: 'NA',
            ClaimantName: primaryClaim.claimant_name || claimantNamesStr,
            ClaimCode: primaryClaim.claim_code || claimCodesStr,
          })
        }
      } else {
        // Fallback to contribution claims plots
        for (const c of claims) {
          const plots = c.form_i_claim_plot || []
          for (const pl of plots) {
            const plotNo = pl.display_plot_no || pl.plot_no || pl.plot_number || 'NA'
            const mouza = pl.mouza || c.mouza || 'NA'
            const khatianNo = pl.khatian_no || c.khatian_no || 'NA'
            const shareAcres = Number(pl.own_share_acres || pl.share_acres || 0)
            const acqMode = 'DIRECT_PURCHASE'

            let directPurchaseArea = 'NA'
            let cbaArea = 'NA'
            let laArea = 'NA'
            let directPurchaseRef = 'NA'
            let cbaLaRef = 'NA'

            if (acqMode.includes('DIRECT') || acqMode.includes('PURCHASE')) {
              directPurchaseArea = shareAcres.toFixed(4)
              directPurchaseRef = 'Direct Purchase'
            } else if (acqMode.includes('LA') || acqMode.includes('RFCTLARR')) {
              laArea = shareAcres.toFixed(4)
              cbaLaRef = 'LA Act'
            } else if (acqMode.includes('CBA')) {
              cbaArea = shareAcres.toFixed(4)
              cbaLaRef = 'CBA Act'
            } else {
              directPurchaseArea = shareAcres.toFixed(4)
              directPurchaseRef = 'Direct Purchase'
            }

            mouzaSet.add(mouza)
            plotNoSet.add(plotNo)

            tableRows.push({
              SlNo: tableRows.length + 1,
              NomineeName: p.nominee_name || 'NA',
              LandOwnerName: landloserName,
              RelationWithNominee: p.relationship_with_landloser || 'NA',
              Relationship: p.relationship_with_landloser || 'NA',
              RelationshipWithLandloser: p.relationship_with_landloser || 'NA',
              MouzaName: mouza,
              Mouza: mouza,
              PlotNumber: plotNo,
              PlotNo: plotNo,
              TotalPlotArea: pl.total_ror_area ? Number(pl.total_ror_area).toFixed(4) : shareAcres.toFixed(4),
              KhatianNo: khatianNo,
              OwnShareArea: pl.own_share_acres ? Number(pl.own_share_acres).toFixed(4) : shareAcres.toFixed(4),
              NominatedShareAcres: shareAcres.toFixed(4),
              OwnershipSource: 'NA',
              OwnershipReference: 'NA',
              DirectPurchaseArea: directPurchaseArea,
              CBAArea: cbaArea,
              LAArea: laArea,
              TotalArea: shareAcres.toFixed(4),
              DirectPurchaseReference: directPurchaseRef,
              CBALAReference: cbaLaRef,
              Remarks: 'NA',
              ClaimantName: c.claimant_name || 'NA',
              ClaimCode: c.claim_code || 'NA',
            })
          }
        }
      }

      const allMouzasStr = Array.from(mouzaSet).filter(Boolean).join(', ') || 'NA'
      const allPlotsStr = Array.from(plotNoSet).filter(Boolean).join(', ') || 'NA'
      const entryDateStr = p.entry_ts
        ? new Date(p.entry_ts).toLocaleDateString('en-IN')
        : new Date().toLocaleDateString('en-IN')

      // Direct database lookup for PAN number to bypass any stale ORM client mapping
      let nomineePan = (p as any).nominee_pan_no
      if (!nomineePan && p?.id) {
        try {
          const rawRows: any = await db.$queryRawUnsafe(
            `SELECT nominee_pan_no FROM public.nominee_pool WHERE id = $1 LIMIT 1`,
            p.id
          )
          if (rawRows?.[0]?.nominee_pan_no) {
            nomineePan = rawRows[0].nominee_pan_no
          }
        } catch (_) {}
      }
      if (!nomineePan && context?.form_data) {
        nomineePan = context.form_data.NomineePanNo || context.form_data.nominee_pan_no || context.form_data.pan_no || context.form_data.PANNumber
      }

      const nomineePanNoUpper = nomineePan && nomineePan !== 'N/A' && nomineePan !== 'null'
        ? String(nomineePan).toUpperCase()
        : 'N/A'

      return {
        fields: {
          ApplicationCode: `FORM-A-${p.id.slice(0, 8).toUpperCase()}`,

          // Land Loser / Land Owner Information (form_i_claim & land_loser_master)
          LandLoserName: landloserName,
          LandloserName: landloserName,
          LandOwnerName: landloserName,
          ClaimantName: landloserName,

          FatherName: landloserFatherName,
          LandloserFatherName: landloserFatherName,
          LandloserFatherHusbandName: landloserFatherName,

          PresentAddress: landloserPresentAddr,
          PermanentAddress: landloserPermAddr,
          LandloserPresentAddress: landloserPresentAddr,
          LandloserPermanentAddress: landloserPermAddr,
          LandloserAddress: landloserPresentAddr,

          VoterNo: landloserEpicNo,
          EpicNo: landloserEpicNo,
          LandloserEpicNo: landloserEpicNo,
          VoterCardNo: landloserEpicNo,

          AadhaarNo: landloserAadhaarNo,
          LandloserAadhaarNo: landloserAadhaarNo,

          Occupation: landloserOccupation,
          LandloserOccupation: landloserOccupation,

          // Land Loser Passport Photo (Right-side photo tag)
          ApplicantPhoto: photoPath,
          Photo: photoPath,
          PassportPhoto: photoPath,
          LandloserPhoto: photoPath,

          // Item 6 Table Nominee & Relationship (normal case & from relationship_with_landloser column)
          NomineeName: p.nominee_name || 'N/A',
          NomineeBlockName: nomineeNameUpper,
          RelationWithNominee: p.relationship_with_landloser || 'N/A',
          Relationship: p.relationship_with_landloser || 'N/A',
          RelationshipWithLandloser: p.relationship_with_landloser || 'N/A',

          // Section 7 Bio-Data Information (BLOCK LETTERS & DD/MM/YYYY)
          NomineeFatherName: nomineeFatherNameUpper,
          NomineeFatherHusbandName: nomineeFatherNameUpper,
          
          NomineeDOB: formatDOB(p.date_of_birth),
          DateOfBirth: formatDOB(p.date_of_birth),
          
          NomineeAddress: p.present_address
            ? (p.present_address === p.permanent_address || !p.permanent_address ? p.present_address : `${p.present_address} & ${p.permanent_address}`)
            : 'N/A',
          NomineePresentAddress: p.present_address || 'N/A',
          NomineePermanentAddress: p.permanent_address || p.present_address || 'N/A',
          
          NomineeGender: p.gender || 'N/A',
          Gender: p.gender || 'N/A',

          CommunityCategory: p.caste_category || 'General',
          NomineeCategory: p.caste_category || 'General',
          CasteCategory: p.caste_category || 'General',

          NomineeAadhaarEpic: rawNomineeAadhaarEpic,
          NomineeAadhaarNo: maskedNomineeAadhaar,
          NomineePanNo: nomineePanNoUpper,
          NomineePanCardNo: nomineePanNoUpper,
          NomineePan: nomineePanNoUpper,
          PanNo: nomineePanNoUpper,
          PANNumber: nomineePanNoUpper,
          PANNo: nomineePanNoUpper,
          PAN_Number: nomineePanNoUpper,
          PAN: nomineePanNoUpper,
          EducationalQualification: p.educational_qualification || 'N/A',
          
          // Item 8: Reason for nomination from nominee_pool.reason_for_nomination column
          NominationReason: nominationReasonStr,
          ReasonForNomination: nominationReasonStr,
          Reason: nominationReasonStr,

          // Land Metrics & Nomination Application Metadata
          PooledAcreage: pooledAcreage.toFixed(4),
          NominatedShareAcres: pooledAcreage.toFixed(4),
          TotalOfferedArea: pooledAcreage.toFixed(4),
          EligibleForEmployment: isEligibleForEmployment ? 'YES (>= 2.0 Acres)' : 'NO (< 2.0 Acres)',
          IsEligible: isEligibleForEmployment,
          ClaimCode: claimCodesStr,
          Mouza: allMouzasStr,
          PlotNumbers: allPlotsStr,
          ApplicationDate: entryDateStr,
          Status: isEligibleForEmployment ? 'UNLOCKED_FOR_EMPLOYMENT' : 'POOLED',
        },
        tables: {
          NominatedPlots: tableRows,
          LandParcels: tableRows,
          Plots: tableRows,
        },
      }
    } catch (err: any) {
      console.error('Error resolving FormAResolver:', err)
      return {
        fields: {
          ApplicationCode: applicationId,
          NomineeName: 'Error Loading',
          Status: 'ERROR',
        },
        tables: {
          NominatedPlots: [],
          LandParcels: [],
          Plots: [],
        },
      }
    }
  }
}
