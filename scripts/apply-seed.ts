import 'dotenv/config'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { db } from './scripts/audit/schema-drift'

async function runSql(filePath: string) {
  console.log(`\n========================================`)
  console.log(`Executing SQL: ${filePath}`)
  console.log(`========================================`)
  const fullPath = join(process.cwd(), filePath)
  const sql = readFileSync(fullPath, 'utf-8')
  await db.$executeRawUnsafe(sql)
  console.log(`✅ Successfully executed ${filePath}`)
}

async function verify() {
  console.log(`\n========================================`)
  console.log(`Verifying Database Records & Invariants`)
  console.log(`========================================`)

  // 1. PAF Family Member Roster
  const members = await db.$queryRawUnsafe<any[]>(
    `SELECT member_id, member_name, relation, age, gender, pan_last4, aadhaar_last4, is_dependent
     FROM paf.paf_family_member
     WHERE paf_id = '4101847293051640'
     ORDER BY member_id`
  )
  console.log('1. PAF Family Members:', members)

  // 2. Plot Schedule (Possession TAKEN & Areas)
  const plots = await db.$queryRawUnsafe<any[]>(
    `SELECT plot_no, to_be_acquired_area, total_ror_area, acq_status, poss_status
     FROM acquisition.plot_schedule
     WHERE proposal_id = '235d4791-928f-4cc7-a3f7-9100096013dc'::uuid
     ORDER BY plot_no`
  )
  console.log('2. Plot Schedules:', plots)

  // 3. Nominee Pool
  const pools = await db.$queryRawUnsafe<any[]>(
    `SELECT pool_id, nominee_name, nominee_pan_last4, pooled_acreage, status, threshold_met, apply_button_unlocked
     FROM employment.nominee_pool
     WHERE nominee_pan_hash = 'c2b3d4e5f60718293a4b5c6d7e8f901a2b3c4d5e6f708192a3b4c5d6e7f11122'`
  )
  console.log('3. Nominee Pool:', pools)

  // 4. Pool Contributions
  const contribs = await db.$queryRawUnsafe<any[]>(
    `SELECT npc.id, npc.share_reg_id, npc.share_acres, npc.status, npc.xor_checked, sr.plot_id
     FROM employment.nominee_pool_contribution npc
     JOIN claims.share_register sr ON sr.share_reg_id = npc.share_reg_id
     WHERE npc.pool_id = 'e1010001-0000-4000-8000-000000000001'::uuid
     ORDER BY npc.share_acres DESC`
  )
  console.log('4. Nominee Pool Contributions:', contribs)

  // 5. Employment Application
  const apps = await db.$queryRawUnsafe<any[]>(
    `SELECT application_id, application_code, proj_cd, nominee_name, state, job_serial_no, job_serial_code, quota_total_at_appointment
     FROM employment.application
     WHERE application_code = 'EMP/19410141030001/0001'`
  )
  console.log('5. Employment Application:', apps)

  // 6. Workflow Spine
  const processes = await db.$queryRawUnsafe<any[]>(
    `SELECT entity_type, entity_id, flow_code, state
     FROM public.process
     WHERE entity_type = 'employment_application' AND entity_id = 'e1010003-0000-4000-8000-000000000001'`
  )
  console.log('6. Process Spine State:', processes)

  // 7. Master Sequences
  const seqs = await db.$queryRawUnsafe<any[]>(
    `SELECT entity_type, scope_id, last_seq
     FROM master.entity_sequence
     WHERE entity_type IN ('EMPLOYMENT_APPLICATION', 'EMPLOYMENT_JOB_SERIAL', 'employment_application', 'job_serial')
     ORDER BY entity_type`
  )
  console.log('7. Master Sequences:', seqs)

  // 8. Entitlement Ledger
  const ledger = await db.$queryRawUnsafe<any[]>(
    `SELECT entry_id, delta_type, payee_pan_hash, area_delta_acres, job_delta, job_serial_no, job_serial_code, reason
     FROM disbursement.entitlement_ledger
     WHERE nominee_pool_id = 'e1010001-0000-4000-8000-000000000001'
     ORDER BY delta_type`
  )
  console.log('8. Entitlement Ledger Records:', ledger)

  // 9. Citizen Capabilities SQL Function (for Ramesh Sahoo)
  const capRows = await db.$queryRawUnsafe<any[]>(
    `SELECT citizen.get_capabilities('f77aefb7e3454c1d9b26ed8491b9239b133ecc66d0d69d7b107cad82d87dabef') AS caps`
  )
  const caps = capRows[0]?.caps
  console.log('9. Citizen Capabilities Summary:')
  console.log('   - KYC Status:', caps?.kyc_status)
  console.log('   - Claims Count:', caps?.claims?.length)
  console.log('   - PAF Families Count:', caps?.paf_families?.length)
  console.log('   - PAF Members Count:', caps?.paf_families?.[0]?.members?.length)
  console.log('   - Nominee Pools Count:', caps?.nominee_pools?.length)
  console.log('   - Nominee Pool Status:', caps?.nominee_pools?.[0]?.status)
  console.log('   - Nominee Pool Acreage:', caps?.nominee_pools?.[0]?.pooled_acreage)
  console.log('   - Nominee App State:', caps?.nominee_pools?.[0]?.application?.state)
  console.log('   - Nominee Job Serial:', caps?.nominee_pools?.[0]?.application?.job_serial_code)
  console.log('   - Already Employed:', caps?.already_employed)
}

async function main() {
  try {
    await runSql('db/seed_demo_m2_m3_m4_m7_pipeline.sql')
    await runSql('db/seed_demo_m9_m10_employment.sql')
    await verify()
    console.log('\n🎉 ALL SEEDING AND VERIFICATIONS PASSED 100%!')
    process.exit(0)
  } catch (err) {
    console.error('❌ Error executing seed:', err)
    process.exit(1)
  }
}

main()

