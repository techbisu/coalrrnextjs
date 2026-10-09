import { IDocumentResolver, DocumentResolverResult } from '../../domain/IDocumentResolver'
import { db } from '@/lib/db'
import { getDisplayPlotNo } from '@/shared/utils/plot.utils'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'
import fs from 'fs'
import path from 'path'
import { createHash } from 'crypto'

function findFileById(dir: string, fileId: string): string | null {
  if (!fs.existsSync(dir)) return null
  try {
    const items = fs.readdirSync(dir)
    for (const item of items) {
      const fullPath = path.join(dir, item)
      try {
        const stat = fs.statSync(fullPath)
        if (stat.isDirectory()) {
          const res = findFileById(fullPath, fileId)
          if (res) return res
        } else if (item.includes(fileId)) {
          return fullPath
        }
      } catch {}
    }
  } catch {}
  return null
}

/**
 * FormIResolver — Citizen Land/Employment Intake (Form-I)
 *
 * Form-I captures the landowner's personal declaration, bank details,
 * land plot ownerships, and consent for compensation.
 *
 * Template: src/lib/engines/docx/templates/Form-I-Template.docx
 */
export class FormIResolver implements IDocumentResolver {
  async resolve(
    applicationId: string,
    context?: Record<string, any>
  ): Promise<DocumentResolverResult> {
    try {
      const claim = await db.form_i_claim.findFirst({
        where: {
          OR: [
            { id: applicationId },
            { claim_code: applicationId },
          ],
        },
        include: {
          form_i_claim_plot: true,
        },
      })

      if (!claim) {
        return {
          fields: {
            ClaimCode: applicationId,
            LandOwnerName: 'N/A',
            ApplicationDate: new Date().toLocaleDateString('en-IN'),
          },
          tables: {
            LandParcels: [],
          },
        }
      }

      const c = claim as any

      // 1. Resolve master.land_owner
      let masterOwner: any = null
      if (claim.owner_id) {
        masterOwner = await (db as any).land_owner.findFirst({ where: { id: claim.owner_id } }).catch(() => null)
      }
      if (!masterOwner && claim.citizen_id_hash) {
        masterOwner = await db.land_owner.findFirst({
          where: {
            OR: [
              { pan_hash: claim.citizen_id_hash },
              { pan_hash: claim.citizen_id_hash.padEnd(64, ' ') },
            ],
          },
        }).catch(() => null)
      }

      // Parse metadata if present
      let metaObj: any = null
      if (c.meta) {
        try {
          metaObj = typeof c.meta === 'string' ? JSON.parse(c.meta) : c.meta
        } catch {}
      }

      // 2. Resolve citizen.account using multi-key lookup
      let citizenAcc: any = null
      if (claim.citizen_id) {
        citizenAcc = await db.account.findUnique({ where: { id: claim.citizen_id } }).catch(() => null)
      }
      if (!citizenAcc && claim.owner_id) {
        citizenAcc = await db.account.findFirst({ where: { owner_id: claim.owner_id } }).catch(() => null)
      }
      if (!citizenAcc && masterOwner?.id) {
        citizenAcc = await db.account.findFirst({ where: { owner_id: masterOwner.id } }).catch(() => null)
      }
      if (!citizenAcc && claim.citizen_id_hash) {
        const cleanH = claim.citizen_id_hash.trim()
        citizenAcc = await db.account.findUnique({ where: { pan_hash: cleanH } }).catch(() => null)
      }
      if (!citizenAcc && metaObj?.pan_hash) {
        citizenAcc = await db.account.findUnique({ where: { pan_hash: String(metaObj.pan_hash).trim() } }).catch(() => null)
      }
      if (!citizenAcc && metaObj?.pan) {
        const stdH = IdentityCryptoService.hashPAN(String(metaObj.pan).trim().toUpperCase())
        if (stdH) {
          citizenAcc = await db.account.findUnique({ where: { pan_hash: stdH } }).catch(() => null)
        }
      }

      // Fallback: If still not matched, decrypt encrypted accounts to match legacy hash or PAN string
      if (!citizenAcc) {
        try {
          const accs = await db.account.findMany({
            select: {
              id: true,
              owner_id: true,
              pan_hash: true,
              full_name: true,
              father_husband_name: true,
              pan_number_enc: true,
              gender: true,
              date_of_birth: true,
            },
          })
          const targetCleanH = claim.citizen_id_hash ? claim.citizen_id_hash.trim().toLowerCase() : ''
          const targetMetaPan = metaObj?.pan ? String(metaObj.pan).trim().toUpperCase() : ''
          for (const a of accs) {
            if (a.pan_number_enc) {
              const plain = IdentityCryptoService.decrypt(a.pan_number_enc)?.trim().toUpperCase()
              if (plain) {
                const stdH = IdentityCryptoService.hashPAN(plain)?.toLowerCase()
                const legH = createHash('sha256').update(`PAN:${plain}`).digest('hex').slice(0, 16).toLowerCase()
                if (
                  (targetCleanH && (targetCleanH === stdH || targetCleanH === legH)) ||
                  (targetMetaPan && targetMetaPan === plain)
                ) {
                  citizenAcc = a
                  break
                }
              }
            }
          }
        } catch {}
      }

      // 3. Resolve PAN number (plain text)
      let plainPan = ''
      if (citizenAcc?.pan_number_enc) {
        try {
          plainPan = IdentityCryptoService.decrypt(citizenAcc.pan_number_enc) || ''
        } catch {}
      }
      if (!plainPan && masterOwner?.pan_number_enc) {
        try {
          plainPan = IdentityCryptoService.decrypt(masterOwner.pan_number_enc) || ''
        } catch {}
      }
      if (!plainPan && metaObj?.pan) {
        plainPan = String(metaObj.pan).trim().toUpperCase()
      }
      if (!plainPan && c.pan_number) {
        plainPan = c.pan_number
      }

      // 4. Resolve Names & Demographics
      const ownerName = citizenAcc?.full_name || masterOwner?.full_name || c.claimant_name || 'N/A'
      const fatherName = citizenAcc?.father_husband_name || masterOwner?.father_husband_name || c.father_husband_name || context?.form_data?.FatherOrHusbandName || 'N/A'
      const panNo = plainPan || (citizenAcc?.pan_last4 ? `•••• •••• ${citizenAcc.pan_last4}` : 'N/A')

      // 5. Resolve Voter ID (EPIC)
      let epicNo = ''
      if (c.epic_no_enc) {
        try {
          epicNo = IdentityCryptoService.decrypt(c.epic_no_enc) || ''
        } catch {}
      }
      if (!epicNo && masterOwner?.epic_no_enc) {
        try {
          epicNo = IdentityCryptoService.decrypt(masterOwner.epic_no_enc) || ''
        } catch {}
      }
      if (!epicNo && c.epic_no) {
        epicNo = c.epic_no
      }
      if (!epicNo && context?.form_data?.EpicNumber) {
        epicNo = context.form_data.EpicNumber
      }
      if (!epicNo && context?.form_data?.epic_no) {
        epicNo = context.form_data.epic_no
      }
      if (!epicNo && context?.form_data?.epicNo) {
        epicNo = context.form_data.epicNo
      }
      if (!epicNo) {
        epicNo = 'N/A'
      }

      // 6. Resolve Address with fallback to LGD Master Lookups
      const decls: any[] = Array.isArray(c.statutory_declarations) ? (c.statutory_declarations as any[]) : []
      const metaDecl = decls.find((d: any) => d.q_no === 0 || d.date_of_birth || d.village_lgd)

      let presentAddr = c.present_address?.trim() || masterOwner?.present_address?.trim() || ''
      let permAddr = c.permanent_address?.trim() || masterOwner?.permanent_address?.trim() || ''

      if (!presentAddr || presentAddr === 'N/A') {
        const vLgd = c.village_lgd || metaDecl?.village_lgd
        const bLgd = c.block_lgd || metaDecl?.block_lgd
        const dLgd = c.district_lgd || metaDecl?.district_lgd
        const sLgd = c.state_lgd || metaDecl?.state_lgd
        const pin = c.pincode || metaDecl?.pincode

        const addrParts: string[] = []
        if (vLgd) {
          try {
            const v = await db.village.findFirst({ where: { village_lgd: BigInt(String(vLgd)) } })
            if (v?.village_name) addrParts.push(`Vill: ${v.village_name}`)
          } catch {}
        }
        if (bLgd) {
          try {
            const b = (db as any).block ? await (db as any).block.findFirst({ where: { block_lgd: BigInt(String(bLgd)) } }) : null
            if (b?.block_en) addrParts.push(`Block: ${b.block_en}`)
          } catch {}
        }
        if (dLgd) {
          try {
            const d = await db.district.findFirst({ where: { district_lgd: BigInt(String(dLgd)) } })
            if (d?.district_en) addrParts.push(`Dist: ${d.district_en}`)
          } catch {}
        }
        if (sLgd) {
          try {
            const s = await db.state.findFirst({ where: { state_lgd: BigInt(String(sLgd)) } })
            if (s?.state_en) addrParts.push(`State: ${s.state_en}`)
          } catch {}
        }
        if (pin) {
          addrParts.push(`PIN: ${pin}`)
        }

        if (addrParts.length > 0) {
          presentAddr = addrParts.join(', ')
        }
      }

      if (!permAddr || permAddr === 'N/A') {
        permAddr = presentAddr
      }

      const fullAddr = (!presentAddr || presentAddr === 'N/A')
        ? (permAddr || 'N/A')
        : (presentAddr === permAddr ? presentAddr : `Present: ${presentAddr} | Permanent: ${permAddr}`)

      const occupation = c.occupation || masterOwner?.occupation || 'N/A'
      const gender = citizenAcc?.gender || masterOwner?.gender || c.gender || 'N/A'
      const dob = citizenAcc?.date_of_birth || masterOwner?.date_of_birth || metaDecl?.date_of_birth || c.date_of_birth || 'N/A'
      const nationality = c.nationality || masterOwner?.nationality || 'Indian'
      const religion = c.religion || masterOwner?.religion || 'N/A'
      const caste = c.caste_category || masterOwner?.caste_category || 'N/A'

      const bankName = c.bank_name || masterOwner?.bank_name || 'N/A'
      const bankBranch = c.bank_branch || masterOwner?.bank_branch || 'N/A'
      const bankAcc = c.bank_account_number || masterOwner?.bank_account_number || 'N/A'
      const ifsc = c.bank_ifsc || masterOwner?.bank_ifsc || 'N/A'

      // 7. Resolve Photo
      const photoDocId = c.photo_doc_id || masterOwner?.photo_doc_id || ''
      let photoPath = ''
      if (photoDocId) {
        try {
          const fileRec = await db.file_record.findFirst({
            where: { OR: [{ file_id: photoDocId }, { original_name: photoDocId }] },
            include: { file_version: { orderBy: { version_number: 'desc' }, take: 1 } },
          })
          if (fileRec?.file_version[0]?.storage_path) {
            const relPath = fileRec.file_version[0].storage_path
            const cleanRelPath = relPath.replace(/^uploads[\\/]/, '')
            const candidates = [
              path.join(/* turbopackIgnore: true */ process.cwd(), 'uploads', cleanRelPath),
              path.join(/* turbopackIgnore: true */ process.cwd(), 'uploads', relPath),
              relPath,
            ]
            for (const cp of candidates) {
              if (fs.existsSync(cp)) {
                photoPath = cp
                break
              }
            }
          }
        } catch {}

        if (!photoPath) {
          const uploadsDir = path.join(/* turbopackIgnore: true */ process.cwd(), 'uploads')
          const found = findFileById(uploadsDir, photoDocId)
          if (found && fs.existsSync(found)) {
            photoPath = found
          }
        }
      }

      const getDecl = (qNo: number) => decls.find((d: any) => d.q_no === qNo)

      // Q9 to Q15 Declarations
      const q9Answer = (c.prior_compensation_received !== null && c.prior_compensation_received !== undefined)
        ? (c.prior_compensation_received ? 'YES' : 'NO')
        : (getDecl(9)?.answer_boolean ? 'YES' : 'NO')
      const q9Details = c.prior_compensation_details || getDecl(9)?.details || 'N/A'

      const q11Answer = (c.prior_employment_linked !== null && c.prior_employment_linked !== undefined)
        ? (c.prior_employment_linked ? 'YES' : 'NO')
        : (getDecl(11)?.answer_boolean ? 'YES' : 'NO')
      const q11Details = c.prior_employment_details || getDecl(11)?.details || 'N/A'

      const q12Answer = (c.is_free_from_disputes !== null && c.is_free_from_disputes !== undefined)
        ? (c.is_free_from_disputes ? 'YES' : 'NO')
        : (getDecl(12)?.answer_boolean !== false ? 'YES' : 'NO')
      const q12Details = c.dispute_details || getDecl(12)?.details || 'N/A'

      const q13Answer = (c.is_free_from_encumbrances !== null && c.is_free_from_encumbrances !== undefined)
        ? (c.is_free_from_encumbrances ? 'YES' : 'NO')
        : (getDecl(13)?.answer_boolean !== false ? 'YES' : 'NO')
      const q13Details = c.encumbrance_details || getDecl(13)?.details || 'N/A'

      const q14Answer = (c.can_handover_possession !== null && c.can_handover_possession !== undefined)
        ? (c.can_handover_possession ? 'YES' : 'NO')
        : (getDecl(14)?.answer_boolean !== false ? 'YES' : 'NO')
      const q14Details = c.possession_reason || getDecl(14)?.details || 'N/A'

      const q15Answer = (c.opted_monetary_in_lieu_of_employment !== null && c.opted_monetary_in_lieu_of_employment !== undefined)
        ? (c.opted_monetary_in_lieu_of_employment ? 'YES' : 'NO')
        : (getDecl(15)?.answer_boolean ? 'YES' : 'NO')
      const q15Details = c.monetary_opt_reason || getDecl(15)?.details || 'N/A'

      const plotsList = claim.form_i_claim_plot || []

      const resolvedParcels = await Promise.all(
        plotsList.map(async (p: any) => {
          const plotSchedId = p.plot_schedule_id || p.plot_no
          const plot = plotSchedId
            ? await db.plot_schedule.findFirst({
                where: {
                  OR: [
                    ...(!isNaN(Number(plotSchedId)) ? [{ schedule_id: BigInt(plotSchedId) }] : []),
                    { plot_no: plotSchedId },
                    { plot_number: plotSchedId },
                  ],
                },
                include: {
                  mouza: true,
                  acq_proposal: {
                    include: {
                      acqu_mode: true,
                    },
                  },
                },
              })
            : null

          const pl = plot as any
          let mouzaName = pl?.mouza?.mouza_en || ''
          if (!mouzaName && pl?.mouza_lgd) {
            const m = await db.mouza.findFirst({ where: { mouza_lgd: pl.mouza_lgd } })
            if (m) mouzaName = m.mouza_en
          }
          if (!mouzaName && pl?.jl_no) {
            mouzaName = `JL-${pl.jl_no}`
          }
          if (!mouzaName) mouzaName = 'N/A'

          const rawPlotNo = p.plot_no || pl?.plot_no || pl?.plot_number || 'N/A'
          const displayPlotNo = getDisplayPlotNo(rawPlotNo, pl?.mouza?.state_lgd, pl?.mouza?.mouza_lgd)
          const ownShareArea = p.own_share_acres ? String(p.own_share_acres) : (pl?.own_share_acres ? String(pl.own_share_acres) : '0.0000')
          const totalArea = p.total_ror_area ? String(p.total_ror_area) : (pl?.to_be_acquired_area ? String(pl.to_be_acquired_area) : ownShareArea)
          const rawAcqMethod = pl?.acq_proposal?.acqu_mode?.aquisition_method || 'Direct Purchase'
          const isDirect = String(rawAcqMethod).toUpperCase().includes('DIRECT')
          const isCBA = !isDirect

          return {
            MouzaName: mouzaName,
            PlotNo: displayPlotNo,
            TotalArea: totalArea,
            KhatianNo: p.khatian_no || 'N/A',
            OwnShareArea: ownShareArea,
            LegalInstrument: p.link_deed_no ? `Deed ${p.link_deed_no}` : 'N/A',
            OwnershipDate: p.ownership_date ? new Date(p.ownership_date).toLocaleDateString('en-IN') : 'N/A',
            PreviousOwnerName: p.transferor_name || ownerName || 'N/A',
            PreviousOwnerFatherName: p.transferor_father_name || p.transferor_father_husband_name || fatherName || 'N/A',
            PreviouslyTransferredArea: '0.0000',
            SaleDeedArea: isDirect ? ownShareArea : 'NA',
            CBAArea: isCBA ? ownShareArea : 'NA',
            OfferedArea: ownShareArea,
            DirectPurchaseNoticeNo: isDirect ? 'Direct Purchase' : 'NA',
            CBANoticeNo: isCBA ? 'ECL/LA/NOTICE' : 'NA',
          }
        })
      )

      const primaryParcel = resolvedParcels.length > 0
        ? resolvedParcels[0]
        : {
            MouzaName: 'N/A',
            PlotNo: 'N/A',
            TotalArea: '0.0000',
            KhatianNo: 'N/A',
            OwnShareArea: '0.0000',
            LegalInstrument: 'N/A',
            OwnershipDate: 'N/A',
            PreviousOwnerName: 'N/A',
            PreviousOwnerFatherName: 'N/A',
            PreviouslyTransferredArea: '0.0000',
            SaleDeedArea: '0.0000',
            CBAArea: '0.0000',
            OfferedArea: '0.0000',
            DirectPurchaseNoticeNo: 'N/A',
            CBANoticeNo: 'N/A',
          }

      return {
        fields: {
          ClaimCode: claim.claim_code,

          // Land Owner Name (Q1)
          LandOwnerName: ownerName,

          // Father / Husband Name (Q2)
          FatherOrHusbandName: fatherName,

          // Address (Q3)
          PresentAddress: presentAddr,
          PermanentAddress: permAddr,
          FullAddress: fullAddr,

          // Voter (EPIC) & PAN Number (Q4, Q4 a)
          EpicNumber: epicNo,
          PanNumber: panNo,

          // Demographics (Q5 - Q8)
          Occupation: occupation,
          Gender: gender,
          DateOfBirth: dob,
          DOB: dob,
          Nationality: nationality,
          Religion: religion,
          CommunityCategory: caste,
          PhotoPath: photoPath,
          photo_doc_id: photoDocId,

          // Top-level Table Placeholders in Form-I-Template.docx
          MouzaName: primaryParcel.MouzaName,
          PlotNo: primaryParcel.PlotNo,
          TotalArea: primaryParcel.TotalArea,
          KhatianNo: primaryParcel.KhatianNo,
          OwnShareArea: primaryParcel.OwnShareArea,
          LegalInstrument: primaryParcel.LegalInstrument,
          OwnershipDate: primaryParcel.OwnershipDate,
          PreviousOwnerName: primaryParcel.PreviousOwnerName,
          PreviousOwnerFatherName: primaryParcel.PreviousOwnerFatherName,
          PreviouslyTransferredArea: primaryParcel.PreviouslyTransferredArea,
          SaleDeedArea: primaryParcel.SaleDeedArea,
          CBAArea: primaryParcel.CBAArea,
          OfferedArea: primaryParcel.OfferedArea,
          DirectPurchaseNoticeNo: primaryParcel.DirectPurchaseNoticeNo,
          CBANoticeNo: primaryParcel.CBANoticeNo,

          // Question 9: Prior Compensation
          CompensationReceived: q9Answer,
          CompensationDetails: q9Details,

          // Question 10: Bank Details
          BankName: bankName,
          BranchName: bankBranch,
          BankAccountNumber: bankAcc,
          IFSCCode: ifsc,

          // Question 11: Prior Employment Linked
          PreviousEmploymentClaim: q11Answer,
          EmploymentClaimDetails: q11Details,

          // Question 12: Disputes Free
          LandDisputeStatus: q12Answer,
          DisputeDetails: q12Details,

          // Question 13: Encumbrances Free
          EncumbranceFree: q13Answer,
          EncumbranceDetails: q13Details,

          // Question 14: Handover Possession
          PeacefulPossession: q14Answer,
          PossessionRemarks: q14Details,

          // Question 15: One Time Monetary Compensation
          OneTimeCompensationAccepted: q15Answer,
          CompensationRemarks: q15Details,

          ApplicationDate: claim.submitted_at ? new Date(claim.submitted_at).toLocaleDateString('en-IN') : new Date().toLocaleDateString('en-IN'),
          ApplicantPhoto: photoPath || (photoDocId ? `/api/files/${photoDocId}/download` : ''),
          ApplicantSignature: ownerName,
        },
        tables: {
          LandParcels: resolvedParcels.length > 0 ? resolvedParcels : [primaryParcel],
        },
      }
    } catch (err) {
      console.error('Error resolving FormIResolver:', err)
      return {
        fields: {
          ClaimCode: applicationId,
          LandOwnerName: 'N/A',
          ApplicationDate: new Date().toLocaleDateString('en-IN'),
        },
        tables: {
          LandParcels: [],
        },
      }
    }
  }
}
