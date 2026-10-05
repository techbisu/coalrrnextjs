/** Probe: bare-403 isolation for GM LRE on the transition route. */
import fs from 'fs'

const BASE_URL = 'http://localhost:3000'

async function login(email: string): Promise<string> {
  const l = await (await fetch(`${BASE_URL}/api/auth/login`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ portal: 'ecl', email, password: 'demo1234' }),
  })).json()
  const v = await fetch(`${BASE_URL}/api/auth/verify-otp`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ sessionId: l.sessionId, otp: l.devOtp }),
  })
  return (v.headers.getSetCookie?.() ?? []).find(c => c.startsWith('coalrr_session='))?.split(';')[0] ?? ''
}

async function main() {
  const cookie = await login('gm.lre@coalrr.gov.in')
  console.log('cookie ok:', !!cookie)

  // 1. Bogus entity: authorization runs before entity resolution.
  const bogus = await fetch(`${BASE_URL}/api/workflow/transition`, {
    method: 'POST', headers: { 'content-type': 'application/json', cookie },
    body: JSON.stringify({ moduleCode: 'LAND_SCHEDULE', entityType: 'acq_land_schedule', entityId: '00000000-0000-0000-0000-000000000000', transition: 'forward', mode: 'auto' }),
  })
  console.log('bogus-entity:', bogus.status, JSON.stringify(await bogus.json()).slice(0, 160))

  // 2. DocketIssued-state forward shape against bogus entity (explicit target).
  const explicit = await fetch(`${BASE_URL}/api/workflow/transition`, {
    method: 'POST', headers: { 'content-type': 'application/json', cookie },
    body: JSON.stringify({ moduleCode: 'LAND_SCHEDULE', entityType: 'acq_land_schedule', entityId: '00000000-0000-0000-0000-000000000000', transition: 'NegotiationInProgress', mode: 'auto' }),
  })
  console.log('explicit-target:', explicit.status, JSON.stringify(await explicit.json()).slice(0, 160))
  void fs
}

main().catch(e => { console.error('FAIL:', e.message); process.exit(1) })
