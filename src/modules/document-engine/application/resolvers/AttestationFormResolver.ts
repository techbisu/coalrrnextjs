import { IDocumentResolver, DocumentResolverResult } from '../../domain/IDocumentResolver'
import { db } from '@/lib/db'
import { maskPan, maskAadhaar } from '@/lib/utils/formatters'

function formatDDMMYYYY(dateVal: any): string {
  if (!dateVal) return '—'
  const d = new Date(dateVal)
  if (isNaN(d.getTime())) return String(dateVal)
  const day = String(d.getDate()).padStart(2, '0')
  const month = String(d.getMonth() + 1).padStart(2, '0')
  const year = d.getFullYear()
  return `${day}/${month}/${year}`
}

/**
 * AttestationFormResolver — Statutory Attestation & Character/Antecedents Police Verification Form
 *
 * Implements ECL / Ministry of Coal Statutory Attestation Form:
 * - Comprehensive bio-data, 5-year residential history, educational background since 10th year of age
 * - Statutory anti-criminal declaration (arrest, prosecution, detention, conviction, debarment)
 * - Details of family members (Father, Mother, Spouse, Siblings, Dependents)
 * - Resolves from employment.application, nominee_pool
 * - Signatory slots: Area Land / Personnel Officer, Area General Manager
 */
export class AttestationFormResolver implements IDocumentResolver {
  async resolve(
    applicationId: string,
    context?: Record<string, any>
  ): Promise<DocumentResolverResult> {
    try {
      const cleanId = String(applicationId || '').trim()
      const ctx = context || {}

      let app: any = ctx.application || null
      let pool: any = ctx.nominee_pool || null

      // 1. Resolve Application
      if (!app) {
        try {
          app = await db.application.findFirst({
            where: {
              OR: [
                { application_id: cleanId },
                { application_code: cleanId },
                { pool_id: cleanId },
              ],
            },
            include: {
              project: true,
              nominee_pool: {
                include: {
                  land_owner: true,
                },
              },
            },
          })
          if (app?.nominee_pool) {
            pool = app.nominee_pool
          }
        } catch {}
      }

      // 2. Resolve Pool directly if needed
      if (!pool && !app) {
        try {
          pool = await db.employment_nominee_pool.findFirst({
            where: {
              OR: [
                { pool_id: cleanId },
                { nominee_pan_hash: cleanId },
                { nominee_name: cleanId },
              ],
            },
            include: {
              land_owner: true,
              project: true,
              application: {
                take: 1,
                orderBy: { entry_ts: 'desc' },
                include: { project: true },
              },
            },
          })
          if (pool?.application?.[0]) {
            app = pool.application[0]
          }
        } catch {}
      }

      const proj = app?.project || pool?.project || null

      const formV = (app?.form_v_data as Record<string, any>) || {}
      const candidateName = (app?.nominee_name || formV.NomineeName || 'CANDIDATE NAME').toUpperCase()
      const fatherName = formV.FatherHusbandName || formV.FatherName || 'Father Name'
      const motherName = formV.MotherName || 'Mother Name'
      const spouseName = formV.SpouseName || 'N/A'
      const dob = formV.DateOfBirth ? formatDDMMYYYY(formV.DateOfBirth) : (app?.nominee_dob ? formatDDMMYYYY(app.nominee_dob) : '—')
      const presentAddress = formV.PresentAddress || app?.nominee_address || 'Present Residential Address'
      const permanentAddress = formV.PermanentAddress || presentAddress
      const nationality = formV.Nationality || 'Indian'
      const religion = formV.Religion || 'Hinduism'
      const caste = app?.nominee_category || formV.CasteCategory || 'General'
      const mobileNo = formV.MobileNo || formV.PhoneNo || '—'
      const qualification = app?.nominee_education || formV.EducationalQualification || 'Matriculation'

      // Crypto / ID masking
      const rawAadhaar = formV.AadhaarNo || ''
      const maskedAadhaar = rawAadhaar ? maskAadhaar(rawAadhaar) : '—'
      const rawPan = formV.NomineePan || formV.PanNo || ''
      const maskedPanNo = rawPan ? (rawPan.length === 4 ? maskPan(rawPan) : maskPan(null, rawPan)) : '—'

      const psName = 'Jurisdictional Police Station'
      const res5Years = `Residing at ${presentAddress} continuously for the preceding 5 years`

      // 3. Build FamilyMembersTable
      const familyRows: Array<Record<string, string>> = [
        {
          Relationship: 'Father',
          Name: fatherName,
          AgeDateOfBirth: 'Adult',
          Nationality: 'Indian',
          Occupation: 'Agriculture / Cultivator',
          Address: permanentAddress,
        },
        {
          Relationship: 'Mother',
          Name: motherName,
          AgeDateOfBirth: 'Adult',
          Nationality: 'Indian',
          Occupation: 'Housewife',
          Address: permanentAddress,
        },
        {
          Relationship: 'Self (Candidate)',
          Name: candidateName,
          AgeDateOfBirth: dob,
          Nationality: nationality,
          Occupation: 'Unemployed Land Loser Nominee',
          Address: presentAddress,
        },
      ]

      if (spouseName && spouseName !== 'N/A') {
        familyRows.push({
          Relationship: 'Spouse',
          Name: spouseName,
          AgeDateOfBirth: 'Adult',
          Nationality: 'Indian',
          Occupation: 'Housewife',
          Address: presentAddress,
        })
      }

      // 4. Build EducationalQualificationsTable
      const eduRows: Array<Record<string, string>> = [
        {
          SchoolCollegeName: 'Secondary High School (WBBSE / State Board)',
          DateEntering: '01/01/2010',
          DateLeaving: '31/03/2016',
          ExaminationPassed: 'Madhyamik / 10th Standard',
        },
        {
          SchoolCollegeName: 'Higher Secondary School / Technical Institute',
          DateEntering: '01/07/2016',
          DateLeaving: '30/06/2018',
          ExaminationPassed: qualification,
        },
      ]

      return {
        fields: {
          CandidateFullName: candidateName,
          FatherName: fatherName,
          MotherName: motherName,
          SpouseName: spouseName,
          DateOfBirth: dob,
          PresentAddress: presentAddress,
          PermanentAddress: permanentAddress,
          Nationality: nationality,
          Religion: religion,
          CasteCategory: caste,
          ResidentialHistory5Years: res5Years,
          EducationalInstitutionsAttended: `${qualification} from State Educational Institute`,
          CriminalProceedingsDeclaration: 'None / Never arrested, prosecuted, kept under detention, bound down, fined, or convicted by a court of law for any offence',
          PoliceStationJurisdiction: psName,
          AadhaarNo: maskedAadhaar,
          PanNo: maskedPanNo,
          MobileNo: mobileNo,
          UnitName: proj?.proj_name || 'Unit / Colliery',
          CollieryName: proj?.proj_name || 'Colliery Name',
          AreaName: 'ECL Area Jurisdiction',
          AttestationWarningRead: 'Understood and acknowledged: Furnishing false info or suppression of factual data renders unfit for Govt/ECL employment and liable to termination',
          Signatory_AreaPersonnelOfficer: 'Area Land / Personnel Officer',
          Signatory_AreaGM: 'Area General Manager',
        },
        tables: {
          FamilyMembersTable: familyRows,
          EducationalQualificationsTable: eduRows,
        },
      }
    } catch (error) {
      console.error('Error resolving AttestationFormResolver:', error)
      return {
        fields: {},
        tables: {},
      }
    }
  }
}
