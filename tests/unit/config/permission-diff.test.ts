/**
 * Permission-Diff Guard (M2 readiness mission, CR1 walk gate)
 *
 * The enforcement/grant coupling invariant: every workflow transition's
 * required_permission (a) resolves to a seeded permission AND (b) is held by
 * at least one role. A green walk over an unenforced or ungranted gate is the
 * vacuous-pass class — the T2 walk suite refuses to start unless this guard
 * is green.
 *
 * Also asserts the M58 terminal-gate migration outcome:
 *   - AdministrativeApproval is_terminal=true on exactly the 3 machines
 *     (RED until the user executes the rewritten M58 — intended coupling)
 *   - zero 'AdministrativeApproved' rows exist (naming clause CR2-c)
 * and the M60 group-chain alignment (Board = side-loop, no dangling refs).
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '@/lib/generated/prisma/client'
import { readFileSync, existsSync } from 'node:fs'

function getLiveDbUrl(): string | null {
  try {
    if (existsSync('.env')) {
      const content = readFileSync('.env', 'utf8')
      const match = content.match(/^DATABASE_URL=["']?([^"'\r\n]+)["']?/m)
      if (match && !match[1].startsWith('postgresql://test:')) {
        return match[1]
      }
    }
  } catch {}
  if (process.env.DATABASE_URL && !process.env.DATABASE_URL.startsWith('postgresql://test:')) {
    return process.env.DATABASE_URL
  }
  return null
}

const liveDbUrl = getLiveDbUrl()
const hasLiveDb = !!liveDbUrl

describe.skipIf(!hasLiveDb)('Permission-Diff Guard (CR1 walk gate)', () => {
  let db: PrismaClient

  beforeAll(() => {
    const adapter = new PrismaPg({ connectionString: liveDbUrl! })
    db = new PrismaClient({ adapter })
  })

  afterAll(async () => {
    if (db) await db.$disconnect()
  })

  it('every workflow_transitions.required_permission resolves to a seeded permission (BR-26 clause 2)', async () => {
    const dangling = await db.$queryRawUnsafe<Array<{ required_permission: string; n: number }>>(`
      SELECT wt.required_permission, COUNT(*)::int AS n
        FROM public.workflow_transitions wt
       WHERE wt.required_permission IS NOT NULL
         AND wt.required_permission NOT IN (SELECT name FROM public.permission)
       GROUP BY wt.required_permission`)
    expect(dangling).toEqual([])
  })

  it('every transition permission is held by at least one role (grant matrix, CR1)', async () => {
    const ungranted = await db.$queryRawUnsafe<Array<{ required_permission: string }>>(`
      SELECT DISTINCT wt.required_permission
        FROM public.workflow_transitions wt
       WHERE wt.required_permission IS NOT NULL
         AND NOT EXISTS (
           SELECT 1 FROM public.role_has_permission rhp
           JOIN public.permission p ON p.permission_id = rhp.permission_id
          WHERE p.name = wt.required_permission
         )`)
    expect(ungranted.map(r => r.required_permission)).toEqual([])
  })

  it('M58: AdministrativeApproval is terminal on exactly CBA, DP, RFCTLARR (RED until M58 executed — CR1 coupling)', async () => {
    const rows = await db.$queryRawUnsafe<Array<{ workflow_code: string; state_code: string; is_terminal: boolean }>>(`
      SELECT workflow_code, state_code, is_terminal
        FROM public.workflow_states
       WHERE state_code = 'AdministrativeApproval'`)
    const terminalMachines = rows.filter(r => r.is_terminal).map(r => r.workflow_code).sort()
    expect(terminalMachines).toEqual([
      'LAND_SCHEDULE_CBA',
      'LAND_SCHEDULE_DP',
      'LAND_SCHEDULE_RFCTLARR',
    ])
  })

  it('M58 naming clause (CR2-c): zero AdministrativeApproved rows anywhere', async () => {
    const rows = await db.$queryRawUnsafe<Array<{ n: number }>>(`
      SELECT COUNT(*)::int AS n FROM public.workflow_states WHERE state_code = 'AdministrativeApproved'`)
    expect(rows[0].n).toBe(0)
  })

  it('M60: proposal.reassign is held by Super Administrator ONLY (BR-15 asymmetry)', async () => {
    const holders = await db.$queryRawUnsafe<Array<{ name: string }>>(`
      SELECT r.name FROM public.role_has_permission rhp
        JOIN public.permission p ON p.permission_id = rhp.permission_id
        JOIN public.role r ON r.role_id = rhp.role_id
       WHERE p.name = 'proposal.reassign'`)
    expect(holders.map(h => h.name).sort()).toEqual(['Super Administrator'])
  })

  it('M60: zero dangling required_for_transition references on active LAND_SCHEDULE groups', async () => {
    const dangling = await db.$queryRawUnsafe<Array<{ group_code: string; required_for_transition: string }>>(`
      SELECT g.group_code, g.required_for_transition
        FROM public.process_step_group g
       WHERE g.process_code = 'LAND_SCHEDULE' AND g.is_active = true
         AND NOT EXISTS (
           SELECT 1 FROM public.process_step_group g2
            WHERE g2.process_code = g.process_code
              AND g2.group_code = g.required_for_transition
              AND g2.is_active = true
         )
         AND NOT EXISTS (
           SELECT 1 FROM public.workflow_states ws
            WHERE ws.workflow_code LIKE 'LAND_SCHEDULE%'
              AND ws.state_code = g.required_for_transition
              AND ws.is_active = true
         )`)
    expect(dangling).toEqual([])
  })

  it('M60: CBA linear chain does NOT route through the Board side-loop', async () => {
    const mislinked = await db.$queryRawUnsafe<Array<{ n: number }>>(`
      SELECT COUNT(*)::int AS n FROM public.process_step_group
       WHERE group_code = 'CBA_AREA_VERIFICATION' AND required_for_transition = 'CBA_BOARD_ESCALATION'`)
    expect(mislinked[0].n).toBe(0)
  })

  it('enforcement present in code: engine + route call the permission gate (CR1 grep-verified assertion)', async () => {
    const engine = readFileSync('src/core/workflow/TaskWorkflowEngine.ts', 'utf8')
    const route = readFileSync('src/app/api/workflow/transition/route.ts', 'utf8')
    expect(engine).toContain('resolveActorPermissionNames')
    expect(engine).toContain('required_permission')
    expect(route).toContain('hasPermission(auth.user')
  })
})
