/**
 * importAgencyCensus.job.ts
 *
 * Background job handler for ingesting bulk agency census survey data
 * for EDX exchange 'AGENCY_CENSUS'.
 *
 * Requirements:
 * - Follows background-jobs.md: typed payload, returns Result<T, E>.
 * - Validates each family row (mandatory PAN for head, members, assets, bank details).
 * - Deduplication:
 *     - Duplicate within batch: skipped.
 *     - If PAN exists in proposal with source === 'FORM_I_VERIFIED': merges census details.
 *     - If PAN exists with source === 'FIELD_APP' or 'AGENCY_IMPORT': updates draft details (or skips if locked).
 * - Creates new records with source = 'AGENCY_IMPORT', census_state = 'FIELDSURVEY'.
 * - Generates 'IDENTITY' PAF Card for newly created families.
 * - Updates / records EDX exchange 'AGENCY_CENSUS'.
 */
import { nowEpoch } from '@/shared/utils/epoch'
import Papa from 'papaparse'
import { Ok, Fail, type Result } from '@/core/result/Result'
import type { IPafFamilyRepository, CreateMemberDto, CreateAssetDto } from '@/modules/paf/interfaces/IPafFamilyRepository'
import type { PafFamilyProps } from '@/domain/entities/paf/PafFamily'
import type { PafCategory } from '@/core/config/paf.config'
import {
  PAF_CATEGORIES,
  PAF_DEPENDENCY_REQUIRED_CATEGORIES,
  PAF_MIN_DEPENDENCY_YEARS,
  PAF_MEMBER_RELATIONS,
  PAF_ASSET_CLASSES,
  PAF_EXEMPT_ASSET_CLASSES,
} from '@/core/config/paf.config'
import { PanNumber, hashAadhaar } from '@/domain/value-objects/PanNumber'
import { AssetId } from '@/domain/value-objects/PafId'
import { PafCodeSchema } from '@/shared/schemas/paf-code.schema'
import { MergeCensusIntoPafUseCase } from '@/application/use-cases/paf/MergeCensusIntoPafUseCase'
import { GeneratePafCardUseCase } from '@/application/use-cases/paf/GeneratePafCardUseCase'
import { AgencyImportValidator } from '@/modules/paf/services/AgencyImportValidator'
import { randomUUID } from 'crypto'
import { ITransactionManager } from '@/core/database/ITransactionManager'

export interface AgencyCensusMemberInput {
  member_id?: string
  member_name: string
  relation: string
  age?: number | null
  gender?: string | null
  pan?: string | null
  aadhaar?: string | null
  is_dependent?: boolean
}

export interface AgencyCensusAssetInput {
  asset_id?: string
  asset_class: string
  asset_type: string
  description?: string | null
  schedule_id?: number | null
  mouza_lgd?: number | null
  plot_no?: string | null
  quantity: number
  unit: string
  dimensions?: any
  geometry?: any
  freeze_status?: string
  justification?: string | null
}

export interface AgencyCensusFamilyInput {
  paf_id?: string | null
  family_head_name: string
  pan: string
  aadhaar?: string | null
  gender?: 'M' | 'F' | 'O' | null
  category: string
  category_description?: string | null
  sc_st_obc?: string | null
  is_bpl?: boolean
  is_female_headed?: boolean
  has_disabled_member?: boolean
  income_source?: string | null
  occupation?: string | null
  dependency_years?: number | null
  land_elsewhere?: boolean
  monthly_income_band?: string | null
  house_type?: string | null
  bank_name?: string | null
  account_number?: string | null
  ifsc_code?: string | null
  branch_name?: string | null
  account_type?: 'SAVINGS' | 'CURRENT' | null
  verification_file_id?: string | null
  members?: AgencyCensusMemberInput[]
  assets?: AgencyCensusAssetInput[]
  socioeconomic?: Record<string, unknown>
}

export interface ImportAgencyCensusJobPayload {
  proposalId: string
  projCd: string
  uploadedBy: string
  fileId?: string
  rawData?: string
  rows?: AgencyCensusFamilyInput[]
}

export interface ImportAgencyCensusRowError {
  row: number
  error: string
  headPan?: string
}

export interface ImportAgencyCensusJobResult {
  totalRows: number
  createdCount: number
  mergedCount: number
  updatedCount: number
  skippedCount: number
  errorCount: number
  errors: ImportAgencyCensusRowError[]
  pafIds: string[]
}

export interface ImportAgencyCensusDeps {
  pafRepo?: IPafFamilyRepository
  mergeCensusUseCase?: MergeCensusIntoPafUseCase
  generatePafCardUseCase?: GeneratePafCardUseCase
  downloadFileUseCase?: { execute: (req: { fileId: string; userId?: string }) => Promise<Result<any>> }
  pafWorkflowService?: { initPafWorkflow: (pafId: string, actorUserId: string) => Promise<any> }
  db?: any
  transactionManager?: ITransactionManager
}

/**
 * Parses raw census string (JSON or CSV) into typed rows.
 */
export function parseRawCensusData(rawData: string): AgencyCensusFamilyInput[] {
  const trimmed = rawData.trim()
  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    const json = JSON.parse(trimmed)
    if (Array.isArray(json)) return json
    if (json && Array.isArray(json.families)) return json.families
    if (json && Array.isArray(json.rows)) return json.rows
    if (json && Array.isArray(json.data)) return json.data
    return [json]
  }

  const parsed = Papa.parse<Record<string, any>>(trimmed, {
    header: true,
    skipEmptyLines: true,
  })

  return parsed.data.map((row) => {
    let members: any[] = []
    if (row.members) {
      try {
        members = typeof row.members === 'string' ? JSON.parse(row.members) : row.members
      } catch {
        members = []
      }
    }
    let assets: any[] = []
    if (row.assets) {
      try {
        assets = typeof row.assets === 'string' ? JSON.parse(row.assets) : row.assets
      } catch {
        assets = []
      }
    }
    let socioeconomic: Record<string, any> = {}
    if (row.socioeconomic) {
      try {
        socioeconomic = typeof row.socioeconomic === 'string' ? JSON.parse(row.socioeconomic) : row.socioeconomic
      } catch {
        socioeconomic = {}
      }
    }

    return {
      family_head_name: row.family_head_name || row.head_name || row.name,
      pan: row.pan || row.pan_no || row.head_pan,
      aadhaar: row.aadhaar || row.aadhaar_no,
      gender: row.gender,
      category: row.category,
      category_description: row.category_description,
      sc_st_obc: row.sc_st_obc,
      is_bpl: row.is_bpl === true || row.is_bpl === 'true' || row.is_bpl === '1',
      is_female_headed: row.is_female_headed === true || row.is_female_headed === 'true' || row.is_female_headed === '1',
      has_disabled_member: row.has_disabled_member === true || row.has_disabled_member === 'true' || row.has_disabled_member === '1',
      income_source: row.income_source,
      occupation: row.occupation,
      dependency_years: row.dependency_years !== undefined && row.dependency_years !== '' ? Number(row.dependency_years) : undefined,
      land_elsewhere: row.land_elsewhere === true || row.land_elsewhere === 'true',
      monthly_income_band: row.monthly_income_band,
      house_type: row.house_type,
      bank_name: row.bank_name,
      account_number: row.account_number,
      ifsc_code: row.ifsc_code,
      branch_name: row.branch_name,
      account_type: row.account_type,
      verification_file_id: row.verification_file_id,
      members,
      assets,
      socioeconomic,
    }
  })
}

/**
 * importAgencyCensusJob
 *
 * The background job handler. Returns Result<ImportAgencyCensusJobResult>.
 */
export async function importAgencyCensusJob(
  payload: ImportAgencyCensusJobPayload,
  deps?: ImportAgencyCensusDeps
): Promise<Result<ImportAgencyCensusJobResult>> {
  let { proposalId, projCd, uploadedBy } = payload
  if (!proposalId) return Fail('validation.proposal_id_required')
  if (!uploadedBy) return Fail('validation.uploaded_by_required')

  // Resolve dependencies
  let repo = deps?.pafRepo
  let mergeUseCase = deps?.mergeCensusUseCase
  let cardUseCase = deps?.generatePafCardUseCase
  let wfService = deps?.pafWorkflowService
  let fileUseCase = deps?.downloadFileUseCase
  let dbClient = deps?.db
  let txManager = deps?.transactionManager

  if (!repo) {
    const { pafRepository } = await import('@/infrastructure/di/modules/paf.di')
    repo = pafRepository
  }

  if (!projCd || projCd === 'ECL') {
    if (typeof repo.findProjectCodeByProposalId === 'function') {
      const resolved = await repo.findProjectCodeByProposalId(proposalId)
      if (resolved) projCd = resolved
    }
  }
  if (!projCd || projCd === 'ECL') {
    projCd = '204999M9990001'
  }
  if (!mergeUseCase) {
    const { mergeCensusIntoPafUseCase } = await import('@/infrastructure/di/modules/paf.di')
    mergeUseCase = mergeCensusIntoPafUseCase
  }
  if (!cardUseCase) {
    const { generatePafCardUseCase } = await import('@/infrastructure/di/modules/paf.di')
    cardUseCase = generatePafCardUseCase
  }
  if (!wfService) {
    const { pafWorkflowService } = await import('@/modules/paf/services/PafWorkflowService')
    wfService = pafWorkflowService
  }
  if (!fileUseCase && payload.fileId) {
    const { downloadFileUseCase } = await import('@/infrastructure/di/modules/file.di')
    fileUseCase = downloadFileUseCase
  }
  if (!dbClient) {
    const { db } = await import('@/lib/db')
    dbClient = db
  }
  if (!txManager) {
    const { transactionManager } = await import('@/infrastructure/di/modules/transaction.di')
    txManager = transactionManager
  }

  // 1. Resolve raw rows
  let rows: AgencyCensusFamilyInput[] = []
  if (payload.rows && Array.isArray(payload.rows) && payload.rows.length > 0) {
    rows = payload.rows
  } else if (payload.rawData) {
    try {
      rows = parseRawCensusData(payload.rawData)
    } catch (err: any) {
      return Fail(`Failed to parse raw census data: ${err.message}`)
    }
  } else if (payload.fileId && fileUseCase) {
    const downloadRes = await fileUseCase.execute({ fileId: payload.fileId, userId: uploadedBy })
    if (downloadRes.isFailure) {
      return Fail(`Failed to download census file ${payload.fileId}: ${downloadRes.error}`)
    }
    try {
      const text = downloadRes.value.buffer.toString('utf-8')
      rows = parseRawCensusData(text)
    } catch (err: any) {
      return Fail(`Failed to parse downloaded census file: ${err.message}`)
    }
  } else {
    return Fail('Missing census data: fileId, rawData, or rows must be provided')
  }

  if (rows.length === 0) {
    return Ok({
      totalRows: 0,
      createdCount: 0,
      mergedCount: 0,
      updatedCount: 0,
      skippedCount: 0,
      errorCount: 0,
      errors: [],
      pafIds: [],
    })
  }

  const { validRows, quarantinedRows } = AgencyImportValidator.validateAgencyImportBatch(rows)

  let createdCount = 0
  let mergedCount = 0
  let updatedCount = 0
  let skippedCount = 0
  const errors: ImportAgencyCensusRowError[] = []
  const pafIds: string[] = []

  // Record quarantined rows
  if (quarantinedRows.length > 0) {
    for (const q of quarantinedRows) {
      if (q.errorMessage === 'duplicate_in_batch') {
        skippedCount++
      }
      errors.push({
        row: q.rowNumber,
        error: q.errorMessage,
        headPan: q.panLast4 ?? undefined,
      })
    }

    if (dbClient?.import_quarantine?.createMany) {
      try {
        await dbClient.import_quarantine.createMany({
          data: quarantinedRows.map((q) => ({
            batch_id: payload.fileId ?? `AGENCY_CENSUS:${proposalId}`,
            proposal_id: proposalId,
            row_number: q.rowNumber,
            raw_payload: q.rawRow as any,
            error_code: q.errorCode,
            error_message: q.errorMessage,
            head_pan_hash: q.panHash ?? null,
            head_pan_last4: q.panLast4 ?? null,
            status: 'QUARANTINED',
            quarantined_by: uploadedBy,
            quarantined_ts: nowEpoch(),
          })),
        })
      } catch (qErr: any) {
        console.warn('[importAgencyCensusJob] Failed to log quarantined rows to import_quarantine:', qErr.message)
      }
    }
  }

  const seenPafIdsInBatch = new Set<string>()
  const validRelations = new Set<string>(PAF_MEMBER_RELATIONS)
  const validAssetClasses = new Set<string>(PAF_ASSET_CLASSES)

  for (const validItem of validRows) {
    const row = validItem.row
    const rowNum = validItem.rowNumber
    const pan_hash = validItem.panHash
    const pan_last4 = validItem.panLast4
    const headName = (row.family_head_name ?? (row as any).familyHeadName ?? '').trim()
    let category = (row.category ?? '').trim().toUpperCase()
    if (category === 'AGRICULTURAL_LABOURER') category = 'AGRILABOUR'
    const catDesc = (row.category_description ?? (row as any).categoryDescription ?? '').trim()
    const dependencyYears =
      row.dependency_years !== undefined && row.dependency_years !== null
        ? Number(row.dependency_years)
        : (row as any).dependencyYears !== undefined && (row as any).dependencyYears !== null
          ? Number((row as any).dependencyYears)
          : null

    const executeFamilyWork = async () => {
      // 5. Normalize Bank Details
    const bankName = (row.bank_name ?? (row as any).bankName ?? '').trim() || null
    const accNum = (row.account_number ?? (row as any).accountNumber ?? '').trim() || null
    const ifsc = (row.ifsc_code ?? (row as any).ifscCode ?? '').trim() || null
    const branch = (row.branch_name ?? (row as any).branchName ?? '').trim() || null
    const accType = (row.account_type ?? (row as any).accountType ?? 'SAVINGS') || 'SAVINGS'

    const bankDetails =
      bankName || accNum || ifsc
        ? {
            bank_name: bankName,
            account_number: accNum,
            ifsc_code: ifsc,
            branch_name: branch,
            account_type: accType,
            verification_file_id: row.verification_file_id ?? null,
          }
        : null

    // 6. Normalize Members
    const memberDtos: CreateMemberDto[] = []
    const rawMembers = row.members ?? []
    let memberValidationFailed = false

    for (const m of rawMembers) {
      const mName = (m.member_name ?? '').trim()
      if (!mName || mName.length < 2) {
        memberValidationFailed = true
        errors.push({ row: rowNum, error: 'validation.member_name_required', headPan: pan_last4 })
        break
      }

      const rel = (m.relation ?? '').trim().toUpperCase()
      if (!validRelations.has(rel)) {
        memberValidationFailed = true
        errors.push({ row: rowNum, error: 'validation.invalid_member_relation', headPan: pan_last4 })
        break
      }

      let mPanHash: string | null = null
      let mPanLast4: string | null = null
      let mOwnerId: string | null = null

      if (m.pan && m.pan.trim()) {
        const mPanRes = PanNumber.create(m.pan.trim())
        if (mPanRes.isFailure) {
          memberValidationFailed = true
          errors.push({ row: rowNum, error: mPanRes.error, headPan: pan_last4 })
          break
        }
        const storable = mPanRes.value.toStorable()
        mPanHash = storable.pan_hash
        mPanLast4 = storable.pan_last4

        if (repo.findLandOwnerByPanHash) {
          const ownerRec = await repo.findLandOwnerByPanHash(mPanHash)
          if (ownerRec) {
            mOwnerId = ownerRec.owner_id
          }
        }
      }

      let mAadhaarHash: string | null = null
      let mAadhaarLast4: string | null = null
      if (m.aadhaar && m.aadhaar.trim()) {
        const aHash = hashAadhaar(m.aadhaar.trim())
        mAadhaarHash = aHash.aadhaar_hash
        mAadhaarLast4 = aHash.aadhaar_last4
      }

      memberDtos.push({
        member_id: m.member_id || randomUUID(),
        paf_id: '', // filled below if new, or existing.paf_id
        member_name: mName,
        relation: rel,
        age: m.age != null ? Number(m.age) : null,
        gender: m.gender ?? null,
        aadhaar_hash: mAadhaarHash,
        aadhaar_last4: mAadhaarLast4,
        pan_hash: mPanHash,
        pan_last4: mPanLast4,
        is_dependent: m.is_dependent ?? true,
        owner_id: mOwnerId,
        entry_by: uploadedBy,
        entry_ts: nowEpoch(),
      })
    }

    if (memberValidationFailed) {
      return
    }

    // 7. Normalize Assets
    const assetDtos: CreateAssetDto[] = []
    const rawAssets = row.assets ?? []
    let assetValidationFailed = false

    for (let aIdx = 0; aIdx < rawAssets.length; aIdx++) {
      const a = rawAssets[aIdx]
      const aClass = (a.asset_class ?? '').trim().toUpperCase()
      if (!validAssetClasses.has(aClass)) {
        assetValidationFailed = true
        errors.push({ row: rowNum, error: 'validation.invalid_asset_class', headPan: pan_last4 })
        break
      }

      const aType = (a.asset_type ?? '').trim()
      if (!aType) {
        assetValidationFailed = true
        errors.push({ row: rowNum, error: 'validation.asset_type_required', headPan: pan_last4 })
        break
      }

      const qty = Number(a.quantity)
      if (isNaN(qty) || qty <= 0) {
        assetValidationFailed = true
        errors.push({ row: rowNum, error: 'validation.positive_quantity_required', headPan: pan_last4 })
        break
      }

      const unit = (a.unit ?? '').trim()
      if (!unit) {
        assetValidationFailed = true
        errors.push({ row: rowNum, error: 'validation.unit_required', headPan: pan_last4 })
        break
      }

      const freezeStatus =
        a.freeze_status ||
        (PAF_EXEMPT_ASSET_CLASSES.has(aClass as any) ? 'EXEMPT' : 'PENDING')

      assetDtos.push({
        asset_id: a.asset_id || '',
        paf_id: '',
        asset_class: aClass,
        asset_type: aType,
        description: a.description ?? null,
        schedule_id: a.schedule_id != null ? Number(a.schedule_id) : null,
        mouza_lgd: a.mouza_lgd != null ? Number(a.mouza_lgd) : null,
        plot_no: a.plot_no ?? null,
        geometry: a.geometry ?? undefined,
        quantity: qty,
        unit,
        dimensions: a.dimensions ?? undefined,
        freeze_status: freezeStatus,
        justification: a.justification ?? null,
        entry_by: uploadedBy,
        entry_ts: nowEpoch(),
      })
    }

    if (assetValidationFailed) {
      return
    }

    // 8. Deduplication against existing proposal records
    const dupCheck = await repo.findDuplicatePan(proposalId, pan_hash)
    if (dupCheck.status === 'DUPLICATE_IN_PROPOS' && dupCheck.existing_paf_id) {
      const existing = await repo.findById(dupCheck.existing_paf_id)

      if (existing) {
        // Case A: FORM_I_VERIFIED → Merge census survey details into existing PAF
          if (existing.source === 'FORM_I_VERIFIED') {
          if (existing.census_state === 'LOCKED') {
            skippedCount++
            errors.push({ row: rowNum, error: 'existing_form_i_already_locked', headPan: pan_last4 })
            return
          }

          const mergeRes = await mergeUseCase.execute({
            paf_id: existing.paf_id,
            proposal_id: proposalId,
            actor_user_id: uploadedBy,
            step2: memberDtos.length > 0 ? { members: memberDtos.map((m) => ({
              member_id: m.member_id,
              member_name: m.member_name,
              relation: m.relation as any,
              age: m.age,
              gender: m.gender as any,
              is_dependent: m.is_dependent,
              pan: m.pan_last4 ? `••••${m.pan_last4}` : null,
              aadhaar: m.aadhaar_last4 ? `••••••••${m.aadhaar_last4}` : null,
            })) } : undefined,
            step3: assetDtos.length > 0 ? { assets: assetDtos.map((ad, aIdx) => ({
              asset_id: ad.asset_id || AssetId.fromParts(existing.paf_id, aIdx + 1).value,
              asset_class: ad.asset_class as any,
              asset_type: ad.asset_type,
              description: ad.description,
              schedule_id: Number(ad.schedule_id || 1),
              mouza_lgd: ad.mouza_lgd,
              plot_no: String(ad.plot_no || 'UNKNOWN'),
              quantity: ad.quantity,
              unit: ad.unit,
              freeze_status: ad.freeze_status,
              justification: ad.justification,
            })) as any } : undefined,
            step4: {
              income_source: (row as any).income_source || (existing as any).income_source || 'Daily Wage',
              dependency_years: dependencyYears ?? undefined,
              land_elsewhere: row.land_elsewhere ?? false,
              monthly_income_band: (row.monthly_income_band || '10000_25000') as any,
              house_type: (row.house_type || 'OWNED_PACCA') as any,
              socioeconomic: {
                ...((existing.socioeconomic as Record<string, unknown>) ?? {}),
                ...(row.socioeconomic ?? {}),
                ...(bankDetails ? { bank_details: bankDetails } : {}),
              },
            },
          })

          if (mergeRes.isSuccess) {
            mergedCount++
            pafIds.push(existing.paf_id)
          } else {
            errors.push({ row: rowNum, error: `merge_failed: ${mergeRes.error}`, headPan: pan_last4 })
          }
          return
        }

        // Case B: Existing FIELD_APP or AGENCY_IMPORT
        if (existing.census_state === 'LOCKED') {
          skippedCount++
          errors.push({ row: rowNum, error: 'existing_paf_locked', headPan: pan_last4 })
          return
        }

        // Update draft / census details
        const patchData: Partial<PafFamilyProps> = {
          updt_by: uploadedBy,
          dependency_years: dependencyYears ?? existing.dependency_years,
          category_description: catDesc || existing.category_description,
          sc_st_obc: row.sc_st_obc ?? existing.sc_st_obc,
          is_bpl: row.is_bpl ?? existing.is_bpl,
          is_female_headed: row.is_female_headed ?? (row.gender === 'F' ? true : existing.is_female_headed),
          has_disabled_member: row.has_disabled_member ?? existing.has_disabled_member,
          income_source: row.income_source ?? existing.income_source,
          occupation: row.occupation ?? existing.occupation,
          socioeconomic: {
            ...((existing.socioeconomic as Record<string, unknown>) ?? {}),
            ...(row.socioeconomic ?? {}),
            ...(bankDetails ? { bank_details: bankDetails } : {}),
          },
        }

        await repo.saveDraft(existing.paf_id, patchData)

        if (memberDtos.length > 0) {
          const membersWithPafId = memberDtos.map((m) => ({ ...m, paf_id: existing.paf_id }))
          await repo.saveMembers(existing.paf_id, membersWithPafId)
        }

        if (assetDtos.length > 0) {
          const assetsWithPafId = assetDtos.map((a, aIdx) => ({
            ...a,
            asset_id: a.asset_id || AssetId.fromParts(existing.paf_id, aIdx + 1).value,
            paf_id: existing.paf_id,
          }))
          await repo.saveAssets(existing.paf_id, assetsWithPafId)
        }

        updatedCount++
        pafIds.push(existing.paf_id)
        return
      }
    }

    // 9. Case C: New Record Creation
    // Allocate unique Card-style PAF ID with embedded area code
    const allocRes = await repo.allocatePafId(proposalId)
    if (allocRes.isFailure) {
      throw new Error(allocRes.error)
    }
    let newPafId = allocRes.value
    let retryAlloc = 0
    while (seenPafIdsInBatch.has(newPafId) && retryAlloc < 5) {
      const nextAlloc = await repo.allocatePafId(proposalId)
      if (nextAlloc.isSuccess) {
        newPafId = nextAlloc.value
      }
      retryAlloc++
    }
    seenPafIdsInBatch.add(newPafId)

    let aadhaarHashable: { aadhaar_hash: string; aadhaar_last4: string } | null = null
    if (row.aadhaar && row.aadhaar.trim()) {
      aadhaarHashable = hashAadhaar(row.aadhaar.trim())
    }

    const nowTs = nowEpoch()
    const familyProps: PafFamilyProps = {
      paf_id: newPafId,
      proposal_id: proposalId,
      proj_cd: projCd,
      family_head_name: headName,
      pan_hash,
      pan_last4,
      pan_verified: false,
      aadhaar_hash: aadhaarHashable?.aadhaar_hash ?? null,
      aadhaar_last4: aadhaarHashable?.aadhaar_last4 ?? null,
      owner_id: null,
      category: category as PafCategory,
      category_description: catDesc || null,
      dependency_years: dependencyYears,
      sc_st_obc: row.sc_st_obc ?? null,
      is_bpl: row.is_bpl ?? false,
      is_female_headed: row.is_female_headed ?? (row.gender === 'F'),
      has_disabled_member: row.has_disabled_member ?? false,
      income_source: row.income_source ?? null,
      occupation: row.occupation ?? null,
      socioeconomic: {
        ...(row.socioeconomic ?? {}),
        ...(bankDetails ? { bank_details: bankDetails } : {}),
      },
      census_state: 'FIELDSURVEY',
      source: 'AGENCY_IMPORT',
      entry_by: uploadedBy,
      entry_ts: nowTs,
    }

    const createRes = await repo.create(familyProps)
    if (createRes.isFailure) {
      throw new Error(createRes.error)
    }

    // Save members if provided
    if (memberDtos.length > 0) {
      const membersWithPafId = memberDtos.map((m) => ({ ...m, paf_id: newPafId }))
      await repo.saveMembers(newPafId, membersWithPafId)
    }

    // Save assets if provided
    if (assetDtos.length > 0) {
      const assetsWithPafId = assetDtos.map((a, aIdx) => ({
        ...a,
        asset_id: a.asset_id || AssetId.fromParts(newPafId, aIdx + 1).value,
        paf_id: newPafId,
      }))
      await repo.saveAssets(newPafId, assetsWithPafId)
    }

    // Initialize workflow
    if (wfService?.initPafWorkflow) {
      try {
        await wfService.initPafWorkflow(newPafId, uploadedBy)
      } catch (wfErr: any) {
        console.warn(`[importAgencyCensusJob] initPafWorkflow note for ${newPafId}:`, wfErr?.message)
      }
    }

    // Generate 'IDENTITY' PAF Card
    try {
      await cardUseCase.execute({
        paf_id: newPafId,
        version: 'IDENTITY',
        actor_user_id: uploadedBy,
        card_type: 'ORIGINAL',
      })
    } catch (cardErr: any) {
      console.warn(`[importAgencyCensusJob] generatePafCard note for ${newPafId}:`, cardErr?.message)
    }

    createdCount++
    pafIds.push(newPafId)
  }

  try {
      await txManager.runInTransaction(async () => {
        await executeFamilyWork()
      })
    } catch (txErr: any) {
    errors.push({ row: rowNum, error: txErr.message || 'TRANSACTION_ABORTED', headPan: pan_last4 })
    if (dbClient?.import_quarantine?.create) {
      try {
        await dbClient.import_quarantine.create({
          data: {
            batch_id: payload.fileId ?? `AGENCY_CENSUS:${proposalId}`,
            proposal_id: proposalId,
            row_number: rowNum,
            raw_payload: row as any,
            error_code: 'TRANSACTION_ABORTED',
            error_message: txErr.message || 'Transaction aborted during family import',
            head_pan_hash: pan_hash,
            head_pan_last4: pan_last4,
            status: 'QUARANTINED',
            quarantined_by: uploadedBy,
            quarantined_ts: nowEpoch(),
          },
        })
      } catch (logErr: any) {
        console.warn('[importAgencyCensusJob] Failed to log abort to import_quarantine:', logErr.message)
      }
    }
  }
}

  // 10. Ingest for EDX Exchange 'AGENCY_CENSUS'
  if (dbClient?.exchange) {
    try {
      const nowBigInt = nowEpoch()
      const outcomeCode =
        errors.length === 0
          ? 'COMPLETED'
          : createdCount + mergedCount + updatedCount > 0
            ? 'PARTIAL'
            : 'FAILED'

      const outcomePayload = {
        totalRows: rows.length,
        createdCount,
        mergedCount,
        updatedCount,
        skippedCount,
        errorCount: errors.length,
        errors: errors.slice(0, 50),
        fileId: payload.fileId ?? null,
        processedAt: new Date().toISOString(),
      }

      const existingExchange = await dbClient.exchange.findFirst({
        where: {
          entity_id: proposalId,
          exchange_type: 'AGENCY_CENSUS',
        },
      })

      if (existingExchange) {
        await dbClient.exchange.update({
          where: { exchange_id: existingExchange.exchange_id },
          data: {
            status: 'RECORDED',
            recorded_by: uploadedBy,
            recorded_ts: nowBigInt,
            outcome_code: outcomeCode,
            outcome_payload: outcomePayload,
            dossier_file_id: payload.fileId ?? existingExchange.dossier_file_id,
          },
        })
      } else {
        await dbClient.exchange.create({
          data: {
            entity_type: 'acq_proposal',
            entity_id: proposalId,
            exchange_type: 'AGENCY_CENSUS',
            status: 'RECORDED',
            dispatched_by: uploadedBy,
            dispatched_ts: nowBigInt,
            due_ts: nowBigInt,
            recorded_by: uploadedBy,
            recorded_ts: nowBigInt,
            outcome_code: outcomeCode,
            outcome_payload: outcomePayload,
            dossier_file_id: payload.fileId ?? null,
          },
        })
      }
    } catch (edxErr: any) {
      console.warn('[importAgencyCensusJob] EDX exchange update note:', edxErr?.message)
    }
  }

  return Ok({
    totalRows: rows.length,
    createdCount,
    mergedCount,
    updatedCount,
    skippedCount,
    errorCount: errors.length,
    errors,
    pafIds,
  })
}

export const importAgencyCensusHandler = importAgencyCensusJob
