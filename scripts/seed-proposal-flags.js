/**
 * Seed script: backfill has_forest_land and has_tenancy_land entity_flags
 * on existing proposals based on their rate_*_land fields.
 *
 * Run: node scripts/seed-proposal-flags.js
 */
const { PrismaClient } = require('@prisma/client');
const db = new PrismaClient();

const ENTITY_TYPE = 'acq_land_schedule';

async function main() {
  const proposals = await db.acq_proposal.findMany({
    select: {
      proposal_id: true,
      proposal_no: true,
      rate_forest_land: true,
      rate_tenancy_land_with_emp: true,
      rate_tenancy_land_no_emp: true,
      rate_govt_land: true,
    },
  });

  console.log(`Found ${proposals.length} proposals to check\n`);

  let updated = 0;

  for (const p of proposals) {
    const flagsToSet = [];

    // Derive has_forest_land from rate_forest_land
    const hasForest = Number(p.rate_forest_land || 0) > 0;
    // Derive has_tenancy_land from either tenancy rate field
    const hasTenancy =
      Number(p.rate_tenancy_land_with_emp || 0) > 0 ||
      Number(p.rate_tenancy_land_no_emp || 0) > 0;
    // Derive has_govt_land from rate_govt_land
    const hasGovt = Number(p.rate_govt_land || 0) > 0;

    flagsToSet.push({ code: 'has_forest_land', val: hasForest });
    flagsToSet.push({ code: 'has_tenancy_land', val: hasTenancy });
    flagsToSet.push({ code: 'has_govt_land', val: hasGovt });

    let proposalUpdated = false;

    for (const f of flagsToSet) {
      // Check if flag already exists with correct value
      const existing = await db.entity_flag.findUnique({
        where: {
          entity_type_entity_id_flag_code: {
            entity_type: ENTITY_TYPE,
            entity_id: p.proposal_id,
            flag_code: f.code,
          },
        },
      });

      if (!existing) {
        // Flag doesn't exist — create it
        await db.entity_flag.create({
          data: {
            entity_type: ENTITY_TYPE,
            entity_id: p.proposal_id,
            flag_code: f.code,
            flag_value: f.val,
            source: 'SEED_BACKFILL',
          },
        });
        console.log(`  + ${p.proposal_no}: created ${f.code} = ${f.val}`);
        proposalUpdated = true;
      } else if (existing.flag_value !== f.val) {
        // Flag exists but value is wrong — update it
        await db.entity_flag.update({
          where: {
            entity_type_entity_id_flag_code: {
              entity_type: ENTITY_TYPE,
              entity_id: p.proposal_id,
              flag_code: f.code,
            },
          },
          data: {
            flag_value: f.val,
            updt_ts: new Date(),
          },
        });
        console.log(
          `  ~ ${p.proposal_no}: updated ${f.code} from ${existing.flag_value} to ${f.val}`
        );
        proposalUpdated = true;
      }
    }

    if (proposalUpdated) updated++;
    if (!proposalUpdated) {
      console.log(`  = ${p.proposal_no}: all flags already correct`);
    }
  }

  console.log(`\nDone. Updated ${updated} of ${proposals.length} proposals.`);

  // Verify the results
  console.log('\n=== Verification ===');
  for (const p of proposals) {
    const flags = await db.entity_flag.findMany({
      where: { entity_type: ENTITY_TYPE, entity_id: p.proposal_id },
      select: { flag_code: true, flag_value: true },
    });
    const fm = {};
    flags.forEach((f) => (fm[f.flag_code] = f.flag_value));
    console.log(
      `${p.proposal_no}: forest=${fm.has_forest_land} tenancy=${fm.has_tenancy_land} govt=${fm.has_govt_land}`
    );
  }
}

main()
  .catch((e) => {
    console.error('Seed failed:', e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
