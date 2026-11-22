import { IDocumentResolver, DocumentResolverResult } from '../../domain/IDocumentResolver'
import { db } from '@/lib/db'
import { getDisplayPlotNo } from '@/shared/utils/plot.utils'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'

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

      // Fetch nomination pool record with linked contributions and plots
      // Schema-honest: contribution -> claim via form_i_claim_id ?? share_register.claim_id (no @relation).
      const pool = await db.employment_nominee_pool.findFirst({
        where: {
          OR: [
            { pool_id: cleanId },
            { nominee_name: cleanId },
            { nominee_pan_hash: cleanId },
          ],
        },
        include: {
          nominee_pool_contribution: {
            include: {
              share_register: true,
            },
          },
        },
      })

      // Batched claim lookup (contribution.form_i_claim_id ?? share_register.claim_id).
      const formAContribs = pool?.nominee_pool_contribution ?? []
      const formAClaimIds = [...new Set(formAContribs.map((c) => c.form_i_claim_id ?? c.share_register?.claim_id).filter(Boolean))] as string[]
      const formAClaimRows = formAClaimIds.length
        ? await db.form_i_claim.findMany({
            where: { id: { in: formAClaimIds } },
            include: { form_i_claim_plot: true },
          })
        : []
      const formAClaimMap = new Map(formAClaimRows.map((c) => [c.id, c]))

      if (!pool) {
        return {
          fields: {
            ApplicationId: cleanId,
            ApplicationCode: cleanId,
            NomineeName: 'N/A',
            LandloserName: 'N/A',
            LandOwnerName: 'N/A',
            ApplicationDate: new Date().toLocaleDateString('en-IN'),
            Status: 'NOT_FOUND',
          },
          tables: {
            NomineePlotTable: [],
            NominatedPlots: [],
          },
        }
      }

      const p = pool as any
      const contributions = formAContribs.map((c: any) => ({
        ...c,
        form_i_claim: formAClaimMap.get(c.form_i_claim_id ?? c.share_register?.claim_id ?? '') ?? null,
      }))
      const plotContributions = p.nomineePlotContributions || p.nominee_plot_contribution || []

      // Target contribution resolution (if contribution_id is passed in context for multi-owner separate Form-A)
      const targetContributionId = context?.contribution_id ? String(context.contribution_id).trim() : ''
      const targetContrib = targetContributionId
        ? contributions.find((c: any) => c.id === targetContributionId)
        : null

      // Primary claim and claimant information
      const claims = contributions.map((c: any) => c.form_i_claim).filter(Boolean)
      const primaryClaim = (targetContrib?.form_i_claim || claims[0] || {}) as any

      // Land Loser profile
      const landloserName = primaryClaim.claimant_name || 'N/A'
      const landloserFatherName = primaryClaim.father_husband_name || 'N/A'
      const landloserPresentAddr = primaryClaim.present_address || 'N/A'
      const landloserPermAddr = primaryClaim.permanent_address || landloserPresentAddr
      const landloserEpicNo = IdentityCryptoService.decrypt(primaryClaim.epic_no_enc) || primaryClaim.epic_no || 'N/A'
      const landloserOccupation = primaryClaim.occupation || 'N/A'

      const rawLandloserAadhaar = primaryClaim.pan_number || primaryClaim.pan_last4 || ''
      const landloserAadhaarNo = rawLandloserAadhaar && rawLandloserAadhaar.length >= 4
        ? `•••• •••• ${rawLandloserAadhaar.slice(-4).toUpperCase()}`
        : 'N/A'

      // Land Loser Passport Photo File Resolution (Right-side photo tag)
      const photoDocId = primaryClaim.photo_doc_id || ''
      let photoBuffer: Buffer | null = null
      if (photoDocId) {
        try {
          const fileRec = await db.file_record.findFirst({
            where: { OR: [{ file_id: photoDocId }, { original_name: photoDocId }] },
            include: { file_version: { orderBy: { version_number: 'desc' }, take: 1 } },
          })
          if (fileRec?.file_version?.[0]?.storage_path) {
            const { storageProvider } = await import('@/infrastructure/di/modules/file.di')
            photoBuffer = await storageProvider.download(fileRec.file_version[0].storage_path)
          }
        } catch (err) {
          console.warn('Failed to download FormA photo:', err)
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

      // Build claimant map for multi-claim resolution
      // Claimant profiles keyed by the claim's owner (pan_hash is the identity key)
      const claimantMap = new Map<string, any>()
      for (const c of claims) {
        const key = c.owner?.pan_hash
        if (key && !claimantMap.has(key)) {
          claimantMap.set(key, c.owner)
        }
      }

      // Build nominated plots table rows
      const tableRows: any[] = []
      const mouzaSet = new Set<string>()
      const plotNoSet = new Set<string>()

      const targetClaimPlots = primaryClaim?.form_i_claim_plot || []
      const targetPlotIds = new Set(targetClaimPlots.map((tp: any) => tp.id))
      const targetPlotNos = new Set(targetClaimPlots.map((tp: any) => tp.plot_no || tp.plot_number))

      const activePlotContributions = targetContrib
        ? (plotContributions.filter((pc: any) =>
            (pc.form_i_claim_plot_id && targetPlotIds.has(pc.form_i_claim_plot_id)) ||
            (pc.plot_number && targetPlotNos.has(pc.plot_number))
          ).length > 0
            ? plotContributions.filter((pc: any) =>
                (pc.form_i_claim_plot_id && targetPlotIds.has(pc.form_i_claim_plot_id)) ||
                (pc.plot_number && targetPlotNos.has(pc.plot_number))
              )
            : plotContributions)
        : plotContributions

      if (activePlotContributions.length > 0) {
        let slIdx = 1
        for (const pc of activePlotContributions) {
          const plotNo = pc.plot_number || 'N/A'
          const shareAcres = Number(pc.nominated_share_acres ?? 0)
          
          let mouza = ''
          let khatianNo = 'NA'
          let matchedPlot: any = null
          let matchedClaim: any = primaryClaim

          for (const c of claims) {
            matchedPlot = (c.form_i_claim_plot || []).find(
              (fip: any) => fip.id === pc.form_i_claim_plot_id || fip.plot_no === pc.plot_number
            )
            if (matchedPlot) {
              mouza = matchedPlot.mouza || c.mouza || mouza
              khatianNo = matchedPlot.khatian_no || c.khatian_no || khatianNo
              matchedClaim = c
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
            if (rawSched?.[0]?.plot_number) {
              displayPlotNo = rawSched[0].plot_number
            } else if (rawSched?.[0]) {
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

          const plotOwnerProfile = matchedClaim?.owner?.pan_hash ? claimantMap.get(matchedClaim.owner.pan_hash) : null
          const plotOwnerName = plotOwnerProfile?.full_name || matchedClaim?.claimant_name || landloserName

          mouzaSet.add(mouza)
          plotNoSet.add(displayPlotNo)

          tableRows.push({
            SlNo: slIdx++,
            NomineeName: p.nominee_name || 'N/A',
            LandOwnerName: plotOwnerName,
            RelationWithNominee: p.relationship_with_landloser || 'N/A',
            MouzaName: mouza,
            PlotNumber: displayPlotNo,
            PlotNo: displayPlotNo,
            TotalPlotArea: totalPlotAreaVal,
            KhatianNo: khatianNo,
            OwnShareArea: ownShareAreaVal,
            OwnershipSource: 'Inherited',
            OwnershipReference: 'RS/LR Record',
            DirectPurchaseArea: directPurchaseArea,
            CBAArea: cbaArea,
            LAArea: laArea,
            TotalArea: shareAcres.toFixed(4),
            DirectPurchaseReference: directPurchaseRef,
            CBALAReference: cbaLaRef,
            Remarks: 'NA',
          })
        }
      } else {
        // Fallback to contribution claims plots
        const activeClaims = targetContrib && primaryClaim?.id ? [primaryClaim] : claims
        let slIdx = 1
        for (const c of activeClaims) {
          const plots = c.form_i_claim_plot || []
          const cProfile = c.owner?.pan_hash ? claimantMap.get(c.owner.pan_hash) : null
          const cOwnerName = cProfile?.full_name || c.claimant_name || landloserName

          for (const pl of plots) {
            let plotNo = pl.plot_no || pl.plot_number || 'NA'
            let mouza = pl.mouza || c.mouza || 'NA'
            const khatianNo = pl.khatian_no || c.khatian_no || 'NA'
            const shareAcres = Number(pl.own_share_acres || pl.share_acres || 0)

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
              if (rawSched?.[0]?.plot_number) {
                displayPlotNo = rawSched[0].plot_number
              } else if (rawSched?.[0]) {
                displayPlotNo = getDisplayPlotNo(plotNo, rawSched[0].state_lgd, rawSched[0].mouza_lgd, rawSched[0].plot_ty)
              } else {
                displayPlotNo = getDisplayPlotNo(plotNo)
              }
            } catch (_) {
              displayPlotNo = getDisplayPlotNo(plotNo)
            }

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
              SlNo: slIdx++,
              NomineeName: p.nominee_name || 'N/A',
              LandOwnerName: cOwnerName,
              RelationWithNominee: p.relationship_with_landloser || 'N/A',
              MouzaName: mouza,
              PlotNumber: displayPlotNo,
              PlotNo: displayPlotNo,
              TotalPlotArea: pl.total_ror_area ? Number(pl.total_ror_area).toFixed(4) : shareAcres.toFixed(4),
              KhatianNo: khatianNo,
              OwnShareArea: pl.own_share_acres ? Number(pl.own_share_acres).toFixed(4) : shareAcres.toFixed(4),
              OwnershipSource: 'Inherited',
              OwnershipReference: 'RS/LR Record',
              DirectPurchaseArea: directPurchaseArea,
              CBAArea: cbaArea,
              LAArea: laArea,
              TotalArea: shareAcres.toFixed(4),
              DirectPurchaseReference: directPurchaseRef,
              CBALAReference: cbaLaRef,
              Remarks: 'NA',
            })
          }
        }
      }

      const allMouzasStr = Array.from(mouzaSet).filter(Boolean).join(', ') || 'NA'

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

      const nomineeAddress = p.present_address
        ? (p.present_address === p.permanent_address || !p.permanent_address ? p.present_address : `${p.present_address} & ${p.permanent_address}`)
        : 'N/A'

      return {
        fields: {
          ApplicantPhoto: photoBuffer || null,
          LandLoserName: landloserName,
          FatherName: landloserFatherName,
          PresentAddress: landloserPresentAddr,
          PermanentAddress: landloserPermAddr,
          VoterCardNo: landloserEpicNo,
          VoterNo: landloserEpicNo,
          VoterId: landloserEpicNo,
          AadhaarNo: landloserAadhaarNo,
          Occupation: landloserOccupation,
          SlNo: 1,
          NomineeName: p.nominee_name || 'N/A',
          NomineeBlockName: nomineeNameUpper,
          LandOwnerName: landloserName,
          RelationWithNominee: p.relationship_with_landloser || 'N/A',
          MouzaName: allMouzasStr,
          DirectPurchaseReference: tableRows.some(r => r.DirectPurchaseArea !== 'NA' && r.DirectPurchaseArea !== '0.0000') ? 'Direct Purchase' : 'NA',
          CBALAReference: tableRows.some(r => r.CBAArea !== 'NA' && r.CBAArea !== '0.0000') ? 'CBA Act' : (tableRows.some(r => r.LAArea !== 'NA' && r.LAArea !== '0.0000') ? 'LA Act' : 'NA'),
          Remarks: 'NA',
          TotalOfferedArea: (targetContrib ? Number(targetContrib.share_acres ?? 0) : pooledAcreage).toFixed(4),
          GrandTotalLand: (targetContrib ? Number(targetContrib.share_acres ?? 0) : pooledAcreage).toFixed(4),
          TotalPooledArea: pooledAcreage.toFixed(4),
          NomineeFatherName: nomineeFatherNameUpper,
          NomineeDOB: formatDOB(p.date_of_birth),
          NomineeAddress: nomineeAddress,
          NomineeGender: p.gender || 'N/A',
          CommunityCategory: p.caste_category || 'General',
          NomineePanNo: nomineePanNoUpper,
          NominationReason: nominationReasonStr,
        },
        tables: {
          NominatedPlots: tableRows,
          Plots: tableRows,
          NomineePlotTable: tableRows,
        },
      }
    } catch (err: any) {
      console.error('Error resolving FormAResolver:', err)
      return {
        fields: {
          ApplicantPhoto: '',
          LandLoserName: 'N/A',
          FatherName: 'N/A',
          PresentAddress: 'N/A',
          PermanentAddress: 'N/A',
          VoterCardNo: 'N/A',
          VoterNo: 'N/A',
          VoterId: 'N/A',
          AadhaarNo: 'N/A',
          Occupation: 'N/A',
          SlNo: 1,
          NomineeName: 'Error Loading',
          NomineeBlockName: 'N/A',
          LandOwnerName: 'N/A',
          RelationWithNominee: 'N/A',
          MouzaName: 'N/A',
          DirectPurchaseReference: 'NA',
          CBALAReference: 'NA',
          Remarks: 'NA',
          TotalOfferedArea: '0.0000',
          GrandTotalLand: '0.0000',
          NomineeFatherName: 'N/A',
          NomineeDOB: 'N/A',
          NomineeAddress: 'N/A',
          NomineeGender: 'N/A',
          CommunityCategory: 'General',
          NomineePanNo: 'N/A',
          NominationReason: 'N/A',
        },
        tables: {
          NominatedPlots: [],
          Plots: [],
          NomineePlotTable: [],
        },
      }
    }
  }
}

