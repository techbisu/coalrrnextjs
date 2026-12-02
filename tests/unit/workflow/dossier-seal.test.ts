/**
 * CR4 three-sided dossier seal suite (M2 readiness mission).
 *
 *   1. BUILD   — seal() snapshots the whitelist artifact set (checklist
 *                submissions + documents + attachments) with byte SHA-256
 *                hashes and produces a byte-carrying ZIP (manifest.json +
 *                artifact bytes); idempotent while intact; refuses empty
 *                dossiers and non-trigger states.
 *   2. VERIFY  — altered / added / missing artifacts after the seal are
 *                detected with named diffs and recorded as DOSSIER_SEAL_BROKEN
 *                (idempotent per seal manifest); a BROKEN seal refuses re-seal.
 *   3. CONSUME — whitelist mutation channels are frozen under an active seal;
 *                process machinery is NOT (by design).
 *   VOID       — requires a reason, sets the prior approval exchange to
 *                VOIDED (which stops satisfying EdxFactsLoader, whose query
 *                reads only DISPATCHED/RECORDED rows) and allows a fresh seal.
 *
 * Real code under test: SealDossierUseCase (PizZip, SHA-256, canonical JSON,
 * seal store semantics). Mocked edges: db (in-memory projection),
 * TimelineService (delegates to the same in-memory timeline),
 * LocalStorageProvider (in-memory byte store).
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'
import PizZip from 'pizzip'
import { createHash } from 'crypto'

vi.mock('@/lib/db', () => {
  const seed = () => ({
    submissions: [
      { checklist_submission_id: 'cs-1', checkable_type: 'acq_land_schedule', checkable_id: 'p1', status: 'SUBMITTED', document_id: 'd-1', user_input: { ack: true }, respondent_context: null },
      { checklist_submission_id: 'cs-2', checkable_type: 'acq_land_schedule', checkable_id: 'p1', status: 'SUBMITTED', document_id: null, user_input: { ack: false }, respondent_context: null },
    ],
    documents: [
      { id: 'doc-1', vaultable_type: 'PROPOSAL', vaultable_id: 'p1', file_name: 'survey.pdf', storage_path: '2026/01/survey.pdf', mime_type: 'application/pdf' },
    ],
    attachments: [
      { file_attachment_id: 'fa-1', file_id: 'f1', entity_type: 'PROPOSAL', entity_id: 'p1' },
    ],
    versions: [
      { file_id: 'f1', version_number: 1, storage_path: '2026/01/f1.bin' },
    ],
    exchanges: [
      { exchange_id: 'ex-1', exchange_type: 'CMD_SANCTION', status: 'DISPATCHED' },
    ],
    events: [] as any[],
    files: [] as any[],
  })
  let s = seed()
  let clock = 0
  const nextTs = () => new Date(Date.now() + ++clock * 10).toISOString()

  const db: any = {
    checklist_submission: {
      findMany: vi.fn(async ({ where }: any) =>
        s.submissions.filter(r => r.checkable_type === where.checkable_type && r.checkable_id === where.checkable_id)),
      findFirst: vi.fn(async ({ where }: any) => s.submissions.find(r => r.checklist_submission_id === where.checklist_submission_id) ?? null),
    },
    document: {
      findMany: vi.fn(async ({ where }: any) =>
        s.documents.filter(r => r.vaultable_type === where.vaultable_type && r.vaultable_id === where.vaultable_id)),
    },
    file_attachment: {
      findMany: vi.fn(async ({ where }: any) => s.attachments.filter(r => r.entity_type === where.entity_type && r.entity_id === where.entity_id)),
      create: vi.fn(async ({ data }: any) => { s.attachments.push(data); return data }),
    },
    file_version: {
      findFirst: vi.fn(async ({ where }: any) => s.versions.find(v => v.file_id === where.file_id) ?? null),
      create: vi.fn(async ({ data }: any) => { s.versions.push(data); return data }),
    },
    file_record: {
      create: vi.fn(async ({ data }: any) => {
        s.files.push(data)
        if (data.file_version?.create) {
          s.versions.push({ file_id: data.file_id, ...data.file_version.create })
        }
        return data
      }),
    },
    exchange: {
      findFirst: vi.fn(async ({ where }: any) =>
        [...s.exchanges].sort((a, b) => 0).find(r => r.exchange_type === where.exchange_type) ?? null),
      update: vi.fn(async ({ where, data }: any) => {
        const row = s.exchanges.find(r => r.exchange_id === where.exchange_id)
        if (row) Object.assign(row, data)
        return row
      }),
    },
    process: {
      findFirst: vi.fn(async () => ({ id: 'inst-1', status: 'ACTIVE', state: 'CMD_SANCTION_PENDING' })),
    },
    acq_proposal: {
      findUnique: vi.fn(async () => ({ workflow_code: 'LAND_SCHEDULE_CBA' })),
    },
    timeline_event: {
      create: vi.fn(async ({ data }: any) => {
        const row = { ...data, created_at: nextTs() }
        s.events.push(row)
        return row
      }),
      findMany: vi.fn(async ({ where }: any) =>
        s.events
          .filter(e => !where?.event_type || e.event_type === where.event_type)
          .sort((a, b) => (a.created_at < b.created_at ? 1 : -1))),
    },
  }

  return {
    db,
    __reset: () => { s = seed(); clock = 0 },
    __state: {
      get submissions() { return s.submissions },
      get documents() { return s.documents },
      get attachments() { return s.attachments },
      get exchanges() { return s.exchanges },
      get events() { return s.events },
    },
  }
})

vi.mock('@/core/workflow/services/TimelineService', () => ({
  // Delegate to the same in-memory timeline the use case reads seal history
  // from — one source of truth, exactly like production (timelineService
  // writes timeline_event; verify reads timeline_event). Maps the DTO to the
  // persisted row shape exactly like TimelineService.recordEvent.
  timelineService: {
    recordEvent: vi.fn(async (dto: any) => {
      const { db } = await import('@/lib/db')
      await db.timeline_event.create({
        data: {
          process_instance_id: dto.processInstanceId,
          event_type: dto.eventType,
          event_category: dto.eventCategory,
          actor_user_id: dto.actorUserId ?? null,
          actor_role: dto.actorRole ?? null,
          from_phase: dto.fromPhase ?? null,
          to_phase: dto.toPhase ?? null,
          target_user_id: dto.targetUserId ?? null,
          message: dto.message ?? null,
          metadata_json: dto.metadataJson ?? {},
        },
      })
      return { isSuccess: true, value: {} }
    }),
  },
}))

vi.mock('@/modules/file-management/storage/LocalStorageProvider', () => {
  const store = new Map<string, Buffer>()
  store.set('2026/01/survey.pdf', Buffer.from('PDF-BYTES'))
  store.set('2026/01/f1.bin', Buffer.from('FILE-BYTES'))
  return {
    localStorageProvider: {
      download: vi.fn(async (p: string) => {
        const b = store.get(p)
        if (!b) throw new Error(`ENOENT: ${p}`)
        return b
      }),
      upload: vi.fn(async (buffer: Buffer, name: string) => {
        const p = `sealed/${name}`
        store.set(p, buffer)
        return { storage_path: p, checksum: createHash('sha256').update(buffer).digest('hex') }
      }),
    },
    __store: store,
  }
})

import { db } from '@/lib/db'
import { SealDossierUseCase, resolveSealExchangeType } from '@/core/workflow/services/SealDossierUseCase'

// Mock-only test affordances (typed via the mock factory's any-shape).
const testDb = (await import('@/lib/db')) as any
const __reset: () => void = testDb.__reset
const __state = testDb.__state as { submissions: any[]; documents: any[]; attachments: any[]; exchanges: any[]; events: any[] }
const { __store } = (await import('@/modules/file-management/storage/LocalStorageProvider')) as any

const useCase = new SealDossierUseCase()

const PARAMS = { entityType: 'acq_land_schedule', entityId: 'p1' }

function sha256(b: Buffer | string) {
  return createHash('sha256').update(b).digest('hex')
}

function eventsOfType(t: string) {
  return __state.events.filter(e => e.event_type === t)
}

beforeEach(() => {
  __reset()
  vi.clearAllMocks()
})

describe('BUILD — seal()', () => {
  it('snapshots all three whitelist channels with BYTE hashes and a byte-carrying ZIP', async () => {
    const res = await useCase.seal({ ...PARAMS, triggerState: 'CMD_SANCTION_PENDING', actorUserId: 42, actorRole: 'GM LRE' })
    expect(res.isSuccess).toBe(true)
    const record = res.value!

    // 4 artifacts: 2 submissions + 1 document + 1 attachment.
    expect(record.manifest.artifact_count).toBe(4)
    expect(record.manifest.artifacts.filter(a => a.kind === 'checklist_submission')).toHaveLength(2)
    expect(record.manifest.artifacts.filter(a => a.kind === 'document')).toHaveLength(1)
    expect(record.manifest.artifacts.filter(a => a.kind === 'attachment')).toHaveLength(1)

    // Document hash is the hash of the ACTUAL BYTES (not a metadata stub).
    const doc = record.manifest.artifacts.find(a => a.kind === 'document')!
    expect(doc.sha256).toBe(sha256('PDF-BYTES'))
    expect(doc.size_bytes).toBe('PDF-BYTES'.length)

    // ZIP carries the manifest AND the artifact bytes.
    const zipPaths = [...__store.keys()].filter(p => p.startsWith('sealed/'))
    expect(zipPaths).toHaveLength(1)
    const zip = new PizZip(__store.get(zipPaths[0])!)
    const manifest = JSON.parse(zip.file('manifest.json')!.asText())
    expect(manifest.manifest_sha256).toBe(record.manifestSha256)
    expect(manifest.artifacts).toHaveLength(4)
    expect(zip.file('documents/survey.pdf')!.asText()).toBe('PDF-BYTES')   // byte-carrying
    expect(zip.file('attachments/file-f1')!.asText()).toBe('FILE-BYTES')
    expect(zip.file('checklist_submissions/cs-1.json')!.asText()).toContain('cs-1')

    // Seal event recorded with the full manifest (BR-6 append-only store).
    const sealEvents = eventsOfType('DOSSIER_SEALED')
    expect(sealEvents).toHaveLength(1)
    expect(sealEvents[0].metadata_json.manifest_sha256).toBe(record.manifestSha256)
    expect(sealEvents[0].metadata_json.exchange_id).toBe('ex-1')
    expect(sealEvents[0].metadata_json.zip_sha256).toBe(record.zipSha256)
  })

  it('is idempotent while intact — no duplicate seal events, same manifest', async () => {
    const first = await useCase.seal({ ...PARAMS, triggerState: 'CMD_SANCTION_PENDING', actorUserId: 42 })
    const second = await useCase.seal({ ...PARAMS, triggerState: 'CMD_SANCTION_PENDING', actorUserId: 42 })
    expect(first.isSuccess && second.isSuccess).toBe(true)
    expect(second.value!.manifestSha256).toBe(first.value!.manifestSha256)
    expect(eventsOfType('DOSSIER_SEALED')).toHaveLength(1)
  })

  it('refuses to seal an EMPTY dossier (BR-21 fail-loud)', async () => {
    __reset()
    __state.submissions.splice(0)
    __state.documents.splice(0)
    __state.attachments.splice(0)
    const res = await useCase.seal({ ...PARAMS, triggerState: 'CMD_SANCTION_PENDING', actorUserId: 42 })
    expect(res.isSuccess).toBe(false)
    expect(String(res.error)).toMatch(/zero whitelist artifacts/)
  })

  it('refuses a non-trigger state', async () => {
    const res = await useCase.seal({ ...PARAMS, triggerState: 'AREA_VETTING', actorUserId: 42 })
    expect(res.isSuccess).toBe(false)
    expect(String(res.error)).toMatch(/not a seal trigger/)
  })
})

describe('VERIFY — mutate after seal', () => {
  it('detects ALTERED artifacts with named diffs and records DOSSIER_SEAL_BROKEN once', async () => {
    await useCase.seal({ ...PARAMS, triggerState: 'CMD_SANCTION_PENDING', actorUserId: 42 })
    __state.submissions[0].user_input = { ack: true, tampered: true }

    const v1 = await useCase.verifySeal(PARAMS)
    expect(v1.value!.exists).toBe(true)
    expect(v1.value!.intact).toBe(false)
    expect(v1.value!.diffs!.some(d => d.startsWith('altered: checklist_submission:cs-1'))).toBe(true)
    expect(eventsOfType('DOSSIER_SEAL_BROKEN')).toHaveLength(1)

    // Idempotent break record: verifying again does not duplicate the event.
    await useCase.verifySeal(PARAMS)
    expect(eventsOfType('DOSSIER_SEAL_BROKEN')).toHaveLength(1)
  })

  it('detects ADDED artifacts after the seal', async () => {
    await useCase.seal({ ...PARAMS, triggerState: 'CMD_SANCTION_PENDING', actorUserId: 42 })
    __state.documents.push({ id: 'doc-2', vaultable_type: 'PROPOSAL', vaultable_id: 'p1', file_name: 'late.pdf', storage_path: 'x' })
    const v = await useCase.verifySeal(PARAMS)
    expect(v.value!.intact).toBe(false)
    expect(v.value!.diffs).toContain('added: document:doc-2')
  })

  it('detects MISSING artifacts after the seal', async () => {
    await useCase.seal({ ...PARAMS, triggerState: 'CMD_SANCTION_PENDING', actorUserId: 42 })
    __state.attachments.splice(0, 1)
    const v = await useCase.verifySeal(PARAMS)
    expect(v.value!.intact).toBe(false)
    expect(v.value!.diffs).toContain('missing: attachment:fa-1')
  })

  it('a BROKEN seal refuses re-seal — void + re-forward is the only way through', async () => {
    await useCase.seal({ ...PARAMS, triggerState: 'CMD_SANCTION_PENDING', actorUserId: 42 })
    __state.submissions[0].user_input = { ack: true, tampered: true }
    const reseal = await useCase.seal({ ...PARAMS, triggerState: 'CMD_SANCTION_PENDING', actorUserId: 42 })
    expect(reseal.isSuccess).toBe(false)
    expect(String(reseal.error)).toMatch(/BROKEN/)
    expect(eventsOfType('DOSSIER_SEALED')).toHaveLength(1)
  })
})

describe('VOID — prior approval dies', () => {
  it('requires a reason and voids the prior approval exchange', async () => {
    await useCase.seal({ ...PARAMS, triggerState: 'CMD_SANCTION_PENDING', actorUserId: 42 })

    const noReason = await useCase.voidSeal({ ...PARAMS, reason: '', actorUserId: 42 })
    expect(noReason.isSuccess).toBe(false)

    const done = await useCase.voidSeal({ ...PARAMS, reason: 'Dossier corrected: area discrepancy found in audit', actorUserId: 1 })
    expect(done.isSuccess).toBe(true)
    expect(__state.exchanges[0].status).toBe('VOIDED')
    expect(eventsOfType('DOSSIER_SEAL_VOIDED')).toHaveLength(1)

    // After void the seal no longer blocks (mutation gate opens), and a NEW
    // seal can be taken — with a FRESH manifest.
    const gate = await useCase.assertMutationAllowed({ checkableType: 'acq_land_schedule', checkableId: 'p1', mutation: 'document' })
    expect(gate.isSuccess).toBe(true)
    const reseal = await useCase.seal({ ...PARAMS, triggerState: 'CMD_SANCTION_PENDING', actorUserId: 42 })
    expect(reseal.isSuccess).toBe(true)
    expect(eventsOfType('DOSSIER_SEALED')).toHaveLength(2)
  })
})

describe('CONSUME — whitelist mutation gate', () => {
  it('freezes every whitelist channel under an active seal', async () => {
    await useCase.seal({ ...PARAMS, triggerState: 'CMD_SANCTION_PENDING', actorUserId: 42 })
    for (const mutation of ['checklist_submission', 'document', 'attachment'] as const) {
      const res = await useCase.assertMutationAllowed({ ...PARAMS, checkableType: 'acq_land_schedule', checkableId: 'p1', mutation })
      expect(res.isSuccess).toBe(false)
      expect(String(res.error)).toMatch(/DOSSIER_SEALED/)
      expect(String(res.error)).toMatch(/return\/rejection cycle/)
    }
  })

  it('never touches non-land-schedule entities or unsealed entities', async () => {
    const otherType = await useCase.assertMutationAllowed({ checkableType: 'compensation_payroll', checkableId: 'p1', mutation: 'document' })
    expect(otherType.isSuccess).toBe(true)
    const noSeal = await useCase.assertMutationAllowed({ checkableType: 'acq_land_schedule', checkableId: 'p1', mutation: 'document' })
    expect(noSeal.isSuccess).toBe(true)
  })
})

describe('DOWNLOAD — working and sealed docket ZIP export', () => {
  it('compiles a working dossier ZIP on the fly when unsealed (e.g. during verification)', async () => {
    const res = await useCase.getOrCompileDossierZip({
      entityType: 'acq_land_schedule',
      entityId: 'p1',
    })
    expect(res.isSuccess).toBe(true)
    expect(res.value!.isSealed).toBe(false)
    expect(res.value!.fileName).toMatch(/dossier-working-p1\.zip/)
    expect(res.value!.artifactCount).toBe(4) // 2 submissions + 1 doc + 1 attachment
    expect(res.value!.buffer.length).toBeGreaterThan(100)

    // Unpack ZIP to verify manifest
    const zip = new PizZip(res.value!.buffer)
    const manifestFile = zip.file('manifest.json')
    expect(manifestFile).not.toBeNull()
    const manifest = JSON.parse(manifestFile!.asText())
    expect(manifest.status).toBe('WORKING_DOSSIER')
    expect(manifest.artifact_count).toBe(4)
  })

  it('serves the stored certified sealed ZIP once formally sealed at apex', async () => {
    await useCase.seal({ ...PARAMS, triggerState: 'CMD_SANCTION_PENDING', actorUserId: 42 })

    const res = await useCase.getOrCompileDossierZip({
      entityType: 'acq_land_schedule',
      entityId: 'p1',
    })
    expect(res.isSuccess).toBe(true)
    expect(res.value!.isSealed).toBe(true)
    expect(res.value!.fileName).toBe('dossier-seal-p1.zip')
    expect(res.value!.artifactCount).toBe(4)
    expect(res.value!.buffer.length).toBeGreaterThan(100)
  })
})

describe('VERIFY — unsealed dossier & StateDefinition sealRequired (C5, E3)', () => {
  it('returns { exists: false, intact: false, voided: false } when no seal exists (C5)', async () => {
    const res = await useCase.verifySeal(PARAMS)
    expect(res.isSuccess).toBe(true)
    expect(res.value).toEqual({ exists: false, intact: false, voided: false })

    const noProc = await useCase.verifySeal({ entityType: 'acq_land_schedule', entityId: 'non-existent-entity' })
    expect(noProc.isSuccess).toBe(true)
    expect(noProc.value).toEqual({ exists: false, intact: false, voided: false })
  })

  it('resolveSealExchangeType ties seal trigger resolution to StateDefinition.sealRequired (E3)', () => {
    expect(resolveSealExchangeType('CMD_SANCTION_PENDING')).toBe('CMD_SANCTION')
    expect(resolveSealExchangeType('DIRECTOR_CONSENT_PENDING')).toBe('DIRECTOR_CONSENT')
    expect(resolveSealExchangeType('ADMINISTRATIVE_APPROVAL')).toBe('CMD_SANCTION')
    expect(resolveSealExchangeType('BOARD_ESCALATION')).toBe('BOARD_DEVIATION')
    expect(resolveSealExchangeType('AREA_VETTING')).toBeUndefined()
  })
})
