import { nowEpoch } from '@/shared/utils/epoch';
import type { PrismaClient } from '@/lib/generated/prisma/client'
import { PanNumber } from '../../src/domain/value-objects/PanNumber'
import { PafId } from '../../src/domain/value-objects/PafId'

export async function seedPafFamily(db: PrismaClient) {
  console.log('🌱 Seeding paf_family records...')

  const proposals = await db.acq_proposal.findMany({
    select: { proposal_id: true, proj_cd: true },
    take: 5,
  })

  if (proposals.length === 0) return

  const primaryProposal = proposals[0]

  // 1. Remap any legacy zero-UUID records to active proposal
  await db.$executeRaw`
    UPDATE paf.paf_family
    SET proposal_id = ${primaryProposal.proposal_id}::uuid,
        proj_cd = ${primaryProposal.proj_cd}
    WHERE proposal_id = '00000000-0000-0000-0000-000000000000'::uuid
  `

  // 2. Ensure initial sample records exist under active proposal
  const sampleFamilies = [
    { name: 'Ramesh Kumar Sahoo', pan: 'BKCPN8970K', category: 'LANDOWNER', sc_st_obc: 'GENERAL', dep: null },
    { name: 'Sita Devi Mohanty', pan: 'ABCPN1234F', category: 'SHARECROPPER', sc_st_obc: 'OBC', dep: 3 },
    { name: 'Bhagirathi Behera', pan: 'XYZPN5678G', category: 'TENANT', sc_st_obc: 'SC', dep: 3 },
    { name: 'Anjali Pradhan', pan: 'KLMPN4321P', category: 'AGRILABOUR', sc_st_obc: 'ST', dep: 3 },
  ]

  for (let i = 0; i < sampleFamilies.length; i++) {
    const fam = sampleFamilies[i]
    const panResult = PanNumber.create(fam.pan)
    if (panResult.isFailure) continue
    const { pan_hash, pan_last4 } = panResult.value.toStorable()

    const existing = await db.paf_family.findFirst({
      where: { proposal_id: primaryProposal.proposal_id, pan_hash },
    })

    if (!existing) {
      const pafId = PafId.generate('4101')
      await db.paf_family.create({
        data: {
          paf_id: pafId,
          proposal_id: primaryProposal.proposal_id,
          proj_cd: primaryProposal.proj_cd,
          family_head_name: fam.name,
          pan_hash,
          pan_last4,
          pan_verified: false,
          category: fam.category,
          dependency_years: fam.dep,
          sc_st_obc: fam.sc_st_obc,
          census_state: 'INTAKE',
          source: 'SEED',
          entry_by: 'system',
          entry_ts: nowEpoch(),
        },
      })
    }
  }

  console.log('✅ Seeded paf_family records linked to proposal', primaryProposal.proposal_id)
}
