import 'server-only'
import { db } from '@/lib/db'
import PizZip from 'pizzip'
import { createHash } from 'crypto'
import { Result, Ok, Fail } from '@/core'
import { timelineService } from './TimelineService'
import { localStorageProvider } from '@/modules/file-management/storage/LocalStorageProvider'
import { PHASE_EDX_REQUIREMENTS } from '@/core/workflow/guards/EdxOutcomeGuard'
import { CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'

/**
 * SealDossierUseCase — CR4 (M2 readiness mission, dossier seal).
 *
 * When a proposal ENTERS an apex paper-sanction state (CmdSanctionPending /
 * DirectorConsentPending / BoardEscalation), the dossier — every checklist
 * submission, generated/uploaded document and attachment it was vetted on —
 * is frozen into a byte-carrying ZIP with a manifest of per-artifact SHA-256
 * hashes. The paper sanction is then recorded AGAINST THAT SEAL.
 *
 * Integrity model (three-sided):
 *   1. BUILD  — seal() snapshots the whitelist artifact set (checklist
 *              submissions + documents + attachments) into a ZIP + manifest
 *              and records a DOSSIER_SEALED timeline event (BR-6 append-only).
 *   2. VERIFY — verifySeal() recomputes the artifact hashes; any change
 *              (missing / extra / altered) after the seal records a
 *              DOSSIER_SEAL_BROKEN event and flags the seal BROKEN.
 *   3. CONSUME — assertMutationAllowed() gates every whitelist mutation
 *              channel (checklist submissions, document upload/delete) while
 *              an ACTIVE seal exists; process machinery (EDX recording,
 *              tasks, timeline, transitions) stays live by design.
 *
 * Re-seal: a mutation while sealed makes the seal BROKEN — the outbound
 * pre-assert refuses to advance until the broken seal is explicitly voided
 * (DOSSIER_SEAL_VOIDED) and a fresh seal is taken. Voiding ALSO voids the
 * prior recorded approval exchange (status='VOIDED'), which stops satisfying
 * the EdxOutcomeGuard by pure data semantics (facts loader reads only
 * DISPATCHED/RECORDED rows): the prior approval is dead, not paused.
 *
 * Seal store: timeline events only (no schema change; append-only by BR-6).
 */

/**
 * Apex states whose ENTRY seals the dossier (state → statutory exchange).
 *
 * Machine topology (walk-verified): DP/RFCTLARR enter their apex gate via
 * CmdSanctionPending; CBA's apex gate is AdministrativeApproval directly
 * (its CmdSanctionPending/BoardEscalation rows are off the group spine).
 * AdministrativeApproval is therefore a trigger too — for DP/RF it is an
 * idempotent no-op (the seal taken at CmdSanctionPending is intact), for
 * CBA it is THE apex seal before the CMD sanction paper is recorded.
 */
export const SEAL_TRIGGER_STATES: Record<string, string> = {
  ...Object.fromEntries(
    Object.entries(PHASE_EDX_REQUIREMENTS)
      .filter(([phase]) =>
        phase === 'CmdSanctionPending' || phase === 'DirectorConsentPending' || phase === 'BoardEscalation'
      )
      .map(([phase, rule]) => [phase, rule.exchangeType]),
  ),
  // Apex administrative-approval gate — the CMD sanction paper is recorded
  // there on every machine (cba_record_cmd_sanction / dp_record_cmd_sanction /
  // rfctlarr_record_cmd_sanction all target AdministrativeApproval).
  AdministrativeApproval: 'CMD_SANCTION',
}

const SEAL_EVENT = 'DOSSIER_SEALED'
const BROKEN_EVENT = 'DOSSIER_SEAL_BROKEN'
const VOIDED_EVENT = 'DOSSIER_SEAL_VOIDED'

export type ArtifactKind = 'checklist_submission' | 'document' | 'attachment'

export interface SealedArtifact {
  kind: ArtifactKind
  id: string
  name: string
  sha256: string
  size_bytes: number
  storage_path?: string
}

export interface SealManifest {
  entity_type: string
  entity_id: string
  workflow_code: string | null
  trigger_state: string
  exchange_type: string
  sealed_at: string
  actor_user_id: number | string
  artifact_count: number
  artifacts: SealedArtifact[]
}

export interface SealRecord {
  manifestSha256: string
  zipSha256: string | null
  zipFileId: string | null
  exchangeId: string | null
  exchangeType: string
  triggerState: string
  manifest: SealManifest
  broken?: boolean
  voided?: boolean
}

/** Stable SHA-256 of a buffer/string. */
function sha256(data: Buffer | string): string {
  return createHash('sha256').update(data).digest('hex')
}

/** Canonical JSON: sorted keys so hashes are deterministic across runs. */
function canonicalJson(value: unknown): string {
  if (value === null || value === undefined) return 'null'
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`
  if (typeof value === 'object') {
    const obj = value as Record<string, unknown>
    return `{${Object.keys(obj).sort().map(k => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`).join(',')}}`
  }
  return JSON.stringify(value)
}

/** Zip entry path sanitizer: no traversal, flat directories. */
function zipPath(dir: string, name: string, fallbackId: string): string {
  const safe = (name || fallbackId).replace(/[^A-Za-z0-9._-]+/g, '_').slice(0, 120)
  return `${dir}/${safe}`
}

/** Load the ACTIVE process instance for an entity (null when none). */
async function findActiveInstance(entityType: string, entityId: string): Promise<{ id: string } | null> {
  const pi = await db.process_instance?.findFirst?.({
    where: { entity_type: entityType, entity_id: entityId, status: 'ACTIVE' },
    select: { id: true },
  }).catch(() => null)
  if (pi) return pi

  const proc = await db.process?.findFirst?.({
    where: { entity_type: entityType, entity_id: entityId },
    select: { id: true },
  }).catch(() => null)
  return proc ? { id: proc.id } : null
}

/** Most recent timeline event of a type for the instance. */
async function findLastEvent(instanceId: string, eventType: string): Promise<Record<string, any> | null> {
  const rows = await (db as any).timeline_event?.findMany?.({
    where: { process_instance_id: instanceId, event_type: eventType },
    orderBy: { created_at: 'desc' },
    take: 1,
  }).catch(() => [])
  return rows?.[0] ?? null
}

function parseSealRecord(event: Record<string, any>): SealRecord {
  const meta = (event.metadata_json ?? {}) as Record<string, any>
  return {
    manifestSha256: meta.manifest_sha256,
    zipSha256: meta.zip_sha256 ?? null,
    zipFileId: meta.zip_file_id ?? null,
    exchangeId: meta.exchange_id ?? null,
    exchangeType: meta.exchange_type,
    triggerState: meta.trigger_state,
    manifest: meta.manifest as SealManifest,
  }
}

export class SealDossierUseCase {
  // ──────────────────────────────────────────────────────────────────────
  // Whitelist mutation-set (CR4): exactly these channels freeze on seal.
  // Process machinery (EDX, tasks, timeline, transitions) stays live.
  // ──────────────────────────────────────────────────────────────────────

  /** Checklist submissions for the entity, hashed over canonical content. */
  private async collectChecklistSubmissions(entityType: string, entityId: string): Promise<SealedArtifact[]> {
    const rows = await db.checklist_submission.findMany({
      where: { checkable_type: entityType, checkable_id: entityId },
    })
    return rows.map(r => {
      const content = canonicalJson({
        status: r.status,
        document_id: r.document_id,
        user_input: r.user_input,
        respondent_context: r.respondent_context,
      })
      return {
        kind: 'checklist_submission' as const,
        id: r.checklist_submission_id,
        name: `${r.checklist_submission_id}.json`,
        sha256: sha256(content),
        size_bytes: Buffer.byteLength(content),
      }
    })
  }

  /** Documents (vault rows) with their BYTES read from storage. */
  private async collectDocuments(entityId: string, entityType?: string): Promise<SealedArtifact[]> {
    const isLand = !entityType || entityType === 'PROPOSAL' || entityType === CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE
    const rows = await db.document.findMany({
      where: {
        vaultable_id: entityId,
        vaultable_type: isLand ? 'PROPOSAL' : (entityType as string),
      },
    })
    const out: SealedArtifact[] = []
    for (const r of rows) {
      let sha = sha256('')
      let size = 0
      try {
        const bytes = await localStorageProvider.download(r.storage_path)
        sha = sha256(bytes)
        size = bytes.length
      } catch {
        // Missing bytes are recorded as an empty-content hash — verification
        // re-reads and will surface the same (or divergent) value.
      }
      out.push({
        kind: 'document',
        id: r.id,
        name: r.file_name,
        sha256: sha,
        size_bytes: size,
        storage_path: r.storage_path,
      })
    }
    return out
  }

  /** File attachments not already covered by a document row. */
  private async collectAttachments(entityId: string, coveredFileIds: Set<string>, entityType?: string): Promise<SealedArtifact[]> {
    const isLand = !entityType || entityType === 'PROPOSAL' || entityType === CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE
    const rows = await db.file_attachment.findMany({
      where: {
        entity_id: entityId,
        entity_type: isLand ? 'PROPOSAL' : (entityType as string),
      },
    })
    const out: SealedArtifact[] = []
    for (const r of rows) {
      if (coveredFileIds.has(r.file_id)) continue
      const version = await db.file_version.findFirst({
        where: { file_id: r.file_id },
        orderBy: { version_number: 'desc' },
      })
      if (!version) continue
      let sha = sha256('')
      let size = 0
      try {
        const bytes = await localStorageProvider.download(version.storage_path)
        sha = sha256(bytes)
        size = bytes.length
      } catch { /* as documents */ }
      out.push({
        kind: 'attachment',
        id: r.file_attachment_id,
        name: `file-${r.file_id}`,
        sha256: sha,
        size_bytes: size,
        storage_path: version.storage_path,
      })
    }
    return out
  }

  /** The full whitelist artifact set for an entity, byte-hashed. */
  async collectArtifacts(entityType: string, entityId: string): Promise<SealedArtifact[]> {
    const submissions = await this.collectChecklistSubmissions(entityType, entityId)
    const documents = await this.collectDocuments(entityId, entityType)

    // Exclude prior generated seal zip file attachments so they do not leak into input artifacts
    const instance = await findActiveInstance(entityType, entityId)
    const sealEvents = instance ? await db.timeline_event.findMany({
      where: { process_instance_id: instance.id, event_type: SEAL_EVENT },
    }) : []
    const excludedFileIds = new Set<string>()
    for (const ev of sealEvents) {
      const zId = (ev.metadata_json as any)?.zip_file_id
      if (zId) excludedFileIds.add(zId)
    }

    // Attachments are a separate entity-linking channel (file_attachment);
    // document rows and attachment rows may reference the same underlying
    // bytes, so dedupe attachments whose file_id is already covered by a
    // linked document upload path (LinkFileUseCase stores file_id on the
    // attachment row and its id is NOT a document id).
    const attachments = await this.collectAttachments(entityId, excludedFileIds, entityType)
    return [...submissions, ...documents, ...attachments]
  }

  // ──────────────────────────────────────────────────────────────────────
  // 1. BUILD
  // ──────────────────────────────────────────────────────────────────────

  /**
   * Seal the dossier of `entityId` for entry into `triggerState`.
   * Idempotent when an intact active seal already exists; refuses when the
   * latest seal is BROKEN (explicit void + re-forward is the only way out).
   */
  async seal(params: {
    entityType: string
    entityId: string
    triggerState: string
    actorUserId: number | string
    actorRole?: string
    processInstanceId?: string
    allowEmpty?: boolean
  }): Promise<Result<SealRecord>> {
    try {
      const exchangeType = SEAL_TRIGGER_STATES[params.triggerState]
      if (!exchangeType) {
        return Fail(`SealDossier: state '${params.triggerState}' is not a seal trigger (SEAL_TRIGGER_STATES)`)
      }

      const instanceId = params.processInstanceId
        ?? (await findActiveInstance(params.entityType, params.entityId))?.id
      if (!instanceId) {
        return Fail(`SealDossier: no active process instance for ${params.entityId} — cannot seal`)
      }

      // Idempotency / broken gate: inspect the latest seal event.
      const lastSeal = await findLastEvent(instanceId, SEAL_EVENT)
      if (lastSeal) {
        const lastVoid = await findLastEvent(instanceId, VOIDED_EVENT)
        const sealAt = new Date(lastSeal.created_at ?? 0).getTime()
        const voidAt = lastVoid ? new Date(lastVoid.created_at ?? 0).getTime() : -1
        if (voidAt < sealAt) {
          const existing = parseSealRecord(lastSeal)
          const verdict = await this.verifySeal({ ...params, processInstanceId: instanceId })
          if (verdict.isSuccess && verdict.value.intact) {
            return Ok(existing) // already sealed & intact — no-op
          }
          return Fail('SealDossier: existing seal is BROKEN — dossier mutated after seal. Void the seal (Super Admin) and re-forward to re-seal.')
        }
      }

      const proposal = await db.acq_proposal.findUnique({
        where: { proposal_id: params.entityId },
        select: { workflow_code: true },
      })

      const artifacts = await this.collectArtifacts(params.entityType, params.entityId)
      if (artifacts.length === 0 && !params.allowEmpty) {
        return Fail(`SealDossier: zero whitelist artifacts for ${params.entityId} — refusing to seal an empty dossier (BR-21)`)
      }

      const manifest: SealManifest = {
        entity_type: params.entityType,
        entity_id: params.entityId,
        workflow_code: proposal?.workflow_code ?? null,
        trigger_state: params.triggerState,
        exchange_type: exchangeType,
        sealed_at: new Date().toISOString(),
        actor_user_id: params.actorUserId,
        artifact_count: artifacts.length,
        artifacts,
      }
      const manifestSha256 = sha256(canonicalJson(manifest))

      // Byte-carrying ZIP: manifest + every artifact's bytes.
      const zip = new PizZip()
      zip.file('manifest.json', canonicalJson({ ...manifest, manifest_sha256: manifestSha256 }))
      for (const a of artifacts) {
        if (a.kind === 'checklist_submission') {
          const row = await db.checklist_submission.findFirst({
            where: { checklist_submission_id: a.id },
          })
          if (row) {
            zip.file(zipPath('checklist_submissions', a.name, a.id), canonicalJson(row))
          }
        } else if (a.storage_path) {
          try {
            const bytes = await localStorageProvider.download(a.storage_path)
            zip.file(zipPath(a.kind === 'document' ? 'documents' : 'attachments', a.name, a.id), bytes)
          } catch { /* bytes already hashed as empty in manifest */ }
        }
      }
      const zipBuffer: Buffer = zip.generate({ type: 'nodebuffer' })
      const zipSha256 = sha256(zipBuffer)

      // Persist the ZIP as a first-class file + entity attachment.
      let zipFileId: string | null = null
      try {
        const upload = await localStorageProvider.upload(zipBuffer, `dossier-seal-${params.entityId}-${manifestSha256.slice(0, 12)}.zip`, 'application/zip')
        zipFileId = crypto.randomUUID()
        await db.file_record.create({
          data: {
            file_id: zipFileId,
            original_name: `dossier-seal-${params.entityId}.zip`,
            owner_id: String(params.actorUserId),
            checksum: zipSha256,
            is_active: true,
            tags: JSON.stringify({ dossier_seal: manifestSha256, entity_id: params.entityId }),
            updt_ts: new Date(),
            file_version: {
              create: {
                file_version_id: crypto.randomUUID(),
                version_number: 1,
                storage_provider: 'LOCAL',
                storage_path: upload.storage_path,
                mime_type: 'application/zip',
                extension: 'zip',
                size_bytes: BigInt(zipBuffer.length),
                checksum: zipSha256,
                entry_by: String(params.actorUserId),
                updt_ts: new Date(),
              },
            },
          },
        })
        await db.file_attachment.create({
          data: {
            file_attachment_id: crypto.randomUUID(),
            file_id: zipFileId,
            entity_type: 'PROPOSAL',
            entity_id: params.entityId,
            module: 'LAND_SCHEDULE',
            attached_by: String(params.actorUserId),
            updt_ts: new Date(),
          },
        })
      } catch (storageError: any) {
        // The ZIP file is a delivery convenience; the manifest hash is the
        // authority. A storage outage must not block the statutory seal.
        console.error('[SealDossier] ZIP persistence failed (seal proceeds on manifest hash):', storageError?.message)
        zipFileId = null
      }

      // Attach the seal pointer to the statutory exchange row when one exists
      // (DISPATCHED or RECORDED — at entry it is typically still DISPATCHED).
      const exchange = await db.exchange.findFirst({
        where: { entity_type: params.entityType, entity_id: params.entityId, exchange_type: exchangeType },
        orderBy: { dispatched_ts: 'desc' },
        select: { exchange_id: true },
      })

      const record: SealRecord = {
        manifestSha256,
        zipSha256,
        zipFileId,
        exchangeId: exchange?.exchange_id ?? null,
        exchangeType,
        triggerState: params.triggerState,
        manifest,
      }

      await timelineService.recordEvent({
        processInstanceId: instanceId,
        eventType: SEAL_EVENT,
        eventCategory: 'DOCUMENT',
        actorUserId: params.actorUserId,
        actorRole: params.actorRole,
        toPhase: params.triggerState,
        message: `Dossier sealed for ${params.triggerState}: ${artifacts.length} artifacts, manifest ${manifestSha256.slice(0, 12)}…`,
        metadataJson: {
          manifest_sha256: record.manifestSha256,
          zip_sha256: record.zipSha256,
          zip_file_id: record.zipFileId,
          exchange_id: record.exchangeId,
          exchange_type: record.exchangeType,
          trigger_state: record.triggerState,
          manifest: record.manifest,
        },
      })

      // Append DOSSIER_SEALED action to public.workflow_action (DEC-40 spine audit)
      try {
        const processRow = await db.process?.findFirst?.({
          where: {
            OR: [
              { id: instanceId },
              { entity_id: params.entityId },
            ],
          },
          select: { id: true, state: true },
        })

        if (processRow && db.workflow_action?.create) {
          await db.workflow_action.create({
            data: {
              process_id: processRow.id,
              action: SEAL_EVENT,
              from_state: params.triggerState,
              to_state: params.triggerState,
              actor_id: Number(params.actorUserId) || 1,
              justification: `Cryptographic dossier sealed for ${params.triggerState} (manifest ${manifestSha256.slice(0, 12)}…)`,
              meta: {
                manifest_sha256: record.manifestSha256,
                zip_sha256: record.zipSha256,
                zip_file_id: record.zipFileId,
                exchange_id: record.exchangeId,
                exchange_type: record.exchangeType,
                trigger_state: record.triggerState,
                artifact_count: artifacts.length,
              },
            },
          })
        }
      } catch (err: any) {
        console.warn('[SealDossierUseCase] workflow_action append failed:', err?.message)
      }

      return Ok(record)
    } catch (e: any) {
      console.error('[SealDossier] seal error:', e?.message)
      return Fail(`Dossier seal failed: ${e?.message ?? 'unknown error'}`)
    }
  }

  // ──────────────────────────────────────────────────────────────────────
  // 2. VERIFY
  // ──────────────────────────────────────────────────────────────────────

  /**
   * Recompute the whitelist artifact hashes and compare against the latest
   * non-voided seal. Divergence records DOSSIER_SEAL_BROKEN (idempotent —
   * one break event per seal manifest) and reports intact=false.
   */
  async verifySeal(params: {
    entityType: string
    entityId: string
    processInstanceId?: string
  }): Promise<Result<{ exists: boolean; intact: boolean; voided: boolean; seal?: SealRecord; diffs?: string[] }>> {
    try {
      const instanceId = params.processInstanceId
        ?? (await findActiveInstance(params.entityType, params.entityId))?.id
      if (!instanceId) return Ok({ exists: false, intact: true, voided: false })

      const lastSeal = await findLastEvent(instanceId, SEAL_EVENT)
      if (!lastSeal) return Ok({ exists: false, intact: true, voided: false })

      const seal = parseSealRecord(lastSeal)
      const lastVoid = await findLastEvent(instanceId, VOIDED_EVENT)
      const sealAt = new Date(lastSeal.created_at ?? 0).getTime()
      const voidAt = lastVoid ? new Date(lastVoid.created_at ?? 0).getTime() : -1
      if (voidAt >= sealAt) {
        return Ok({ exists: true, intact: true, voided: true, seal })
      }

      const current = await this.collectArtifacts(params.entityType, params.entityId)
      const sealedByKey = new Map(seal.manifest.artifacts.map(a => [`${a.kind}:${a.id}`, a]))
      const currentByKey = new Map(current.map(a => [`${a.kind}:${a.id}`, a]))

      const diffs: string[] = []
      for (const [key, a] of sealedByKey) {
        const now = currentByKey.get(key)
        if (!now) diffs.push(`missing: ${key}`)
        else if (now.sha256 !== a.sha256) diffs.push(`altered: ${key} (${a.sha256.slice(0, 8)}… → ${now.sha256.slice(0, 8)}…)`)
      }
      for (const key of currentByKey.keys()) {
        if (!sealedByKey.has(key)) diffs.push(`added: ${key}`)
      }

      if (diffs.length > 0) {
        // Idempotent break record: one BROKEN event per sealed manifest.
        const existingBreak = await findLastEvent(instanceId, BROKEN_EVENT)
        const alreadyRecorded = existingBreak && (existingBreak.metadata_json as any)?.seal_manifest_sha256 === seal.manifestSha256
        if (!alreadyRecorded) {
          await timelineService.recordEvent({
            processInstanceId: instanceId,
            eventType: BROKEN_EVENT,
            eventCategory: 'DOCUMENT',
            toPhase: seal.triggerState,
            message: `Dossier seal BROKEN: ${diffs.length} artifact divergence(s) since seal ${seal.manifestSha256.slice(0, 12)}…`,
            metadataJson: { seal_manifest_sha256: seal.manifestSha256, diffs },
          })
        }
        return Ok({ exists: true, intact: false, voided: false, seal: { ...seal, broken: true }, diffs })
      }

      return Ok({ exists: true, intact: true, voided: false, seal })
    } catch (e: any) {
      console.error('[SealDossier] verifySeal error:', e?.message)
      return Fail(`Dossier seal verification failed: ${e?.message ?? 'unknown error'}`)
    }
  }

  // ──────────────────────────────────────────────────────────────────────
  // 3. VOID (prior approval dies)
  // ──────────────────────────────────────────────────────────────────────

  /**
   * Void the active seal: the dossier may be mutated again only after a NEW
   * seal is taken on re-entry, and the prior recorded approval exchange is
   * set to VOIDED — it stops satisfying EdxOutcomeGuard (facts loader reads
   * DISPATCHED/RECORDED only), so the paper sanction must be re-recorded.
   */
  async voidSeal(params: {
    entityType: string
    entityId: string
    reason: string
    actorUserId: number | string
    actorRole?: string
    processInstanceId?: string
  }): Promise<Result<SealRecord>> {
    try {
      if (!params.reason || params.reason.trim().length < 3) {
        return Fail('SealDossier: void requires a reason (min 3 chars) — seals are never silently dropped')
      }
      const instanceId = params.processInstanceId
        ?? (await findActiveInstance(params.entityType, params.entityId))?.id
      if (!instanceId) return Fail('SealDossier: no active process instance — nothing to void')

      const lastSeal = await findLastEvent(instanceId, SEAL_EVENT)
      if (!lastSeal) return Fail('SealDossier: no seal to void')
      const seal = parseSealRecord(lastSeal)
      const lastVoid = await findLastEvent(instanceId, VOIDED_EVENT)
      const sealAt = new Date(lastSeal.created_at ?? 0).getTime()
      const voidAt = lastVoid ? new Date(lastVoid.created_at ?? 0).getTime() : -1
      if (voidAt >= sealAt) return Fail('SealDossier: latest seal is already voided')

      // Kill the prior approval: VOIDED exchanges are invisible to the facts
      // loader, so the outbound EDX gate blocks re-advance until re-recorded.
      if (seal.exchangeId) {
        await db.exchange.update({
          where: { exchange_id: seal.exchangeId },
          data: { status: 'VOIDED', remarks: `Seal voided: ${params.reason}` },
        }).catch(() => null)
      }

      await timelineService.recordEvent({
        processInstanceId: instanceId,
        eventType: VOIDED_EVENT,
        eventCategory: 'DOCUMENT',
        actorUserId: params.actorUserId,
        actorRole: params.actorRole,
        toPhase: seal.triggerState,
        message: `Dossier seal voided: ${params.reason}. Prior approval (if recorded) is invalidated; re-seal required on re-entry.`,
        metadataJson: {
          voided_manifest_sha256: seal.manifestSha256,
          exchange_id: seal.exchangeId,
          reason: params.reason,
        },
      })

      return Ok({ ...seal, voided: true })
    } catch (e: any) {
      console.error('[SealDossier] voidSeal error:', e?.message)
      return Fail(`Dossier seal void failed: ${e?.message ?? 'unknown error'}`)
    }
  }

  // ──────────────────────────────────────────────────────────────────────
  // 4. CONSUME — shared mutation gate for whitelist channels
  // ──────────────────────────────────────────────────────────────────────

  /**
   * Deny non-whitelisted mutations (checklist submissions, documents, attachments, plot schedules)
   * while an ACTIVE (non-voided) seal exists. Whitelisted addendums pass (CR4 / DEC-9).
   */
  async assertMutationAllowed(params: {
    checkableType: string
    checkableId: string
    mutation: 'checklist_submission' | 'document' | 'attachment' | 'plot_schedule' | string
  }): Promise<Result<boolean>> {
    // Approved addendums and statutory revisions are whitelisted post-seal (CR4 / DEC-9)
    if (
      params.mutation === 'addendum' ||
      params.mutation === 'APPROVED_ADDENDUM' ||
      params.mutation === 'statutory_addendum'
    ) {
      return Ok(true)
    }

    // 'PROPOSAL' is the document-vault alias of the land-schedule entity.
    const isLandSchedule = params.checkableType === CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE || params.checkableType === 'PROPOSAL'
    if (!isLandSchedule) {
      return Ok(true)
    }
    const instance = await findActiveInstance(params.checkableType, params.checkableId)
    if (!instance) return Ok(true)
    const lastSeal = await findLastEvent(instance.id, SEAL_EVENT)
    if (!lastSeal) return Ok(true)
    const lastVoid = await findLastEvent(instance.id, VOIDED_EVENT)
    const sealAt = new Date(lastSeal.created_at ?? 0).getTime()
    const voidAt = lastVoid ? new Date(lastVoid.created_at ?? 0).getTime() : -1
    if (voidAt >= sealAt) return Ok(true)
    const seal = parseSealRecord(lastSeal)
    return Fail(
      `DOSSIER_SEALED: ${params.mutation} changes to ${params.checkableId} are frozen under seal ${seal.manifestSha256.slice(0, 12)}… (entered ${seal.triggerState}). The dossier was already certified for the apex sanction — use the return/rejection cycle to reopen it.`
    )
  }

  /**
   * Retrieves the sealed dossier ZIP if an intact seal exists, or dynamically
   * compiles an on-the-fly working dossier ZIP of all current artifacts
   * (checklist submissions, generated & uploaded documents, attachments).
   *
   * Available at ANY verification or review stage once the proposal moves past Drafting.
   */
  async getOrCompileDossierZip(params: {
    entityType: string
    entityId: string
  }): Promise<Result<{ buffer: Buffer; fileName: string; isSealed: boolean; artifactCount: number }>> {
    try {
      const instance = await findActiveInstance(params.entityType, params.entityId)
      if (instance) {
        const lastSeal = await findLastEvent(instance.id, SEAL_EVENT)
        if (lastSeal) {
          const lastVoid = await findLastEvent(instance.id, VOIDED_EVENT)
          const sealAt = new Date(lastSeal.created_at ?? 0).getTime()
          const voidAt = lastVoid ? new Date(lastVoid.created_at ?? 0).getTime() : -1
          if (voidAt < sealAt) {
            const sealRecord = parseSealRecord(lastSeal)
            if (sealRecord.zipFileId) {
              const fileVer = await db.file_version.findFirst({
                where: { file_id: sealRecord.zipFileId },
                orderBy: { version_number: 'desc' },
              })
              if (fileVer?.storage_path) {
                try {
                  const bytes = await localStorageProvider.download(fileVer.storage_path)
                  return Ok({
                    buffer: bytes,
                    fileName: `dossier-seal-${params.entityId}.zip`,
                    isSealed: true,
                    artifactCount: sealRecord.manifest?.artifact_count ?? 0,
                  })
                } catch {
                  // Fall through to compile on the fly if stored zip is inaccessible
                }
              }
            }
          }
        }
      }

      // No intact stored seal — compile working dossier on the fly
      const artifacts = await this.collectArtifacts(params.entityType, params.entityId)
      if (artifacts.length === 0) {
        return Fail(`Zero dossier artifacts found for ${params.entityId} — cannot compile dossier docket`)
      }

      const proposal = await db.acq_proposal.findUnique({
        where: { proposal_id: params.entityId },
        select: { workflow_code: true, proposal_no: true },
      })

      const manifest = {
        entity_type: params.entityType,
        entity_id: params.entityId,
        workflow_code: proposal?.workflow_code ?? null,
        status: 'WORKING_DOSSIER',
        compiled_at: new Date().toISOString(),
        artifact_count: artifacts.length,
        artifacts,
      }
      const manifestSha256 = sha256(canonicalJson(manifest))

      const zip = new PizZip()
      zip.file('manifest.json', canonicalJson({ ...manifest, manifest_sha256: manifestSha256 }))

      for (const a of artifacts) {
        if (a.kind === 'checklist_submission') {
          const row = await db.checklist_submission.findFirst({
            where: { checklist_submission_id: a.id },
          })
          if (row) {
            zip.file(zipPath('checklist_submissions', a.name, a.id), canonicalJson(row))
          }
        } else if (a.storage_path) {
          try {
            const bytes = await localStorageProvider.download(a.storage_path)
            zip.file(zipPath(a.kind === 'document' ? 'documents' : 'attachments', a.name, a.id), bytes)
          } catch {
            // Missing bytes are skipped
          }
        }
      }

      const zipBuffer: Buffer = zip.generate({ type: 'nodebuffer' })
      const prefix = proposal?.proposal_no ? proposal.proposal_no.replace(/[^A-Za-z0-9_-]/g, '_') : params.entityId
      return Ok({
        buffer: zipBuffer,
        fileName: `dossier-working-${prefix}.zip`,
        isSealed: false,
        artifactCount: artifacts.length,
      })
    } catch (e: any) {
      console.error('[SealDossierUseCase] getOrCompileDossierZip error:', e)
      return Fail(`Failed to compile dossier ZIP: ${e?.message ?? 'unknown error'}`)
    }
  }
}

export const sealDossierUseCase = new SealDossierUseCase()
