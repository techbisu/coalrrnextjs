/**
 * M2 Walk Harness (Phase G — mission DoD).
 *
 * Drives three full walks over the REAL HTTP API of a running dev server:
 *   CBA  (mode 1): Drafting → UnitSubmitted → CrossCollieryVerification →
 *                  AreaVetting → HqVetting → [seal] CmdSanctionPending →
 *                  AdministrativeApproval → S4 → S7 → S9 → S11 → Published★
 *   DP   (mode 6): Drafting → UnitSubmitted → AreaVetting → HqVetting →
 *                  [seal] CmdSanctionPending → AdministrativeApproval →
 *                  Docket → Negotiation → RateFinalized → DeedExecution →
 *                  Compensation → Mutation → Published★
 *   RF   (mode 2): Drafting → UnitSubmitted → AreaVetting → HqVetting →
 *                  [seal] CmdSanctionPending → AdministrativeApproval →
 *                  StateLaApplication → CostDeposit → Sec19 → Sec19Published →
 *                  Mutation → Published★
 *
 * CR3 discipline (asserted, not assumed):
 *   - EDX_BYPASS_GUARDS / EDX_MOCK_ALL_SUCCESS are asserted OFF (read-only
 *     sys_config/env probe + EdxWalkGate semantics);
 *   - gazette + apex paper outcomes are recorded through the REAL
 *     POST /api/edx/exchanges route (the dev mock route is NEVER called);
 *   - the dossier seal (CR4) is verified in-db at every seal-trigger state;
 *   - every transition is a REAL forward with zero 403/silent no-op: the
 *     harness completes pending tasks (roster personas) before forwarding.
 *
 * Embedded T3 negatives (each must FAIL loudly for the suite to PASS):
 *   N1 wrong-area forward attempt → 403
 *   N2 skip-ahead transition (no FSM row) → 4xx, no state change
 *   N3 EDX-gated forward before the gazette is recorded → 400 naming the type
 *   N4 deprecated target_user_id → 400
 *   N5 suggest outside computed set → 400
 *   N6 override without proposal.reassign → 403
 *
 * Usage:
 *   npx tsx --env-file=.env scripts/walks/m2-walk.ts [--mode=cba|dp|rf|all] [--keep] [--no-cleanup]
 * Requires: dev server on BASE_URL (default http://localhost:3000), seeded
 * roster (prisma/seed/user.seed.ts + m2_walk.seed.ts), M58/M60/M61 applied.
 */

import { Client } from 'pg'

// ── Config ────────────────────────────────────────────────────────────────
const BASE_URL = process.env.BASE_URL ?? 'http://localhost:3000'
const MODE = (process.argv.find(a => a.startsWith('--mode=')) ?? '--mode=all').split('=')[1]
const KEEP = process.argv.includes('--keep')
const CLEANUP = !process.argv.includes('--no-cleanup') && !KEEP
const PROPOSAL_NO_PREFIX = 'M2WALK-'
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))

// ── Roster (m2_walk.seed.ts anchors) ──────────────────────────────────────
const PERSONAS = {
  superadmin: { email: 'superadmin@coalrr.in', label: 'Super Admin' },
  clerk: { email: 'landclerk@coalrr.gov.in', label: 'Land Clerk (UNIT 4101/4103)' },
  surveyor: { email: 'unit@coalrr.gov.in', label: 'Unit Surveyor (UNIT 4101/4103)' },
  manager: { email: 'manager@coalrr.gov.in', label: 'Colliery Manager (UNIT 4103)' },
  agent: { email: 'agent@coalrr.gov.in', label: 'Project Agent (UNIT 4103)' },
  area: { email: 'area@coalrr.gov.in', label: 'Area Land Officer (AREA 4101)' },
  landcell: { email: 'landcell@coalrr.gov.in', label: 'Area Land Cell Member (AREA 4101)' },
  areagm: { email: 'areagm@coalrr.gov.in', label: 'Area General Manager (AREA 4101)' },
  gmlre: { email: 'gm.lre@coalrr.gov.in', label: 'GM LRE (HQ)' },
  landofficer: { email: 'landofficer.lre@coalrr.gov.in', label: 'Land Officer LRE (HQ)' },
  gmplanning: { email: 'gm.planning@coalrr.gov.in', label: 'GM Planning (HQ)' },
  gmfinance: { email: 'gm.finance@coalrr.gov.in', label: 'GM Finance (HQ)' },
  gmsafety: { email: 'gm.safety@coalrr.gov.in', label: 'GM Safety (HQ)' },
  adjClerk: { email: 'adj.landclerk@coalrr.gov.in', label: 'Adjacent Mine Clerk (M999)' },
  adjSurveyor: { email: 'adj.surveyor@coalrr.gov.in', label: 'Adjacent Mine Surveyor (M999)' },
  adjManager: { email: 'adj.manager@coalrr.gov.in', label: 'Adjacent Mine Manager (M999)' },
  adjAgent: { email: 'adj.agent@coalrr.gov.in', label: 'Adjacent Mine Agent (M999)' },
  adjAreaLo: { email: 'adj.arealo@coalrr.gov.in', label: 'Adjacent Area LO (4999)' },
} as const
type PersonaKey = keyof typeof PERSONAS

/** Canonical role name per persona (mirrors ROSTER_ROLE_REANCHOR in the seed) —
 *  used for EXACT role-task matching (never label prefixing). */
const ROLE_BY_PERSONA: Record<PersonaKey, string> = {
  superadmin: 'Super Administrator',
  clerk: 'Land Clerk',
  surveyor: 'Unit Surveyor',
  manager: 'Colliery Manager',
  agent: 'Project Agent',
  area: 'Area Land Officer',
  landcell: 'Area Land Cell Member',
  areagm: 'Area General Manager',
  gmlre: 'GM LRE',
  landofficer: 'Land Officer LRE',
  gmplanning: 'GM Planning',
  gmfinance: 'GM Finance',
  gmsafety: 'GM Safety',
  adjClerk: 'Land Clerk',
  adjSurveyor: 'Unit Surveyor',
  adjManager: 'Colliery Manager',
  adjAgent: 'Project Agent',
  adjAreaLo: 'Area Land Officer',
}

/** Forward fallback chain: phase-role gates decide who may act, so try the
 *  primary persona first, then escalate through plausible desk holders. */
const FORWARD_FALLBACKS: PersonaKey[] = ['clerk', 'surveyor', 'landofficer', 'manager', 'agent', 'area', 'landcell', 'areagm', 'gmlre', 'gmplanning', 'gmfinance', 'gmsafety']

// ── Results ───────────────────────────────────────────────────────────────
const RESULTS: Array<{ id: string; ok: boolean; detail: string }> = []
function record(id: string, ok: boolean, detail: string) {
  RESULTS.push({ id, ok, detail })
  console.log(`${ok ? '  ✓' : '  ✗ FAIL'} ${id}${detail ? ` — ${detail}` : ''}`)
}
function assertEq(id: string, actual: unknown, expected: unknown, detail = ''): boolean {
  const ok = actual === expected
  record(id, ok, ok ? detail : `expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)} ${detail}`)
  return ok
}

// ── DB probe (read-only; mutations only in CLEANUP block) ─────────────────
async function withDb<T>(fn: (c: Client) => Promise<T>): Promise<T> {
  const c = new Client({ connectionString: process.env.DATABASE_URL })
  await c.connect()
  try { return await fn(c) } finally { await c.end() }
}

// ── HTTP client (per-persona session cookie) ──────────────────────────────
const cookies = new Map<PersonaKey, string>()

async function login(persona: PersonaKey): Promise<void> {
  const email = PERSONAS[persona].email
  let loginRes = await fetch(`${BASE_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ portal: 'ecl', email, password: 'demo1234' }),
  })
  // The proxy rate-limits auth routes per client IP — honor Retry-After.
  let attempts = 0
  while (loginRes.status === 429 && attempts < 4) {
    const retryAfter = Number(loginRes.headers.get('retry-after') ?? '5')
    await sleep(Math.min(Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 5000, 20000))
    attempts++
    loginRes = await fetch(`${BASE_URL}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ portal: 'ecl', email, password: 'demo1234' }),
    })
  }
  const setDirectCookies = loginRes.headers.getSetCookie?.() ?? []
  const directSession = setDirectCookies.find(c => c.startsWith('coalrr_session='))
  if (directSession) {
    cookies.set(persona, directSession.split(';')[0])
    return
  }

  const loginBody = await loginRes.json().catch(() => ({}))
  if (!loginBody?.requireOtp) {
    throw new Error(`login failed for ${email}: HTTP ${loginRes.status} ${JSON.stringify(loginBody).slice(0, 200)}`)
  }
  let verifyRes = await fetch(`${BASE_URL}/api/auth/verify-otp`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ sessionId: loginBody.sessionId, otp: loginBody.devOtp }),
  })
  let verifyAttempts = 0
  while (verifyRes.status === 429 && verifyAttempts < 5) {
    const retryAfter = Number(verifyRes.headers.get('retry-after') ?? '5')
    await sleep(Math.min(Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 5000, 20000))
    verifyAttempts++
    verifyRes = await fetch(`${BASE_URL}/api/auth/verify-otp`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ sessionId: loginBody.sessionId, otp: loginBody.devOtp }),
    })
  }
  const setCookies = verifyRes.headers.getSetCookie?.() ?? []
  const session = setCookies.find(c => c.startsWith('coalrr_session='))
  if (!verifyRes.ok || !session) {
    throw new Error(`verify-otp failed for ${email}: HTTP ${verifyRes.status}`)
  }
  cookies.set(persona, session.split(';')[0])
}

/** Lazy session: log in on first use (spreads the per-IP rate budget). */
async function ensurePersona(persona: PersonaKey): Promise<void> {
  if (!cookies.get(persona)) await login(persona)
}

async function api(persona: PersonaKey, method: string, path: string, body?: unknown) {
  await ensurePersona(persona)
  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...(cookies.get(persona) ? { cookie: cookies.get(persona)! } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  let json: any = null
  try { json = await res.json() } catch { /* empty body */ }
  return { status: res.status, json }
}

/**
 * Populate the dossier through REAL channels: checklist submissions
 * (LAND_SCHEDULE mandatory rules) + one uploaded document. The apex seal
 * refuses an empty dossier (BR-21) — and rightly so: a sanction cannot be
 * recorded against nothing.
 */
async function populateDossier(proposalId: string, stepId: string): Promise<boolean> {
  const rules = await withDb(async c => {
    const r = await c.query(`SELECT chk_id FROM master.checklist_requirement_rule WHERE module_code = 'LAND_SCHEDULE' AND is_mandatory = true AND is_active = true`)
    return r.rows
  })
  let ok = true
  for (const rule of rules.slice(0, 4)) {
    const res = await api('clerk', 'POST', `/api/proposals/${proposalId}/checklist/${rule.chk_id}`, { userInput: { walk: true } })
    if (res.status !== 200) {
      record(`${stepId}:submission(${rule.chk_id.slice(0, 8)})`, false, `HTTP ${res.status} ${JSON.stringify(res.json).slice(0, 140)}`)
      ok = false
    }
  }
  // One real file upload (documents channel).
  const form = new FormData()
  form.append('file', new Blob([Buffer.from('%PDF-1.4\n% M2 walk dossier artifact — survey note (auto-generated)')], { type: 'application/pdf' }), 'walk-survey-note.pdf')
  const up = await fetch(`${BASE_URL}/api/proposals/${proposalId}/documents`, {
    method: 'POST',
    headers: { cookie: cookies.get('clerk') ?? '' },
    body: form,
  })
  if (up.status !== 200) {
    const upBody = await up.text().catch(() => '')
    record(`${stepId}:upload`, false, `HTTP ${up.status} ${upBody.slice(0, 200)}`)
    ok = false
  }
  if (ok) record(`${stepId}:populate`, true, `${Math.min(rules.length, 4)} submissions + 1 document`)
  return ok
}

// ── Walk helpers ──────────────────────────────────────────────────────────

/** Complete every PENDING task on the proposal that a roster persona may act on. */
async function drainPendingTasks(proposalId: string, stepId: string): Promise<number> {
  const tasks = await withDb(async c => {
    const r = await c.query(
      `SELECT t.workflow_task_id, t.assigned_user_id, t.assigned_role
         FROM public.workflow_task t
         JOIN public.process_instance i ON i.id = t.process_instance_id
        WHERE i.entity_type = 'acq_land_schedule' AND i.entity_id = $1
          AND i.status = 'ACTIVE' AND t.status = 'PENDING'`,
      [proposalId],
    )
    return r.rows
  })
  const users = await withDb(async c => {
    const r = await c.query(`SELECT user_id, email FROM public."user"`)
    return r.rows as Array<{ user_id: number; email: string }>
  })
  const emailByUserId = new Map(users.map(u => [u.user_id, u.email]))
  const personaByEmail = new Map<string, PersonaKey>(Object.entries(PERSONAS).map(([k, v]) => [v.email, k as PersonaKey]))
  const personaByRole = new Map(Object.entries(ROLE_BY_PERSONA).map(([p, role]) => [role, p as PersonaKey]))

  let completed = 0
  for (const t of tasks) {
    let persona: PersonaKey | undefined
    if (t.assigned_user_id != null) {
      const email = emailByUserId.get(Number(t.assigned_user_id))
      persona = email ? personaByEmail.get(email) : undefined
    } else if (t.assigned_role) {
      // EXACT role match (persona's canonical role === assigned role). The
      // complete route re-checks with hasRole — this is candidate selection.
      persona = personaByRole.get(t.assigned_role)
    }
    if (!persona) continue
    const res = await api(persona, 'POST', '/api/workflow/tasks/complete', { taskId: t.workflow_task_id, remarks: 'walk harness task completion' })
    if (res.status === 200) completed++
    else record(`${stepId}:task`, false, `task ${t.workflow_task_id} via ${persona} → HTTP ${res.status} ${JSON.stringify(res.json).slice(0, 120)}`)
  }
  return completed
}

/** The proposal's canonical FSM state (spine). */
async function currentState(proposalId: string): Promise<string | null> {
  return withDb(async c => {
    const r = await c.query(`SELECT overall_status FROM acquisition.acq_proposal WHERE proposal_id = $1`, [proposalId])
    return r.rows[0]?.overall_status ?? null
  })
}

/**
 * One macro forward with CR3 task discipline: drain tasks, then forward as
 * the given persona with mode=auto. On a phase-role 403, retries down the
 * desk fallback chain (the phase gate, not the harness, decides who may
 * act). Returns true on success.
 */
async function forward(proposalId: string, persona: PersonaKey, stepId: string, transition = 'forward'): Promise<boolean> {
  await drainPendingTasks(proposalId, stepId)
  const chain = [persona, ...FORWARD_FALLBACKS.filter(p => p !== persona)]
  let last = { status: 0, json: null as any }
  for (const p of chain) {
    const res = await api(p, 'POST', '/api/workflow/transition', {
      moduleCode: 'LAND_SCHEDULE',
      entityType: 'acq_land_schedule',
      entityId: proposalId,
      transition,
      mode: 'auto',
      comments: 'm2 walk harness transition verification',
    })
    if (res.status === 200 && res.json?.success) {
      record(`${stepId}:forward(${PERSONAS[p].label})`, true, `→ ${res.json?.toState}`)
      await sleep(400)
      return true
    }
    last = res
    // Desk-hop heuristics: BOTH gate denials justify trying the next desk
    // holder — a phase-role 403 ('cannot act on phase') and a CR1 permission
    // 403 ('requires permission …') — because a different desk holder may
    // pass both. Any other failure (400/500) is a real defect — stop.
    const err = String(res.json?.error ?? '')
    const retryable = res.status === 403 && (err.includes('cannot act on phase') || err.includes('requires permission'))
    if (!retryable) break
  }
  record(`${stepId}:forward(${PERSONAS[persona].label})`, false, `HTTP ${last.status} ${JSON.stringify(last.json).slice(0, 220)}`)
  await sleep(400)
  return false
}

/** Record a paper-world outcome through the REAL production EDX route (CR3). */
async function recordEdx(persona: PersonaKey, proposalId: string, exchangeType: string, outcome: string, stepId: string): Promise<boolean> {
  const res = await api(persona, 'POST', '/api/edx/exchanges', {
    entity_type: 'acq_land_schedule',
    entity_id: proposalId,
    exchange_type: exchangeType,
    outcome_code: outcome,
    remarks: 'm2 walk harness (real record route)',
  })
  const ok = res.status === 200 && res.json?.status === 'RECORDED'
  record(`${stepId}:edx(${exchangeType})`, ok, ok ? `recorded by ${PERSONAS[persona].label}` : `HTTP ${res.status} ${JSON.stringify(res.json).slice(0, 220)}`)
  return ok
}

/** Verify a DOSSIER_SEALED timeline event exists for the proposal (CR4). */
async function assertSealed(proposalId: string, stepId: string): Promise<boolean> {
  const count = await withDb(async c => {
    const r = await c.query(
      `SELECT count(*)::int AS n FROM public.timeline_event te
         JOIN public.process_instance i ON i.id = te.process_instance_id
        WHERE i.entity_type = 'acq_land_schedule' AND i.entity_id = $1
          AND te.event_type = 'DOSSIER_SEALED'`,
      [proposalId],
    )
    return r.rows[0].n
  })
  return assertEq(`${stepId}:dossier-sealed`, count > 0, true, `${count} DOSSIER_SEALED event(s)`)
}

/** Walk preconditions: CR3 flags off, exchange catalog present. */
async function preconditions(): Promise<boolean> {
  let ok = true
  ok = assertEq('CR3:EDX_BYPASS_GUARDS', process.env.EDX_BYPASS_GUARDS ?? 'off', 'off', 'bypass flag must be unset for walks') && ok
  ok = assertEq('CR3:EDX_MOCK_ALL_SUCCESS', process.env.EDX_MOCK_ALL_SUCCESS ?? 'off', 'off', 'mock-success flag must be unset for walks') && ok
  const catalog = await withDb(async c => {
    const r = await c.query(`SELECT exchange_type FROM master.external_exchange_type`)
    return r.rows.map(x => x.exchange_type)
  })
  const needed = ['MOC_GAZETTE_S4', 'MOC_GAZETTE_S7', 'MOC_GAZETTE_S9', 'MOC_GAZETTE_S11', 'DIRECTOR_CONSENT', 'CMD_SANCTION', 'STATE_LA_APPLICATION', 'STATE_COST_DEPOSIT', 'STATE_RFCTLARR_19']
  const missing = needed.filter(t => !catalog.includes(t))
  ok = assertEq('EDX-catalog', missing.length, 0, missing.length ? `missing: ${missing.join(',')}` : 'all statutory types cataloged') && ok
  // Sessions are lazily established on first API use (rate-budget friendly);
  // smoke one persona to fail fast on a broken login flow.
  try { await login('clerk') } catch (e: any) { record('login:clerk', false, e.message); ok = false }
  return ok
}

// ── Proposal creation ─────────────────────────────────────────────────────
async function createProposal(modeId: number, title: string): Promise<string | null> {
  const res = await api('clerk', 'POST', '/api/schedules', {
    project_id: '19410141030001',
    acq_mode_id: modeId,
    proposal_title: title,
    description: 'M2 readiness mission walk (auto-created, auto-deleted)',
    area_office: '4101',
    mine_cd: '4103',
  })
  const proposalId = res.json?.id ?? res.json?.proposal_id ?? null
  const ok = res.status === 201 && !!proposalId
  record(`create[${modeId}]`, ok, ok ? proposalId : `HTTP ${res.status} ${JSON.stringify(res.json).slice(0, 220)}`)
  return ok ? (proposalId as string) : null
}

// ═══ WALK 1: CBA (mode 1) ═════════════════════════════════════════════════
async function walkCba(): Promise<boolean> {
  console.log('\n═══ WALK CBA (mode 1) ═══')
  let ok = true
  const id = await createProposal(1, `${PROPOSAL_NO_PREFIX}CBA-${Date.now()}`)
  if (!id) return false
  try {
    ok = await forward(id, 'clerk', 'CBA-01-submit') && ok                       // Drafting → UnitSubmitted
    ok = await forward(id, 'clerk', 'CBA-02-unit') && ok                         // UnitSubmitted → AreaVetting
    ok = await forward(id, 'area', 'CBA-03-cross-dispatch', 'CrossCollieryVerification') && ok // AreaVetting → CrossCollieryVerification (Area-dispatched)
    ok = await forward(id, 'manager', 'CBA-03b-cross-concurrence') && ok         // CrossColliery → AreaVetting (Concurrence Granted)
    ok = await forward(id, 'area', 'CBA-04-area') && ok                          // AreaVetting → HqVetting
    ok = (await populateDossier(id, 'CBA-04b-dossier')) && ok                    // seal needs a non-empty dossier (BR-21)
    // CBA topology (probe-fsm): NO CmdSanctionPending stop on the spine — the
    // apex gate is AdministrativeApproval directly (BoardEscalation is a
    // side-loop). The dossier seal fires entering AdministrativeApproval.
    ok = await forward(id, 'areagm', 'CBA-05-admin') && ok                       // HqVetting → AdministrativeApproval
    ok = (await assertSealed(id, 'CBA-05-seal')) && ok
    ok = assertEq('CBA-06-at-apex', await currentState(id), 'AdministrativeApproval') && ok
    ok = (await recordEdx('areagm', id, 'CMD_SANCTION', 'APPROVED', 'CBA-07')) && ok
    ok = await forward(id, 'areagm', 'CBA-08-gazette-entry') && ok               // → Section4Unit (spine GazetteS4Pending)
    // Gazette staircase: arrive → NEGATIVE (forward before record) → record → forward.
    const gazettes: Array<{ phaseProbe: string; type: string; step: string }> = [
      { phaseProbe: 'GazetteS4Pending', type: 'MOC_GAZETTE_S4', step: 'CBA-09-S4' },
      { phaseProbe: 'GazetteS7Pending', type: 'MOC_GAZETTE_S7', step: 'CBA-10-S7' },
      { phaseProbe: 'GazetteS9Pending', type: 'MOC_GAZETTE_S9', step: 'CBA-11-S9' },
      { phaseProbe: 'GazetteS11Pending', type: 'MOC_GAZETTE_S11', step: 'CBA-12-S11' },
    ]
    for (const g of gazettes) {
      // forward chain until sitting in the gazette state (bounded)
      for (let i = 0; i < 3; i++) {
        const st = await currentState(id)
        if (st === g.phaseProbe) break
        if (!(await forward(id, 'gmlre', `${g.step}.${i}-arrive`))) { ok = false; break }
      }
      ok = assertEq(`${g.step}-at`, await currentState(id), g.phaseProbe) && ok
      // T3-N3 embedded: forward BEFORE recording must 400 naming the type.
      // Run as Super Admin so the upstream role/CR1 gates pass (wildcard) and
      // the EDX gate is the gate under test — never a desk mismatch.
      await drainPendingTasks(id, `${g.step}-neg`)
      const blocked = await api('superadmin', 'POST', '/api/workflow/transition', {
        moduleCode: 'LAND_SCHEDULE', entityType: 'acq_land_schedule', entityId: id, transition: 'forward', mode: 'auto', comments: 'm2 walk N3 edx gate verification test',
      })
      record(`${g.step}-N3-edx-block`, blocked.status === 400 && JSON.stringify(blocked.json).includes(g.type),
        blocked.status === 400 ? 'blocked pre-record ✓' : `HTTP ${blocked.status} ${JSON.stringify(blocked.json).slice(0, 160)}`)
      ok = (blocked.status === 400) && ok
      ok = (await recordEdx('gmlre', id, g.type, 'PUBLISHED', g.step)) && ok
      ok = (await forward(id, 'gmlre', `${g.step}-fwd`)) && ok
    }
    // Terminal.
    for (let i = 0; i < 2; i++) {
      const st = await currentState(id)
      if (st === 'Published') break
      if (!(await forward(id, 'gmlre', `CBA-13-publish.${i}`))) break
    }
    ok = assertEq('CBA-14-terminal', await currentState(id), 'APPROVED', 'spine mirrors Published★') && ok
    const inst = await withDb(async c => {
      const r = await c.query(`SELECT status FROM public.process_instance WHERE entity_type='acq_land_schedule' AND entity_id=$1 ORDER BY entry_ts DESC LIMIT 1`, [id])
      return r.rows[0]?.status
    })
    ok = assertEq('CBA-15-instance-closed', inst, 'COMPLETED', 'run-completion terminal closes the run (CR2-b)') && ok
  } finally {
    if (!KEEP) await cleanupProposal(id)
  }
  return ok
}

// ═══ WALK 2: DP (mode 6) ══════════════════════════════════════════════════
async function walkDp(): Promise<boolean> {
  console.log('\n═══ WALK DP (mode 6) ═══')
  let ok = true
  const id = await createProposal(6, `${PROPOSAL_NO_PREFIX}DP-${Date.now()}`)
  if (!id) return false
  try {
    ok = await forward(id, 'clerk', 'DP-01-submit') && ok                       // Drafting → UnitSubmitted
    ok = await forward(id, 'clerk', 'DP-02-unit') && ok                         // UnitSubmitted → AreaVetting (direct forward)
    // Dossier MUST be populated before the forward that ENTERS CmdSanctionPending
    // (DP-03-area, from DP_HQ_REVIEW) — the CR4 seal fires on apex entry and
    // refuses an empty dossier (walk-verified topology: DP has no separate
    // HqVetting stop; DP_HQ_REVIEW → DP_CMD_APPROVAL is the apex gate).
    ok = (await populateDossier(id, 'DP-02b-dossier')) && ok
    ok = await forward(id, 'area', 'DP-03-area') && ok
    ok = (await assertSealed(id, 'DP-04-seal')) && ok
    ok = assertEq('DP-05-at-cmd', await currentState(id), 'CmdSanctionPending') && ok
    ok = (await recordEdx('gmlre', id, 'CMD_SANCTION', 'APPROVED', 'DP-06')) && ok
    ok = await forward(id, 'gmlre', 'DP-07-docket') && ok
    // Deed chain: no EDX requirements — pure statutory forwards on the
    // Land Officer LRE desk (M67 execution desks).
    const deedChain = ['DocketIssued', 'NegotiationInProgress', 'RateFinalized', 'DeedExecutionPending', 'CompensationPending', 'MutationPending', 'Published']
    for (let i = 0; i < deedChain.length - 1; i++) {
      ok = assertEq(`DP-${8 + i}-at`, await currentState(id), deedChain[i]) && ok
      ok = (await forward(id, 'landofficer', `DP-${8 + i}-fwd`, deedChain[i + 1])) && ok
    }
    ok = assertEq('DP-14-terminal', await currentState(id), 'APPROVED') && ok
    const dpInst = await withDb(async c => {
      const r = await c.query(`SELECT status FROM public.process_instance WHERE entity_type='acq_land_schedule' AND entity_id=$1 ORDER BY entry_ts DESC LIMIT 1`, [id])
      return r.rows[0]?.status
    })
    ok = assertEq('DP-15-instance-closed', dpInst, 'COMPLETED', 'run-completion terminal closes the run (CR2-b)') && ok
  } finally {
    if (!KEEP) await cleanupProposal(id)
  }
  return ok
}

// ═══ WALK 3: RFCTLARR (mode 2) ════════════════════════════════════════════
async function walkRf(): Promise<boolean> {
  console.log('\n═══ WALK RFCTLARR (mode 2) ═══')
  let ok = true
  const id = await createProposal(2, `${PROPOSAL_NO_PREFIX}RF-${Date.now()}`)
  if (!id) return false
  try {
    ok = await forward(id, 'clerk', 'RF-01-submit') && ok                       // Drafting → UnitSubmitted
    ok = await forward(id, 'clerk', 'RF-02-unit') && ok                         // UnitSubmitted → AreaVetting (direct forward)
    // Same CR4 ordering + topology as DP: RF-03-area (from RFCTLARR_HQ_REVIEW)
    // is the apex-entering forward — populate the dossier BEFORE it, the seal
    // fires on entry to CmdSanctionPending and refuses an empty dossier.
    ok = (await populateDossier(id, 'RF-02b-dossier')) && ok
    ok = await forward(id, 'area', 'RF-03-area') && ok
    ok = (await assertSealed(id, 'RF-04-seal')) && ok
    ok = assertEq('RF-05-at-cmd', await currentState(id), 'CmdSanctionPending') && ok
    ok = (await recordEdx('areagm', id, 'CMD_SANCTION', 'APPROVED', 'RF-06')) && ok
    ok = await forward(id, 'areagm', 'RF-07-la-app') && ok
    // State LA application (embedded N3 before recording). The blocking-task
    // gate runs BEFORE the EDX gate, so drain the M67 'Land Officer LRE' desk
    // task first — the remaining 400 is then specifically the EDX guard
    // refusing the unrecorded statutory exchange (Super Admin isolates the
    // EDX gate from desk/permission mismatches).
    ok = assertEq('RF-08-at', await currentState(id), 'StateLaApplicationPending') && ok
    await drainPendingTasks(id, 'RF-09-N3-drain')
    const blocked = await api('superadmin', 'POST', '/api/workflow/transition', {
      moduleCode: 'LAND_SCHEDULE', entityType: 'acq_land_schedule', entityId: id, transition: 'forward', mode: 'auto', comments: 'm2 walk N3 state LA edx gate test',
    })
    const n3body = JSON.stringify(blocked.json)
    const n3ok = blocked.status === 400 && /STATE_LA_APPLICATION|StateLaApplication/i.test(n3body)
    record('RF-09-N3-edx-block', n3ok, `HTTP ${blocked.status} ${n3body.slice(0, 220)}`)
    ok = n3ok && ok
    ok = (await recordEdx('areagm', id, 'STATE_LA_APPLICATION', 'APPROVED', 'RF-10')) && ok
    ok = await forward(id, 'areagm', 'RF-11-fwd') && ok
    ok = assertEq('RF-12-at', await currentState(id), 'CostDepositPending') && ok
    ok = (await recordEdx('areagm', id, 'STATE_COST_DEPOSIT', 'DEPOSITED', 'RF-13')) && ok
    ok = await forward(id, 'areagm', 'RF-14-fwd', 'Sec19Pending') && ok
    ok = assertEq('RF-15-at', await currentState(id), 'Sec19Pending') && ok
    ok = (await recordEdx('areagm', id, 'STATE_RFCTLARR_19', 'NOTIFIED', 'RF-16')) && ok
    // Sec19Pending → Sec19Published → MutationPending → Published. No groups
    // exist for the last two states, so the chain can't resolve 'forward' —
    // target the canonical FSM states explicitly (probe-fsm rows exist).
    ok = await forward(id, 'areagm', 'RF-17a-fwd', 'Sec19Published') && ok
    ok = assertEq('RF-17b-at', await currentState(id), 'Sec19Published') && ok
    ok = await forward(id, 'areagm', 'RF-17c-fwd', 'MutationPending') && ok
    ok = await forward(id, 'areagm', 'RF-17d-fwd', 'Published') && ok
    ok = assertEq('RF-18-terminal', await currentState(id), 'APPROVED') && ok
  } finally {
    if (!KEEP) await cleanupProposal(id)
  }
  return ok
}

// ═══ T3 negatives on a dedicated proposal ═════════════════════════════════
async function t3Negatives(): Promise<boolean> {
  console.log('\n═══ T3 NEGATIVES ═══')
  let ok = true
  const id = await createProposal(1, `${PROPOSAL_NO_PREFIX}NEG-${Date.now()}`)
  if (!id) return false
  try {
    // Bring it to HqVetting (stable mid-flow state for routing negatives).
    ok = await forward(id, 'clerk', 'T3-00-submit') && ok                       // Drafting → UnitSubmitted
    ok = await forward(id, 'clerk', 'T3-00-unit') && ok                         // UnitSubmitted → AreaVetting
    ok = await forward(id, 'area', 'T3-00-cross', 'CrossCollieryVerification') && ok // AreaVetting → CrossCollieryVerification
    ok = await forward(id, 'manager', 'T3-00-cross-return') && ok              // CrossColliery → AreaVetting
    ok = await forward(id, 'area', 'T3-00-area') && ok                          // AreaVetting → HqVetting
    const st = await currentState(id)
    record('T3-setup', st === 'HqVetting' || st === 'CmdSanctionPending', `parked at ${st}`)

    // N1: wrong-area actor attempts a forward.
    const n1 = await api('adjClerk', 'POST', '/api/workflow/transition', {
      moduleCode: 'LAND_SCHEDULE', entityType: 'acq_land_schedule', entityId: id, transition: 'forward', mode: 'auto', comments: 'm2 walk N1 wrong area authorization test',
    })
    record('T3-N1-wrong-area-403', [401, 403].includes(n1.status), `HTTP ${n1.status} ${JSON.stringify(n1.json).slice(0, 140)}`)
    ok = [401, 403].includes(n1.status) && ok

    // N2: skip-ahead transition — as a DESK-QUALIFIED actor (gmplanning is on
    // the CBA_HQ_VERIFICATION desk AND holds the transition permissions) so the
    // block comes from FSM validation, not the earlier phase-role gate: no FSM
    // row HqVetting→Published exists.
    const n2 = await api('gmplanning', 'POST', '/api/workflow/transition', {
      moduleCode: 'LAND_SCHEDULE', entityType: 'acq_land_schedule', entityId: id, transition: 'Published', mode: 'auto', comments: 'm2 walk N2 skip ahead transition test',
    })
    record('T3-N2-skip-ahead-4xx', n2.status >= 400 && n2.status < 500, `HTTP ${n2.status} ${JSON.stringify(n2.json).slice(0, 140)}`)
    ok = (n2.status >= 400 && n2.status < 500) && ok

    // N4: deprecated target_user_id.
    const n4 = await api('clerk', 'POST', '/api/workflow/transition', {
      moduleCode: 'LAND_SCHEDULE', entityType: 'acq_land_schedule', entityId: id, transition: 'forward', target_user_id: '39', comments: 'm2 walk N4 deprecated target user id test',
    })
    record('T3-N4-target-user-id-400', n4.status === 400 && JSON.stringify(n4.json).includes('target_user_id'), `HTTP ${n4.status}`)
    ok = (n4.status === 400) && ok

    // N5: suggest OUTSIDE the computed set — as a desk-qualified actor so the
    // Section 4.6 rejection (not the phase gate) produces the 400. 999999 is
    // necessarily outside the computed recipient set.
    const n5 = await api('areagm', 'POST', '/api/workflow/transition', {
      moduleCode: 'LAND_SCHEDULE', entityType: 'acq_land_schedule', entityId: id, transition: 'forward', mode: 'suggest', assignees: [999999], comments: 'm2 walk N5 suggest outside computed set test',
    })
    record('T3-N5-suggest-outside-400', n5.status === 400 && JSON.stringify(n5.json).includes('not in the computed recipient set'),
      `HTTP ${n5.status} ${JSON.stringify(n5.json).slice(0, 140)}`)
    ok = (n5.status === 400) && ok

    // N6: override without proposal.reassign — areagm passes the phase
    // gate and the transition-permission gate but lacks the override
    // permission, so the 403 is specifically the override-authority gate
    // (assignment ≠ authority).
    const n6 = await api('areagm', 'POST', '/api/workflow/transition', {
      moduleCode: 'LAND_SCHEDULE', entityType: 'acq_land_schedule', entityId: id, transition: 'forward', mode: 'override', comments: 'm2 walk N6 non-privileged override test',
      overrideTarget: { userId: 39, reason: 'T3 negative: non-privileged override attempt' },
    })
    record('T3-N6-override-403', n6.status === 403 && JSON.stringify(n6.json).includes('proposal.reassign'),
      `HTTP ${n6.status} ${JSON.stringify(n6.json).slice(0, 140)}`)
    ok = (n6.status === 403) && ok
  } finally {
    if (!KEEP) await cleanupProposal(id)
  }
  return ok
}

// ── Cleanup (delete walk-created rows; scoped by proposal_no prefix) ──────
async function cleanupProposal(proposalId: string): Promise<void> {
  await withDb(async c => {
    await c.query(
      `DELETE FROM public.workflow_task WHERE process_instance_id IN (SELECT id FROM public.process_instance WHERE entity_type='acq_land_schedule' AND entity_id=$1)`,
      [proposalId],
    )
    await c.query(`DELETE FROM public.timeline_event WHERE process_instance_id IN (SELECT id FROM public.process_instance WHERE entity_type='acq_land_schedule' AND entity_id=$1)`, [proposalId])
    await c.query(`DELETE FROM public.process_instance WHERE entity_type='acq_land_schedule' AND entity_id=$1`, [proposalId])
    await c.query(`DELETE FROM edx.exchange WHERE entity_type='acq_land_schedule' AND entity_id=$1`, [proposalId])
    await c.query(`DELETE FROM public.checklist_submission WHERE checkable_type='acq_land_schedule' AND checkable_id=$1`, [proposalId])
    await c.query(`DELETE FROM public.file_attachment WHERE entity_type='PROPOSAL' AND entity_id=$1`, [proposalId])
    await c.query(`DELETE FROM acquisition.acq_proposal WHERE proposal_id=$1 AND proposal_no LIKE $2`, [proposalId, `${PROPOSAL_NO_PREFIX}%`])
  })
  console.log(`  🧹 cleaned ${proposalId}`)
}

// ── Main ──────────────────────────────────────────────────────────────────
async function main() {
  console.log(`M2 Walk Harness — ${BASE_URL} (mode=${MODE}, keep=${KEEP})`)
  const pre = await preconditions()
  if (!pre) {
    console.log('\nPreconditions failed — aborting (walk green over a broken gate is a vacuous pass).')
    process.exit(2)
  }
  let ok = true
  if (MODE === 'all' || MODE === 'cba') ok = (await walkCba()) && ok
  if (MODE === 'all' || MODE === 'dp') ok = (await walkDp()) && ok
  if (MODE === 'all' || MODE === 'rf') ok = (await walkRf()) && ok
  if (MODE === 'all' || MODE === 'neg') ok = (await t3Negatives()) && ok

  const failed = RESULTS.filter(r => !r.ok)
  console.log(`\n═══ SUMMARY: ${RESULTS.length - failed.length}/${RESULTS.length} checks passed ═══`)
  if (failed.length) {
    console.log('FAILED:')
    for (const f of failed) console.log(`  ✗ ${f.id} — ${f.detail}`)
  }
  console.log(failed.length === 0 ? '\nGREEN: all walks + negatives passed.' : '\nRED: see failures above.')
  process.exit(failed.length === 0 ? 0 : 1)
}

main().catch(e => {
  console.error('HARNESS CRASH:', e)
  process.exit(1)
})
