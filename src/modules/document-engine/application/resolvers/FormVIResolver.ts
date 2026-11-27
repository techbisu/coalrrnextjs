import { IDocumentResolver, DocumentResolverResult } from '../../domain/IDocumentResolver'
import { db } from '@/lib/db'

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

function asRecord(val: unknown): Record<string, unknown> {
  return val && typeof val === 'object' && !Array.isArray(val)
    ? (val as Record<string, unknown>)
    : {}
}

interface ParsedAddressParts {
  village?: string
  postOffice?: string
  policeStation?: string
  district?: string
  state?: string
}

/**
 * Extracts structured address components (Village, P.O., P.S., District, State)
 * from a free-text or comma-delimited address string when explicit fields are absent.
 */
function parseAddressString(rawAddress: string): ParsedAddressParts {
  const addr = rawAddress.trim()
  if (!addr || addr === 'N/A') return {}

  const extract = (pattern: RegExp): string | undefined => {
    const m = addr.match(pattern)
    const captured = m?.[1]?.trim()
    return captured && captured.length > 0 ? captured : undefined
  }

  return {
    village: extract(/(?:Vill(?:age)?|Mouza)\s*[:.\-]?\s*([^,|;]+)/i),
    postOffice: extract(/(?:P\.?\s*O\.?|Post\s*Office)\s*[:.\-]?\s*([^,|;]+)/i),
    policeStation: extract(/(?:P\.?\s*S\.?|Police\s*Station)\s*[:.\-]?\s*([^,|;]+)/i),
    district: extract(/(?:Dist(?:rict)?)\s*[:.\-]?\s*([^,|;]+)/i),
    state: extract(/(?:State)\s*[:.\-]?\s*([^,|;]+)/i),
  }
}

/**
 * FormVIResolver — Statutory Form-VI (Self Declaration of Relationship Certificate with Land Owners)
 *
 * Resolves nominee demographics, permanent & present address components, landowner name,
 * relationship with landowner, nominee signature, and ECL employee witness details
 * for `src/lib/engines/docx/templates/Form-VI-Template.docx`.
 *
 * Template Codes: FORM_VI, EMP_FORM_VI
 */
export class FormVIResolver implements IDocumentResolver {
  async resolve(
    applicationId: string,
    context?: Record<string, unknown>
  ): Promise<DocumentResolverResult> {
    try {
      const cleanId = String(applicationId || '').trim()
      const isUuid = UUID_REGEX.test(cleanId)

      const poolInclude = {
        land_owner: true,
        project: true,
        nominee_pool_contribution: {
          include: {
            share_register: true,
          },
        },
      } as const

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
              nominee_pool: { include: poolInclude },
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
          include: poolInclude,
        })
      }

      if (!app && pool?.pool_id) {
        app = await db.application.findFirst({
          where: { nominee_pool_id: pool.pool_id },
          include: {
            project: true,
            nominee_pool: { include: poolInclude },
          },
        })
      }

      type ClaimRec = NonNullable<Awaited<ReturnType<typeof db.form_i_claim.findFirst>>>
      let directClaim: ClaimRec | null = null

      if (!pool && !app && cleanId) {
        directClaim = await db.form_i_claim.findFirst({
          where: {
            OR: [{ id: cleanId }, { claim_code: cleanId }],
          },
        })

        if (directClaim) {
          const linkedContrib = await db.employment_nominee_pool_contribution.findFirst({
            where: { form_i_claim_id: directClaim.id },
          })
          if (linkedContrib?.pool_id) {
            pool = await db.employment_nominee_pool.findUnique({
              where: { pool_id: linkedContrib.pool_id },
              include: poolInclude,
            })
            if (pool?.pool_id) {
              app = await db.application.findFirst({
                where: { nominee_pool_id: pool.pool_id },
                include: {
                  project: true,
                  nominee_pool: { include: poolInclude },
                },
              })
            }
          }
        }
      }

      if (!app && !pool && !directClaim) {
        return this.emptyResult()
      }

      // Merge saved form_v_data + form_vi_data with runtime context
      const formData: Record<string, unknown> = {
        ...asRecord(app?.form_v_data),
        ...asRecord(app?.form_vi_data),
        ...(context || {}),
        ...asRecord(context?.form_data),
      }

      // 2. Resolve linked claims for contributions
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

      const claimRows: ClaimRec[] =
        claimIds.length > 0
          ? await db.form_i_claim.findMany({
              where: { id: { in: claimIds } },
            })
          : directClaim
            ? [directClaim]
            : []

      const primaryClaim: ClaimRec | null = claimRows[0] ?? directClaim ?? null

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

      // 4. Resolve Contributing Land Owner(s)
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
          ? await db.land_owner
              .findMany({ where: { owner_id: { in: contributorOwnerIds } } })
              .catch(() => [])
          : []
      const contributorNames = Array.from(
        new Set(contributorOwners.map((o) => o.full_name?.trim()).filter((n): n is string => Boolean(n)))
      )

      // 5. Resolve Nominee Identity Fields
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

      // 6. Resolve Permanent & Present Address Components
      const presentAddressRaw = pickStr(
        '',
        formData.PresentAddress,
        formData.present_address,
        app?.nominee_address,
        nomineeLandOwner?.present_address,
        primaryClaim?.present_address
      )
      const permanentAddressRaw = pickStr(
        presentAddressRaw,
        formData.PermanentAddress,
        formData.permanent_address,
        nomineeLandOwner?.permanent_address,
        primaryClaim?.permanent_address,
        app?.nominee_address
      )

      const parsedPresent = parseAddressString(presentAddressRaw)
      const parsedPermanent = parseAddressString(permanentAddressRaw)

      // Optional LGD master lookups when structured/parsed components are absent
      let lgdVillage = ''
      let lgdDistrict = ''
      let lgdState = ''
      if (primaryClaim?.village_lgd || primaryClaim?.district_lgd || primaryClaim?.state_lgd) {
        const toBigInt = (val: string | null | undefined): bigint | null => {
          if (!val || !/^\d+$/.test(val.trim())) return null
          return BigInt(val.trim())
        }
        const vLgd = toBigInt(primaryClaim.village_lgd)
        const dLgd = toBigInt(primaryClaim.district_lgd)
        const sLgd = toBigInt(primaryClaim.state_lgd)

        const [vRec, dRec, sRec] = await Promise.all([
          vLgd !== null
            ? db.village.findFirst({ where: { village_lgd: vLgd } }).catch(() => null)
            : null,
          dLgd !== null
            ? db.district.findFirst({ where: { district_lgd: dLgd } }).catch(() => null)
            : null,
          sLgd !== null
            ? db.state.findFirst({ where: { state_lgd: sLgd } }).catch(() => null)
            : null,
        ])
        lgdVillage = vRec?.village_name ?? ''
        lgdDistrict = dRec?.district_en ?? ''
        lgdState = sRec?.state_en ?? ''
      }

      const presentVillage = pickStr(
        'N/A',
        formData.PresentVillage,
        formData.present_village,
        parsedPresent.village,
        lgdVillage
      )
      const presentPostOffice = pickStr(
        'N/A',
        formData.PresentPostOffice,
        formData.present_post_office,
        formData.PresentPO,
        formData.present_po,
        parsedPresent.postOffice
      )
      const presentPoliceStation = pickStr(
        'N/A',
        formData.PresentPoliceStation,
        formData.present_police_station,
        formData.PresentPS,
        formData.present_ps,
        parsedPresent.policeStation
      )
      const presentDistrict = pickStr(
        'N/A',
        formData.PresentDistrict,
        formData.present_district,
        parsedPresent.district,
        lgdDistrict
      )
      const presentState = pickStr(
        'N/A',
        formData.PresentState,
        formData.present_state,
        parsedPresent.state,
        lgdState
      )

      const permanentVillage = pickStr(
        presentVillage,
        formData.PermanentVillage,
        formData.permanent_village,
        parsedPermanent.village,
        lgdVillage
      )
      const permanentPostOffice = pickStr(
        presentPostOffice,
        formData.PermanentPostOffice,
        formData.permanent_post_office,
        formData.PermanentPO,
        formData.permanent_po,
        parsedPermanent.postOffice
      )
      const permanentPoliceStation = pickStr(
        presentPoliceStation,
        formData.PermanentPoliceStation,
        formData.permanent_police_station,
        formData.PermanentPS,
        formData.permanent_ps,
        parsedPermanent.policeStation
      )
      const permanentDistrict = pickStr(
        presentDistrict,
        formData.PermanentDistrict,
        formData.permanent_district,
        parsedPermanent.district,
        lgdDistrict
      )
      const permanentState = pickStr(
        presentState,
        formData.PermanentState,
        formData.permanent_state,
        parsedPermanent.state,
        lgdState
      )

      // 7. Landowner, Relationship, Signature & Witness Details
      const landOwnerName = pickStr(
        'N/A',
        formData.LandOwnerName,
        formData.land_owner_name,
        formData.landloser_name,
        contributorNames.join(', '),
        primaryClaim?.claimant_name,
        pool?.land_owner?.full_name,
        nomineeName
      )

      const relationship = pickStr(
        'Self',
        formData.Relationship,
        formData.relationship,
        formData.RelationWithNominee,
        formData.relationship_with_landloser,
        pool?.relationship_with_landloser
      )

      const nomineeSignature = pickStr(
        nomineeName,
        formData.NomineeSignature,
        formData.nominee_signature,
        nomineeName
      )

      const witnessName = pickStr(
        'N/A',
        formData.WitnessName,
        formData.witness_name,
        formData.Witness1Name,
        formData.witness_1_name,
        formData.ECLEmployeeName,
        formData.ecl_employee_name
      )

      const witnessDesignation = pickStr(
        'N/A',
        formData.WitnessDesignation,
        formData.witness_designation,
        formData.Witness1Designation,
        formData.witness_1_designation,
        formData.EmployeeDesignation,
        formData.employee_designation
      )

      const witnessUMNo = pickStr(
        'N/A',
        formData.WitnessUMNo,
        formData.witness_um_no,
        formData.Witness1UMNo,
        formData.witness_1_um_no,
        formData.EmployeeUMNo,
        formData.employee_um_no
      )

      const witnessPlaceOfPosting = pickStr(
        'N/A',
        formData.WitnessPlaceOfPosting,
        formData.witness_place_of_posting,
        formData.Witness1PlaceOfPosting,
        formData.witness_1_place_of_posting,
        formData.PostingPlace,
        formData.posting_place
      )

      return {
        fields: {
          NomineeName: nomineeName,
          NomineeFatherName: nomineeFatherName,
          PermanentVillage: permanentVillage,
          PermanentPostOffice: permanentPostOffice,
          PermanentPoliceStation: permanentPoliceStation,
          PermanentDistrict: permanentDistrict,
          PermanentState: permanentState,
          PresentVillage: presentVillage,
          PresentPostOffice: presentPostOffice,
          PresentPoliceStation: presentPoliceStation,
          PresentDistrict: presentDistrict,
          PresentState: presentState,
          LandOwnerName: landOwnerName,
          Relationship: relationship,
          NomineeSignature: nomineeSignature,
          WitnessName: witnessName,
          WitnessDesignation: witnessDesignation,
          WitnessUMNo: witnessUMNo,
          WitnessPlaceOfPosting: witnessPlaceOfPosting,
        },
        tables: {},
      }
    } catch (err) {
      console.error('Error resolving FormVIResolver:', err)
      return this.emptyResult()
    }
  }

  private emptyResult(): DocumentResolverResult {
    return {
      fields: {
        NomineeName: 'N/A',
        NomineeFatherName: 'N/A',
        PermanentVillage: 'N/A',
        PermanentPostOffice: 'N/A',
        PermanentPoliceStation: 'N/A',
        PermanentDistrict: 'N/A',
        PermanentState: 'N/A',
        PresentVillage: 'N/A',
        PresentPostOffice: 'N/A',
        PresentPoliceStation: 'N/A',
        PresentDistrict: 'N/A',
        PresentState: 'N/A',
        LandOwnerName: 'N/A',
        Relationship: 'N/A',
        NomineeSignature: 'N/A',
        WitnessName: 'N/A',
        WitnessDesignation: 'N/A',
        WitnessUMNo: 'N/A',
        WitnessPlaceOfPosting: 'N/A',
      },
      tables: {},
    }
  }
}
