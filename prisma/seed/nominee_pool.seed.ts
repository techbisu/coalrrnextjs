import type { PrismaClient } from '@/lib/generated/prisma/client'
import { randomUUID } from 'crypto'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'
import { CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'

export async function seedNomineePool(db: PrismaClient) {
  console.log('🌱 Seeding Nominee Portal Demo Data (Landowner + Nominee Personas)...')

  const nowEpoch = BigInt(Math.floor(Date.now() / 1000))
  const nowDate = new Date()

  // ───────────────────────────────────────────────────────────────────────────
  // 1. Resolve Project, Owner, Proposal & Share Registers
  // ───────────────────────────────────────────────────────────────────────────
  const project = await db.project.findFirst()
  const projCd = project?.projCd || '19410141030001'

  const proposal = await db.acq_proposal.findFirst()
  const proposalId = proposal?.proposal_id || '235d4791-928f-4cc7-a3f7-9100096013dc'

  const rameshOwnerId = 'b1010001-0000-4000-8000-000000000001'
  const savitriOwnerId = 'b1010001-0000-4000-8000-000000000002'
  const kamalOwnerId = 'b1010001-0000-4000-8000-000000000017'
  const nirmalOwnerId = 'b1010001-0000-4000-8000-000000000008'

  // Ensure Landowners exist in master.land_owner
  await db.land_owner.upsert({
    where: { owner_id: rameshOwnerId },
    update: { full_name: 'Ramesh Kumar Sahoo', pan_last4: '0970' },
    create: {
      owner_id: rameshOwnerId,
      full_name: 'Ramesh Kumar Sahoo',
      pan_hash: 'f77aefb7e3454c1d9b26ed8491b9239b133ecc66d0d69d7b107cad82d87dabef',
      pan_last4: '0970',
      owner_type: 'PERSON',
      owner_code: 'OWN-4101-0001',
      entry_by: 'system',
    },
  })

  // ───────────────────────────────────────────────────────────────────────────
  // 2. Seed 3 Dedicated Citizen Accounts for Persona Testing
  // ───────────────────────────────────────────────────────────────────────────
  // A. Landowner Persona: Ramesh Kumar Sahoo (Mobile: 9876543210, PAN: ABCDE0970K)
  const rameshPanHash = 'f77aefb7e3454c1d9b26ed8491b9239b133ecc66d0d69d7b107cad82d87dabef'
  await db.account.upsert({
    where: { pan_hash: rameshPanHash },
    update: {
      owner_id: rameshOwnerId,
      full_name: 'Ramesh Kumar Sahoo',
      kyc_status: 'VERIFIED',
      status: 'ACTIVE',
      mobile_number_enc: IdentityCryptoService.encrypt('9876543210'),
      pan_number_enc: IdentityCryptoService.encrypt('ABCDE0970K'),
      father_husband_name: 'Late Dinabandhu Sahoo',
      date_of_birth: '1975-06-15',
      gender: 'MALE',
    },
    create: {
      id: randomUUID(),
      owner_id: rameshOwnerId,
      pan_hash: rameshPanHash,
      full_name: 'Ramesh Kumar Sahoo',
      kyc_status: 'VERIFIED',
      status: 'ACTIVE',
      mobile_number_enc: IdentityCryptoService.encrypt('9876543210'),
      pan_number_enc: IdentityCryptoService.encrypt('ABCDE0970K'),
      father_husband_name: 'Late Dinabandhu Sahoo',
      date_of_birth: '1975-06-15',
      gender: 'MALE',
      entry_ts: nowEpoch,
    },
  })

  // B. Candidate 1 (Ready to Apply): Amit Kumar Sharma (Mobile: 9876543212, PAN: ABCDE1234F)
  // Reached >= 2.0000 acres, unlocks "Start Form-V & VI" wizard + Document Center!
  const amitPan = 'ABCDE1234F'
  const amitPanHash = IdentityCryptoService.hashPAN(amitPan)!
  await db.account.upsert({
    where: { pan_hash: amitPanHash },
    update: {
      full_name: 'Amit Kumar Sharma',
      kyc_status: 'VERIFIED',
      status: 'ACTIVE',
      mobile_number_enc: IdentityCryptoService.encrypt('9876543212'),
      pan_number_enc: IdentityCryptoService.encrypt(amitPan),
      father_husband_name: 'Kamal Das',
      date_of_birth: '1998-04-12',
      gender: 'MALE',
    },
    create: {
      id: randomUUID(),
      full_name: 'Amit Kumar Sharma',
      pan_hash: amitPanHash,
      kyc_status: 'VERIFIED',
      status: 'ACTIVE',
      mobile_number_enc: IdentityCryptoService.encrypt('9876543212'),
      pan_number_enc: IdentityCryptoService.encrypt(amitPan),
      father_husband_name: 'Kamal Das',
      date_of_birth: '1998-04-12',
      gender: 'MALE',
      entry_ts: nowEpoch,
    },
  })

  // C. Candidate 2 (Appointed): Rajesh Sahoo (Mobile: 9876543211, PAN: ABCDE1122F)
  // Already has an appointed application EMP/19410141030001/0001
  const rajeshPanHash = 'c2b3d4e5f60718293a4b5c6d7e8f901a2b3c4d5e6f708192a3b4c5d6e7f11122'
  await db.account.upsert({
    where: { pan_hash: rajeshPanHash },
    update: {
      full_name: 'Rajesh Sahoo',
      kyc_status: 'VERIFIED',
      status: 'ACTIVE',
      mobile_number_enc: IdentityCryptoService.encrypt('9876543211'),
      pan_number_enc: IdentityCryptoService.encrypt('ABCDE1122F'),
      father_husband_name: 'Ramesh Kumar Sahoo',
      date_of_birth: '2000-05-15',
      gender: 'MALE',
    },
    create: {
      id: randomUUID(),
      full_name: 'Rajesh Sahoo',
      pan_hash: rajeshPanHash,
      kyc_status: 'VERIFIED',
      status: 'ACTIVE',
      mobile_number_enc: IdentityCryptoService.encrypt('9876543211'),
      pan_number_enc: IdentityCryptoService.encrypt('ABCDE1122F'),
      father_husband_name: 'Ramesh Kumar Sahoo',
      date_of_birth: '2000-05-15',
      gender: 'MALE',
      entry_ts: nowEpoch,
    },
  })

  // ───────────────────────────────────────────────────────────────────────────
  // 3. Ensure PAF Family Roster Contains Candidate Bio-Data for Auto-fill
  // ───────────────────────────────────────────────────────────────────────────
  const pafId = '4101847293051640'
  const pafFamily = await db.paf_family.findFirst({ where: { paf_id: pafId } })
  if (pafFamily) {
    // Add Amit Kumar Sharma to PAF family member roster so Step 1 auto-fills bio-data
    await db.paf_family_member.upsert({
      where: {
        paf_id_member_name_relation: {
          paf_id: pafId,
          member_name: 'Amit Kumar Sharma',
          relation: 'SON',
        },
      },
      update: {
        age: 26,
        gender: 'M',
        pan_hash: amitPanHash,
        pan_last4: '1234',
        aadhaar_last4: '4321',
        is_dependent: true,
      },
      create: {
        member_id: `MEM/${pafId}/04`,
        paf_id: pafId,
        member_name: 'Amit Kumar Sharma',
        relation: 'SON',
        age: 26,
        gender: 'M',
        pan_hash: amitPanHash,
        pan_last4: '1234',
        aadhaar_last4: '4321',
        is_dependent: true,
        entry_by: 'system',
        entry_ts: nowEpoch,
      },
    })
  }

  // ───────────────────────────────────────────────────────────────────────────
  // 4. File Attachment Artifact for Signed Form-A
  // ───────────────────────────────────────────────────────────────────────────
  const fileId = 'DEMO-DOC-FORM-A-SIGNED-001'
  await db.file_record.upsert({
    where: { file_id: fileId },
    update: { original_name: 'Form_A_Nomination_Signed_Physical.pdf', updt_ts: nowDate },
    create: {
      file_id: fileId,
      original_name: 'Form_A_Nomination_Signed_Physical.pdf',
      owner_id: rameshOwnerId,
      tags: 'NOMINEE_POOL,FORM_A,SIGNED',
      entry_ts: nowDate,
      updt_ts: nowDate,
      entry_by: 'system',
      is_active: true,
    },
  })

  await db.file_version.upsert({
    where: { file_version_id: 'VER-DEMO-FORM-A-001' },
    update: { size_bytes: BigInt(245760), updt_ts: nowDate },
    create: {
      file_version_id: 'VER-DEMO-FORM-A-001',
      file_id: fileId,
      version_number: 1,
      storage_provider: 'local',
      storage_path: 'uploads/nomination/Form_A_Signed_Demo.pdf',
      mime_type: 'application/pdf',
      extension: 'pdf',
      size_bytes: BigInt(245760),
      entry_by: 'system',
      entry_ts: nowDate,
      updt_ts: nowDate,
    },
  })

  // ───────────────────────────────────────────────────────────────────────────
  // 5. Seed Candidate 1 Nominee Pool (Ready to Apply: >= 2.0000 Acres)
  // ───────────────────────────────────────────────────────────────────────────
  const readyPoolId = 'e1010001-0000-4000-8000-000000000002'
  await db.employment_nominee_pool.upsert({
    where: { pool_id: readyPoolId },
    update: {
      nominee_name: 'Amit Kumar Sharma',
      nominee_pan_hash: amitPanHash,
      nominee_pan_last4: '1234',
      proj_cd: projCd,
      pooled_acreage: 2.1000,
      status: 'THRESHOLD_MET',
      threshold_met: true,
      apply_button_unlocked: true,
      relationship_with_landloser: 'SON',
      owner_id: kamalOwnerId,
      updt_ts: nowEpoch,
      threshold_met_ts: nowEpoch,
    },
    create: {
      pool_id: readyPoolId,
      nominee_name: 'Amit Kumar Sharma',
      nominee_pan_hash: amitPanHash,
      nominee_pan_last4: '1234',
      proj_cd: projCd,
      pooled_acreage: 2.1000,
      status: 'THRESHOLD_MET',
      threshold_met: true,
      apply_button_unlocked: true,
      relationship_with_landloser: 'SON',
      owner_id: kamalOwnerId,
      entry_by: 'system',
      entry_ts: nowEpoch,
      updt_ts: nowEpoch,
      threshold_met_ts: nowEpoch,
    },
  })

  // Link Signed Form-A to the ready pool in public.file_attachment
  await db.file_attachment.upsert({
    where: {
      file_id_entity_type_entity_id: {
        file_id: fileId,
        entity_type: CHECKABLE_ENTITY_TYPES.NOMINEE_POOL,
        entity_id: readyPoolId,
      },
    },
    update: {
      module: 'NOMINEE_POOL',
      updt_ts: nowDate,
    },
    create: {
      file_attachment_id: 'att-form-a-ready-pool-001',
      file_id: fileId,
      entity_type: CHECKABLE_ENTITY_TYPES.NOMINEE_POOL,
      entity_id: readyPoolId,
      module: 'NOMINEE_POOL',
      attached_by: 'system',
      entry_ts: nowDate,
      updt_ts: nowDate,
      entry_by: 'system',
    },
  })

  // Add distinct contributions from Plot 212 (Kamal Das, 1.1000 ac) and Plot 205 (Nirmal Chandra Mondal, 1.0000 ac)
  const shareKamal = await db.share_register.findFirst({ where: { share_reg_id: 'SR-235D-4101-212' } })
  const shareNirmal = await db.share_register.findFirst({ where: { share_reg_id: 'SR-235D-4101-205' } })

  if (shareKamal) {
    const existingKamalContrib = await db.employment_nominee_pool_contribution.findFirst({
      where: {
        pool_id: readyPoolId,
        share_reg_id: shareKamal.share_reg_id,
      },
    })
    if (existingKamalContrib) {
      await db.employment_nominee_pool_contribution.update({
        where: { id: existingKamalContrib.id },
        data: {
          share_acres: 1.1000,
          status: 'ACTIVE',
          revoked_reason: null,
          revoked_at: null,
          xor_checked: true,
          updt_by: 'system',
          updt_ts: nowEpoch,
        },
      })
    } else {
      await db.employment_nominee_pool_contribution.create({
        data: {
          id: 'e1010002-0000-4000-8000-000000000003',
          pool_id: readyPoolId,
          share_reg_id: shareKamal.share_reg_id,
          form_i_claim_id: shareKamal.claim_id,
          owner_id: kamalOwnerId,
          plot_id: shareKamal.plot_id?.toString() ?? '115',
          share_acres: 1.1000,
          status: 'ACTIVE',
          nomination_source: 'PORTAL',
          xor_checked: true,
          form_i_claim_plot_id: 'CLM-PLOT-4101-0212',
          entry_by: 'system',
          entry_ts: nowEpoch,
          updt_ts: nowEpoch,
        },
      })
    }
  }

  if (shareNirmal) {
    const existingNirmalContrib = await db.employment_nominee_pool_contribution.findFirst({
      where: {
        pool_id: readyPoolId,
        share_reg_id: shareNirmal.share_reg_id,
      },
    })
    if (existingNirmalContrib) {
      await db.employment_nominee_pool_contribution.update({
        where: { id: existingNirmalContrib.id },
        data: {
          share_acres: 1.0000,
          status: 'ACTIVE',
          revoked_reason: null,
          revoked_at: null,
          xor_checked: true,
          updt_by: 'system',
          updt_ts: nowEpoch,
        },
      })
    } else {
      await db.employment_nominee_pool_contribution.create({
        data: {
          id: 'e1010002-0000-4000-8000-000000000004',
          pool_id: readyPoolId,
          share_reg_id: shareNirmal.share_reg_id,
          form_i_claim_id: shareNirmal.claim_id,
          owner_id: nirmalOwnerId,
          plot_id: shareNirmal.plot_id?.toString() ?? '46',
          share_acres: 1.0000,
          status: 'ACTIVE',
          nomination_source: 'PORTAL',
          xor_checked: true,
          form_i_claim_plot_id: 'CLM-PLOT-4101-0205',
          entry_by: 'system',
          entry_ts: nowEpoch,
          updt_ts: nowEpoch,
        },
      })
    }
  }

  // ───────────────────────────────────────────────────────────────────────────
  // 6. Link Signed Form-A to Candidate 2 (Rajesh Sahoo - Appointed Pool)
  // ───────────────────────────────────────────────────────────────────────────
  const appointedPoolId = 'e1010001-0000-4000-8000-000000000001'
  await db.file_attachment.upsert({
    where: {
      file_id_entity_type_entity_id: {
        file_id: fileId,
        entity_type: CHECKABLE_ENTITY_TYPES.NOMINEE_POOL,
        entity_id: appointedPoolId,
      },
    },
    update: {
      module: 'NOMINEE_POOL',
      updt_ts: nowDate,
    },
    create: {
      file_attachment_id: 'att-form-a-appointed-pool-001',
      file_id: fileId,
      entity_type: CHECKABLE_ENTITY_TYPES.NOMINEE_POOL,
      entity_id: appointedPoolId,
      module: 'NOMINEE_POOL',
      attached_by: 'system',
      entry_ts: nowDate,
      updt_ts: nowDate,
      entry_by: 'system',
    },
  })

  console.log('✅ Nominee Portal Demo Data Seeded Successfully:')
  console.log('   1. Ready Candidate: Amit Kumar Sharma (Mobile: 9876543212, PAN: ABCDE1234F)')
  console.log('   2. Appointed Candidate: Rajesh Sahoo (Mobile: 9876543211, PAN: ABCDE1122F)')
  console.log('   3. Landowner / PAF Head: Ramesh Kumar Sahoo (Mobile: 9876543210, PAN: ABCDE0970K)')
}
