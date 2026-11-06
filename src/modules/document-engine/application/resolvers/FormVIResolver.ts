import { IDocumentResolver, DocumentResolverResult } from '../../domain/IDocumentResolver'
import { db } from '@/lib/db'

function parseAddressParts(addr: string | null | undefined) {
  const res = {
    village: '—',
    postOffice: '—',
    policeStation: '—',
    district: '—',
    state: '—',
  }
  if (!addr || !addr.trim()) return res
  const text = addr.trim()

  const villMatch = text.match(/(?:vill(?:age)?|v\.?)[:\s-]+([^,;\n]+)/i)
  if (villMatch) res.village = villMatch[1].trim()

  const poMatch = text.match(/(?:p\.?o\.?|post(?:\s*office)?)[:\s-]+([^,;\n]+)/i)
  if (poMatch) res.postOffice = poMatch[1].trim()

  const psMatch = text.match(/(?:p\.?s\.?|police(?:\s*station)?)[:\s-]+([^,;\n]+)/i)
  if (psMatch) res.policeStation = psMatch[1].trim()

  const distMatch = text.match(/(?:dist(?:rict)?|d\.?)[:\s-]+([^,;\n]+)/i)
  if (distMatch) res.district = distMatch[1].trim()

  const stateMatch = text.match(/(?:state)[:\s-]+([^,;\n]+)/i)
  if (stateMatch) res.state = stateMatch[1].trim()

  if (res.village === '—' && text.includes(',')) {
    const parts = text.split(',').map((s) => s.trim()).filter(Boolean)
    if (parts.length >= 1) res.village = parts[0]
    if (parts.length >= 2) res.postOffice = parts[1]
    if (parts.length >= 3) res.policeStation = parts[2]
    if (parts.length >= 4) res.district = parts[3]
    if (parts.length >= 5) res.state = parts[4]
  } else if (res.village === '—') {
    res.village = text
  }

  return res
}

function formatDDMMYYYY(dateVal: any): string {
  if (!dateVal) return 'N/A'
  const d = new Date(dateVal)
  if (isNaN(d.getTime())) return String(dateVal)
  const day = String(d.getDate()).padStart(2, '0')
  const month = String(d.getMonth() + 1).padStart(2, '0')
  const year = d.getFullYear()
  return `${day}/${month}/${year}`
}

const FALLBACK_BLANK = '____________________'

/**
 * FormVIResolver — Statutory Form-VI Self Declaration of Relationship & ECL Witness Certification
 *
 * Implements CIL R&R Policy 2012 / ECL SOP Form-VI:
 * - Candidate self-declaration of relationship with participating landowner(s)
 * - Affirmation of no prior employment against land in CIL or subsidiaries
 * - XOR mutual exclusivity acknowledgment (no monetary award drawn on pooled plots)
 * - Two permanent ECL employee witness verification fields (Name, Designation, UM No, Place of Posting)
 */
export class FormVIResolver implements IDocumentResolver {
  async resolve(
    applicationId: string,
    context?: Record<string, any>
  ): Promise<DocumentResolverResult> {
    try {
      const cleanId = String(applicationId || '').trim()

      // 1. Resolve application and nomination pool
      let app = await db.application.findFirst({
        where: {
          OR: [
            { application_id: cleanId },
            { application_code: cleanId },
            { pool_id: cleanId },
          ],
        },
        include: {
          nominee_pool: {
            include: {
              nominee_pool_contribution: {
                include: {
                  share_register: true,
                },
              },
              land_owner: true,
            },
          },
          project: true,
        },
      })

      let pool: any = app?.nominee_pool || null

      if (!pool) {
        pool = await db.employment_nominee_pool.findFirst({
          where: {
            OR: [
              { pool_id: cleanId },
              { nominee_pan_hash: cleanId },
              { nominee_name: cleanId },
            ],
          },
          include: {
            nominee_pool_contribution: {
              include: {
                share_register: true,
              },
            },
            land_owner: true,
            project: true,
            application: {
              take: 1,
              orderBy: { entry_ts: 'desc' },
              include: { project: true },
            },
          },
        }) as any

        if (pool?.application?.[0]) {
          app = pool.application[0]
        }
      }

      if (!app && !pool) {
        return {
          fields: {
            ApplicationId: cleanId,
            ApplicationCode: cleanId,
            NomineeName: 'N/A',
            CandidateName: 'N/A',
            NomineeFatherName: 'N/A',
            LandOwnerName: 'N/A',
            Relationship: 'N/A',
            Status: 'NOT_FOUND',
            DateOfDeclaration: new Date().toLocaleDateString('en-IN'),
          },
          tables: {},
        }
      }

      // 2. Fetch linked contributions and claims to identify participating landowners
      const contributions = pool?.nominee_pool_contribution || []
      const claimIds = [
        ...new Set(
          contributions
            .map((c: any) => c.form_i_claim_id ?? c.share_register?.claim_id)
            .filter(Boolean)
        ),
      ] as string[]

      const claimRows = claimIds.length
        ? await db.form_i_claim.findMany({
            where: { id: { in: claimIds } },
            select: { claimant_name: true, present_address: true, permanent_address: true },
          })
        : []

      const primaryClaim: any = claimRows[0] || {}

      // Form VI Data from application JSON or context
      const formVIData = (app?.form_vi_data as Record<string, any>) || context?.form_data || context?.form_vi_data || {}
      const formVData = (app?.form_v_data as Record<string, any>) || {}
      const nomineePanHash = app?.nominee_pan_hash || pool?.nominee_pan_hash || ''

      const citizenAcc = nomineePanHash
        ? await db.account.findFirst({ where: { pan_hash: nomineePanHash } })
        : null

      const landOwnerRec = (pool?.owner_id || app?.nominee_owner_id)
        ? await db.land_owner.findFirst({
            where: {
              OR: [
                { owner_id: pool?.owner_id || app?.nominee_owner_id },
                ...(nomineePanHash ? [{ pan_hash: nomineePanHash }] : []),
              ],
            },
          })
        : (nomineePanHash ? await db.land_owner.findFirst({ where: { pan_hash: nomineePanHash } }) : null)

      // 3. Candidate Profile Details
      const candidateName = (
        formVIData.NomineeName ||
        formVIData.CandidateName ||
        formVData.NomineeName ||
        app?.nominee_name ||
        pool?.nominee_name ||
        citizenAcc?.full_name ||
        landOwnerRec?.full_name ||
        'N/A'
      ).trim()

      const fatherName = (
        formVIData.NomineeFatherName ||
        formVIData.FatherName ||
        formVData.FatherHusbandName ||
        citizenAcc?.father_husband_name ||
        primaryClaim.father_husband_name ||
        'N/A'
      ).trim()

      // 4. Addresses Decomposition
      const rawPermanentAddr = formVIData.PermanentAddress || formVData.PermanentAddress || app?.nominee_address || landOwnerRec?.permanent_address || primaryClaim.permanent_address || ''
      const rawPresentAddr = formVIData.PresentAddress || formVData.PresentAddress || landOwnerRec?.present_address || rawPermanentAddr || ''

      const parsedPerm = parseAddressParts(rawPermanentAddr)
      const parsedPres = parseAddressParts(rawPresentAddr)

      const presentVillage = formVIData.PresentVillage || parsedPres.village || '—'
      const presentPostOffice = formVIData.PresentPostOffice || parsedPres.postOffice || '—'
      const presentPoliceStation = formVIData.PresentPoliceStation || parsedPres.policeStation || '—'
      const presentDistrict = formVIData.PresentDistrict || parsedPres.district || '—'
      const presentState = formVIData.PresentState || parsedPres.state || 'West Bengal'

      const permanentVillage = formVIData.PermanentVillage || parsedPerm.village || presentVillage
      const permanentPostOffice = formVIData.PermanentPostOffice || parsedPerm.postOffice || presentPostOffice
      const permanentPoliceStation = formVIData.PermanentPoliceStation || parsedPerm.policeStation || presentPoliceStation
      const permanentDistrict = formVIData.PermanentDistrict || parsedPerm.district || presentDistrict
      const permanentState = formVIData.PermanentState || parsedPerm.state || presentState

      // 5. Landowner Names & Relationship
      const participatingLandowners = Array.from(
        new Set(
          [
            ...claimRows.map((c) => c.claimant_name),
            pool?.land_owner?.full_name,
          ].filter(Boolean)
        )
      ) as string[]

      const landownerNamesStr = formVIData.LandOwnerName || formVIData.LandownerNames || (participatingLandowners.length > 0 ? participatingLandowners.join(', ') : 'Participating Landowner')

      const relationshipStr = (
        formVIData.Relationship ||
        formVIData.RelationshipDescription ||
        formVIData.relationship_with_landloser ||
        pool?.relationship_with_landloser ||
        'Nominee'
      ).trim()

      const relationshipDescription =
        formVIData.RelationshipDescription ||
        formVIData.relationship_with_landloser ||
        `${relationshipStr} of Sri/Smt ${landownerNamesStr}`

      // 6. Two Permanent ECL Employee Witnesses
      const w1 = formVIData.witness1 || formVIData.Witness1 || formVIData.witness_1 || {}
      const w2 = formVIData.witness2 || formVIData.Witness2 || formVIData.witness_2 || {}

      const witness1Name = (formVIData.Witness1Name || formVIData.WitnessName || w1.name || w1.WitnessName || '').trim() || FALLBACK_BLANK
      const witness1Designation = (formVIData.Witness1Designation || formVIData.WitnessDesignation || w1.designation || w1.WitnessDesignation || '').trim() || FALLBACK_BLANK
      const witness1UmNo = (formVIData.Witness1UmNo || formVIData.Witness1UMNo || formVIData.WitnessUMNo || w1.um_no || w1.WitnessUMNo || '').trim() || FALLBACK_BLANK
      const witness1PlaceOfPosting = (formVIData.Witness1PlaceOfPosting || formVIData.WitnessPlaceOfPosting || w1.place_of_posting || w1.WitnessPlaceOfPosting || '').trim() || FALLBACK_BLANK

      const witness2Name = (formVIData.Witness2Name || w2.name || w2.Witness2Name || '').trim() || FALLBACK_BLANK
      const witness2Designation = (formVIData.Witness2Designation || w2.designation || w2.Witness2Designation || '').trim() || FALLBACK_BLANK
      const witness2UmNo = (formVIData.Witness2UmNo || formVIData.Witness2UMNo || w2.um_no || w2.Witness2UMNo || '').trim() || FALLBACK_BLANK
      const witness2PlaceOfPosting = (formVIData.Witness2PlaceOfPosting || w2.place_of_posting || w2.Witness2PlaceOfPosting || '').trim() || FALLBACK_BLANK

      // 7. Statutory Affirmations
      const neverEmployedDeclaration =
        'I hereby solemnly declare and affirm that I have never been appointed or employed in Coal India Limited (CIL) or any of its subsidiaries under any land loser / R&R employment scheme against land acquisition.'

      const xorMutualExclusivityAcknowledgment =
        'I further declare that no cash compensation or monetary award in lieu of employment has been or will be drawn or claimed against the contributed land plots/shares in accordance with CIL R&R Policy 2012 and statutory mutual exclusivity norms.'

      // Project & Identification
      const projectName = (app?.project as any)?.projNm || (pool?.project as any)?.projNm || pool?.proj_cd || 'ECL Mining Project'
      const areaName = pool?.proj_cd || 'ECL Operating Area'
      const applicationCode = app?.application_code || (pool?.pool_id ? `EMP/POOL/${pool.pool_id.slice(0, 8).toUpperCase()}` : cleanId)
      const dateOfDeclaration = formatDDMMYYYY(new Date())

      return {
        fields: {
          // Candidate Identity
          NomineeName: candidateName,
          CandidateName: candidateName,
          NomineeFatherName: fatherName,
          FatherName: fatherName,
          FatherHusbandName: fatherName,

          // Address Breakdown
          PresentVillage: presentVillage,
          PresentPostOffice: presentPostOffice,
          PresentPoliceStation: presentPoliceStation,
          PresentDistrict: presentDistrict,
          PresentState: presentState,
          PresentAddress: rawPresentAddr || `${presentVillage}, PO: ${presentPostOffice}, PS: ${presentPoliceStation}, Dist: ${presentDistrict}, ${presentState}`,

          PermanentVillage: permanentVillage,
          PermanentPostOffice: permanentPostOffice,
          PermanentPoliceStation: permanentPoliceStation,
          PermanentDistrict: permanentDistrict,
          PermanentState: permanentState,
          PermanentAddress: rawPermanentAddr || `${permanentVillage}, PO: ${permanentPostOffice}, PS: ${permanentPoliceStation}, Dist: ${permanentDistrict}, ${permanentState}`,

          // Landowner & Relationship Declaration
          LandOwnerName: landownerNamesStr,
          LandownerNames: landownerNamesStr,
          Relationship: relationshipStr,
          RelationshipDescription: relationshipDescription,

          // Candidate Signature
          NomineeSignature: candidateName,

          // Permanent ECL Employee Witness 1
          WitnessName: witness1Name,
          Witness1Name: witness1Name,
          WitnessDesignation: witness1Designation,
          Witness1Designation: witness1Designation,
          WitnessUMNo: witness1UmNo,
          Witness1UmNo: witness1UmNo,
          Witness1UMNo: witness1UmNo,
          WitnessPlaceOfPosting: witness1PlaceOfPosting,
          Witness1PlaceOfPosting: witness1PlaceOfPosting,

          // Permanent ECL Employee Witness 2
          Witness2Name: witness2Name,
          Witness2Designation: witness2Designation,
          Witness2UMNo: witness2UmNo,
          Witness2UmNo: witness2UmNo,
          Witness2PlaceOfPosting: witness2PlaceOfPosting,

          // Statutory Affirmations
          NeverEmployedDeclaration: neverEmployedDeclaration,
          XorMutualExclusivityAcknowledgment: xorMutualExclusivityAcknowledgment,

          // Project Context
          ProjectName: projectName,
          AreaName: areaName,
          ApplicationCode: applicationCode,
          DateOfDeclaration: dateOfDeclaration,
          Status: app?.state || pool?.status || 'SUBMITTED',
        },
        tables: {},
      }
    } catch (err: any) {
      console.error('Error resolving FormVIResolver:', err)
      return {
        fields: {
          NomineeName: 'Error Loading',
          CandidateName: 'Error Loading',
          NomineeFatherName: 'N/A',
          LandOwnerName: 'N/A',
          Relationship: 'N/A',
          RelationshipDescription: 'N/A',
          PresentVillage: '—',
          PresentPostOffice: '—',
          PresentPoliceStation: '—',
          PresentDistrict: '—',
          PresentState: 'West Bengal',
          PermanentVillage: '—',
          PermanentPostOffice: '—',
          PermanentPoliceStation: '—',
          PermanentDistrict: '—',
          PermanentState: 'West Bengal',
          WitnessName: FALLBACK_BLANK,
          WitnessDesignation: FALLBACK_BLANK,
          WitnessUMNo: FALLBACK_BLANK,
          WitnessPlaceOfPosting: FALLBACK_BLANK,
          Witness2Name: FALLBACK_BLANK,
          Witness2Designation: FALLBACK_BLANK,
          Witness2UMNo: FALLBACK_BLANK,
          Witness2PlaceOfPosting: FALLBACK_BLANK,
          ProjectName: 'ECL Project',
          AreaName: 'ECL Area',
          ApplicationCode: applicationId,
          DateOfDeclaration: new Date().toLocaleDateString('en-IN'),
          Status: 'ERROR',
        },
        tables: {},
      }
    }
  }
}