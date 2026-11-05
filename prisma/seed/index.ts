import { createRawPrismaClient } from '@/lib/prisma-client'
import { seedSysConfig } from './sys_config.seed'
import { seedTranslations } from './translations.seed'
import { seedUsers } from './user.seed'
import { seedRole } from './role.seed'
// F-05: event_registry unwired — legacy event registry pruned; runtime events use InProcessEventBus
// import { seedEventRegistry } from './event_registry.seed'
import { seedNotificationTemplate } from './notification_template.seed'
import { seedNotificationRule } from './notification_rule.seed'
import { seedAuthOtpNotifications } from './seed-auth-otp-notification'
import { seedTenant } from './tenant.seed'
import { seedProject } from './project.seed'
import { seedProjAprv } from './proj_aprv.seed'
import { seedProjAprvLocation } from './proj_aprv_location.seed'
import { seedFormIClaim } from './form_i_claim.seed'
import { seedCompensationPayroll } from './compensation_payroll.seed'
import { seedLandSchedule } from './land_schedule.seed'
import { seedWorkflowReviewTask } from './workflow_review_task.seed'
import { seedNomineePool } from './nominee_pool.seed'
import { seedPafFamily } from './paf_family.seed'
import { seedRnrAssetPayroll } from './rnr_asset_payroll.seed'
import { seedEmploymentApplication } from './employment_application.seed'
import { seedGrievance } from './grievance.seed'
import { seedAcquMode } from './acqu_mode.seed'
import { seedMilestoneDefinitions } from './milestone_definition.seed'
import { seedCaptchaConfig } from './captcha_config.seed'
import { seedProposalChecklist } from './proposal_checklist.seed'
import { seedCompensationPayrollChecklist } from './compensation_payroll_checklist.seed'
import { seedStatutoryComplianceChecklist } from './statutory_compliance_checklist.seed'
import { seedWorkflowActionHistory } from './workflow_action_history.seed'
import { seedDocumentTemplate } from './document_template.seed'
import { seedDocumentTemplateSignature } from './document_template_signature.seed'
import { seedM2WalkWorld } from './m2_walk.seed'

const db = createRawPrismaClient()

async function main() {
  console.log('🌱 COALRR Master Seed Orchestrator')
  console.log('-----------------------------------')

  try {
    // 1. Core configs and lookups
    await seedSysConfig(db)
    await seedTranslations(db)
    await seedCaptchaConfig(db)
    await seedAcquMode(db)
    await seedMilestoneDefinitions(db)
    await seedProposalChecklist(db)
    await seedCompensationPayrollChecklist(db)
    await seedStatutoryComplianceChecklist(db)
    // Workflow state machines (LAND_SCHEDULE_CBA/_DP/_RFCTLARR + terminals) are
    // seeded exclusively by db/migrations/M32_FINAL_m2_land_acquisition.sql —
    // TS seeds here would reintroduce the retired LAND_SCHEDULE_1/2/6 vocabulary
    // and violate FK constraints against the canonical machines.
    await seedDocumentTemplate(db)
    await seedDocumentTemplateSignature(db)
    await seedWorkflowActionHistory(db)
    
    // 2. Master Data
    await seedTenant(db)
    // await seedProject(db)
    // await seedProjAprv(db)
    // await seedProjAprvLocation(db)
    
    // 3. IAM (Users & Roles)
    await seedUsers(db)
    await seedRole(db)
    // M2 readiness mission (T1): adjacent-mine desks, wrong-area negatives,
    // role re-anchor after the seedRole wipe. Runs AFTER seedRole by design.
    await seedM2WalkWorld(db)
    
    // 4. Events & Notifications
    // await seedEventRegistry(db) — F-05: pruned in favor of InProcessEventBus
    // await seedNotificationTemplate(db)
    // await seedNotificationRule(db)
    await seedAuthOtpNotifications(db)

    // 5. Operational Data (Order matters for FKs)
    // await seedFormIClaim(db)
    // await seedCompensationPayroll(db)
    // await seedLandSchedule(db)
    // await seedWorkflowReviewTask(db)
    // await seedNomineePool(db)
    // await seedRnrAssetPayroll(db)
    // await seedEmploymentApplication(db)
    // await seedGrievance(db)

    console.log('\n✅ All seeds completed successfully.')
  } catch (error) {
    console.error('❌ Seeding failed:', error)
    process.exit(1)
  } finally {
    await db.$disconnect()
  }
}

if (require.main === module) {
  main()
}
