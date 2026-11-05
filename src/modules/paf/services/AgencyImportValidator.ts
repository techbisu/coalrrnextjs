/**
 * AgencyImportValidator.ts
 *
 * Statutory validator for bulk agency census surveys.
 * Zero side-effects batch validation.
 *
 * Rules:
 * - Checks in-batch duplicates (duplicate PANs, duplicate PAF IDs, duplicate member PANs).
 * - Checks statutory syntax (16-digit Verhoeff PAF IDs, PAN regex + 4th character 'P', Aadhaar 12-digit).
 * - Checks dependency years: dependency_years >= 3 for all non-landowners (TENANT, AGRICULTURAL_LABOURER/AGRILABOUR, SHARECROPPER, etc.).
 * - Partitions into validRows and quarantinedRows with errorCode and errorMessage.
 */

import {
  PAF_CATEGORIES,
  PAF_DEPENDENCY_REQUIRED_CATEGORIES,
  PAF_MIN_DEPENDENCY_YEARS,
  PAF_MEMBER_RELATIONS,
  PAF_ASSET_CLASSES,
  type PafCategory,
} from '@/core/config/paf.config'
import { PanNumber } from '@/domain/value-objects/PanNumber'
import { PafCodeSchema } from '@/shared/schemas/paf-code.schema'
import type {
  AgencyCensusFamilyInput,
  AgencyCensusMemberInput,
  AgencyCensusAssetInput,
} from '@/core/jobs/handlers/importAgencyCensus.job'

export interface QuarantinedImportRow {
  rowNumber: number
  rawRow: AgencyCensusFamilyInput
  errorCode: string
  errorMessage: string
  panHash?: string | null
  panLast4?: string | null
}

export interface ValidImportRow {
  rowNumber: number
  row: AgencyCensusFamilyInput
  panHash: string
  panLast4: string
}

export interface BatchValidationResult {
  validRows: ValidImportRow[]
  quarantinedRows: QuarantinedImportRow[]
}

const NON_LANDOWNER_ALIASES = new Set<string>([
  'TENANT',
  'AGRICULTURAL_LABOURER',
  'AGRILABOUR',
  'SHARECROPPER',
  'ARTISAN',
  'TRADER',
  'LANDLESS_TRIBAL',
  'OTHER',
])

function isNonLandowner(category: string): boolean {
  const norm = category.toUpperCase().trim()
  return (
    NON_LANDOWNER_ALIASES.has(norm) ||
    PAF_DEPENDENCY_REQUIRED_CATEGORIES.has(norm as PafCategory)
  )
}

function isValidAadhaar(raw?: string | null): boolean {
  if (!raw) return true
  const cleaned = raw.trim().replace(/[\s-]/g, '')
  return /^\d{12}$/.test(cleaned)
}

export class AgencyImportValidator {
  /**
   * Validates a batch of agency census rows without any side-effects.
   * Returns partitioned validRows and quarantinedRows.
   */
  static validateAgencyImportBatch(rows: AgencyCensusFamilyInput[]): BatchValidationResult {
    const validRows: ValidImportRow[] = []
    const quarantinedRows: QuarantinedImportRow[] = []

    const seenHeadPanHashes = new Set<string>()
    const seenMemberPanHashes = new Set<string>()
    const seenPafIds = new Set<string>()

    const validCategories = new Set<string>(PAF_CATEGORIES)
    const validRelations = new Set<string>(PAF_MEMBER_RELATIONS)
    const validAssetClasses = new Set<string>(PAF_ASSET_CLASSES)

    for (let idx = 0; idx < rows.length; idx++) {
      const row = rows[idx]
      const rowNumber = idx + 1

      // 1. Family Head Name
      const headName = (row.family_head_name ?? (row as any).familyHeadName ?? '').trim()
      if (!headName || headName.length < 2) {
        quarantinedRows.push({
          rowNumber,
          rawRow: row,
          errorCode: 'INVALID_HEAD_NAME',
          errorMessage: 'validation.head_name_required',
          panHash: null,
          panLast4: null,
        })
        continue
      }

      // 2. Family Head PAN
      const rawPan = (row.pan ?? (row as any).pan_no ?? '').trim()
      if (!rawPan) {
        quarantinedRows.push({
          rowNumber,
          rawRow: row,
          errorCode: 'MISSING_PAN',
          errorMessage: 'validation.pan_required',
          panHash: null,
          panLast4: null,
        })
        continue
      }

      const panRes = PanNumber.create(rawPan)
      if (panRes.isFailure) {
        quarantinedRows.push({
          rowNumber,
          rawRow: row,
          errorCode: 'INVALID_PAN_SYNTAX',
          errorMessage: panRes.error,
          panHash: null,
          panLast4: null,
        })
        continue
      }

      const { pan_hash: headPanHash, pan_last4: headPanLast4 } = panRes.value.toStorable()

      // 3. In-batch Head PAN Duplication
      if (seenHeadPanHashes.has(headPanHash)) {
        quarantinedRows.push({
          rowNumber,
          rawRow: row,
          errorCode: 'DUPLICATE_PAN_IN_BATCH',
          errorMessage: 'duplicate_in_batch',
          panHash: headPanHash,
          panLast4: headPanLast4,
        })
        continue
      }

      if (seenMemberPanHashes.has(headPanHash)) {
        quarantinedRows.push({
          rowNumber,
          rawRow: row,
          errorCode: 'PAN_COLLISION_WITH_MEMBER',
          errorMessage: 'validation.pan_already_registered_as_member',
          panHash: headPanHash,
          panLast4: headPanLast4,
        })
        continue
      }

      // 4. Family Head Aadhaar (if provided)
      const rawHeadAadhaar = row.aadhaar ?? (row as any).aadhaar_no
      if (rawHeadAadhaar && !isValidAadhaar(rawHeadAadhaar)) {
        quarantinedRows.push({
          rowNumber,
          rawRow: row,
          errorCode: 'INVALID_AADHAAR_SYNTAX',
          errorMessage: 'validation.invalid_aadhaar',
          panHash: headPanHash,
          panLast4: headPanLast4,
        })
        continue
      }

      // 5. PAF ID (if provided) - format, Verhoeff checksum, in-batch uniqueness
      const rawRowPafId = String((row as any).paf_id ?? (row as any).pafId ?? '').trim()
      let canonicalPafId: string | null = null
      if (rawRowPafId) {
        const pafIdParse = PafCodeSchema.safeParse(rawRowPafId)
        if (!pafIdParse.success) {
          quarantinedRows.push({
            rowNumber,
            rawRow: row,
            errorCode: 'INVALID_PAF_ID',
            errorMessage: pafIdParse.error.issues[0]?.message || 'validation.paf_code_checksum',
            panHash: headPanHash,
            panLast4: headPanLast4,
          })
          continue
        }
        canonicalPafId = pafIdParse.data
        if (seenPafIds.has(canonicalPafId)) {
          quarantinedRows.push({
            rowNumber,
            rawRow: row,
            errorCode: 'DUPLICATE_PAF_ID_IN_BATCH',
            errorMessage: 'validation.duplicate_paf_id_in_batch',
            panHash: headPanHash,
            panLast4: headPanLast4,
          })
          continue
        }
      }

      // 6. Category & Dependency Years
      let rawCat = (row.category ?? '').trim().toUpperCase()
      if (rawCat === 'AGRICULTURAL_LABOURER') rawCat = 'AGRILABOUR'

      if (!validCategories.has(rawCat)) {
        quarantinedRows.push({
          rowNumber,
          rawRow: row,
          errorCode: 'INVALID_CATEGORY',
          errorMessage: 'validation.invalid_category',
          panHash: headPanHash,
          panLast4: headPanLast4,
        })
        continue
      }

      const catDesc = (row.category_description ?? (row as any).categoryDescription ?? '').trim()
      if (rawCat === 'OTHER' && !catDesc) {
        quarantinedRows.push({
          rowNumber,
          rawRow: row,
          errorCode: 'CATEGORY_DESCRIPTION_REQUIRED',
          errorMessage: 'validation.category_description_required',
          panHash: headPanHash,
          panLast4: headPanLast4,
        })
        continue
      }

      const dependencyYears =
        row.dependency_years !== undefined && row.dependency_years !== null
          ? Number(row.dependency_years)
          : (row as any).dependencyYears !== undefined && (row as any).dependencyYears !== null
            ? Number((row as any).dependencyYears)
            : null

      if (isNonLandowner(rawCat)) {
        if (dependencyYears == null || isNaN(dependencyYears) || dependencyYears < PAF_MIN_DEPENDENCY_YEARS) {
          quarantinedRows.push({
            rowNumber,
            rawRow: row,
            errorCode: 'DEPENDENCY_YEARS_DEFICIENT',
            errorMessage: 'validation.dependency_years_required',
            panHash: headPanHash,
            panLast4: headPanLast4,
          })
          continue
        }
      }

      // 7. Member Validation
      const rawMembers = row.members ?? []
      let memberFailed = false

      // Collect member PANs in this row to verify internal row uniqueness first
      const rowMemberPanHashes: string[] = []

      for (const m of rawMembers) {
        const mName = (m.member_name ?? '').trim()
        if (!mName || mName.length < 2) {
          quarantinedRows.push({
            rowNumber,
            rawRow: row,
            errorCode: 'INVALID_MEMBER_NAME',
            errorMessage: 'validation.member_name_required',
            panHash: headPanHash,
            panLast4: headPanLast4,
          })
          memberFailed = true
          break
        }

        const rel = (m.relation ?? '').trim().toUpperCase()
        if (!validRelations.has(rel)) {
          quarantinedRows.push({
            rowNumber,
            rawRow: row,
            errorCode: 'INVALID_MEMBER_RELATION',
            errorMessage: 'validation.invalid_member_relation',
            panHash: headPanHash,
            panLast4: headPanLast4,
          })
          memberFailed = true
          break
        }

        if (m.aadhaar && !isValidAadhaar(m.aadhaar)) {
          quarantinedRows.push({
            rowNumber,
            rawRow: row,
            errorCode: 'INVALID_MEMBER_AADHAAR',
            errorMessage: 'validation.invalid_aadhaar',
            panHash: headPanHash,
            panLast4: headPanLast4,
          })
          memberFailed = true
          break
        }

        if (m.pan && m.pan.trim()) {
          const mPanRes = PanNumber.create(m.pan.trim())
          if (mPanRes.isFailure) {
            quarantinedRows.push({
              rowNumber,
              rawRow: row,
              errorCode: 'INVALID_MEMBER_PAN',
              errorMessage: mPanRes.error,
              panHash: headPanHash,
              panLast4: headPanLast4,
            })
            memberFailed = true
            break
          }
          const { pan_hash: mPanHash } = mPanRes.value.toStorable()

          if (mPanHash === headPanHash) {
            quarantinedRows.push({
              rowNumber,
              rawRow: row,
              errorCode: 'DUPLICATE_MEMBER_PAN_WITH_HEAD',
              errorMessage: 'validation.member_pan_cannot_match_head',
              panHash: headPanHash,
              panLast4: headPanLast4,
            })
            memberFailed = true
            break
          }

          if (seenMemberPanHashes.has(mPanHash) || seenHeadPanHashes.has(mPanHash) || rowMemberPanHashes.includes(mPanHash)) {
            quarantinedRows.push({
              rowNumber,
              rawRow: row,
              errorCode: 'DUPLICATE_MEMBER_PAN_IN_BATCH',
              errorMessage: 'validation.duplicate_member_pan_in_batch',
              panHash: headPanHash,
              panLast4: headPanLast4,
            })
            memberFailed = true
            break
          }

          rowMemberPanHashes.push(mPanHash)
        }
      }

      if (memberFailed) {
        continue
      }

      // 8. Asset Validation
      const rawAssets = row.assets ?? []
      let assetFailed = false

      for (const a of rawAssets) {
        const aClass = (a.asset_class ?? '').trim().toUpperCase()
        if (!validAssetClasses.has(aClass)) {
          quarantinedRows.push({
            rowNumber,
            rawRow: row,
            errorCode: 'INVALID_ASSET_CLASS',
            errorMessage: 'validation.invalid_asset_class',
            panHash: headPanHash,
            panLast4: headPanLast4,
          })
          assetFailed = true
          break
        }

        const aType = (a.asset_type ?? '').trim()
        if (!aType) {
          quarantinedRows.push({
            rowNumber,
            rawRow: row,
            errorCode: 'ASSET_TYPE_REQUIRED',
            errorMessage: 'validation.asset_type_required',
            panHash: headPanHash,
            panLast4: headPanLast4,
          })
          assetFailed = true
          break
        }

        const qty = Number(a.quantity)
        if (isNaN(qty) || qty <= 0) {
          quarantinedRows.push({
            rowNumber,
            rawRow: row,
            errorCode: 'INVALID_ASSET_QUANTITY',
            errorMessage: 'validation.positive_quantity_required',
            panHash: headPanHash,
            panLast4: headPanLast4,
          })
          assetFailed = true
          break
        }

        const unit = (a.unit ?? '').trim()
        if (!unit) {
          quarantinedRows.push({
            rowNumber,
            rawRow: row,
            errorCode: 'ASSET_UNIT_REQUIRED',
            errorMessage: 'validation.unit_required',
            panHash: headPanHash,
            panLast4: headPanLast4,
          })
          assetFailed = true
          break
        }
      }

      if (assetFailed) {
        continue
      }

      // Row is completely valid!
      seenHeadPanHashes.add(headPanHash)
      for (const mph of rowMemberPanHashes) {
        seenMemberPanHashes.add(mph)
      }
      if (canonicalPafId) {
        seenPafIds.add(canonicalPafId)
      }

      validRows.push({
        rowNumber,
        row,
        panHash: headPanHash,
        panLast4: headPanLast4,
      })
    }

    return {
      validRows,
      quarantinedRows,
    }
  }
}
