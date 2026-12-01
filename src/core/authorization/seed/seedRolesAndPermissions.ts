import { db } from '@/lib/db'
import { randomUUID } from 'crypto'

const ROLES = [
  'Super Administrator',
  'Unit Office',
  'Area Office',
  'GM (Planning)',
  'GM (Finance)',
  'GM (Safety)',
  'Director',
  'CMD',
  'Board of Directors',
  'Citizen',
]

const PERMISSIONS = [
  { name: 'dashboard.view', module: 'dashboard', group: 'Dashboard' },
  
  { name: 'project.view', module: 'project', group: 'M1: Project Master' },
  { name: 'project.create', module: 'project', group: 'M1: Project Master' },
  { name: 'project.edit', module: 'project', group: 'M1: Project Master' },
  { name: 'project.delete', module: 'project', group: 'M1: Project Master' },
  { name: 'project.lock', module: 'project', group: 'M1: Project Master' },
  
  { name: 'proposal.view', module: 'proposal', group: 'M2: Land Acquisition' },
  { name: 'proposal.create', module: 'proposal', group: 'M2: Land Acquisition' },
  { name: 'proposal.edit', module: 'proposal', group: 'M2: Land Acquisition' },
  { name: 'proposal.delete', module: 'proposal', group: 'M2: Land Acquisition' },
  { name: 'proposal.approve', module: 'proposal', group: 'M2: Land Acquisition' },
  { name: 'proposal.reject', module: 'proposal', group: 'M2: Land Acquisition' },
  { name: 'proposal.return', module: 'proposal', group: 'M2: Land Acquisition' },
  
  { name: 'claim.view', module: 'claim', group: 'M3: Form-I Claims' },
  { name: 'claim.create', module: 'claim', group: 'M3: Form-I Claims' },
  { name: 'claim.edit', module: 'claim', group: 'M3: Form-I Claims' },
  { name: 'claim.verify', module: 'claim', group: 'M3: Form-I Claims' },
  { name: 'claim.adjudicate', module: 'claim', group: 'M3: Form-I Claims' },
  { name: 'claim.reject', module: 'claim', group: 'M3: Form-I Claims' },
  
  { name: 'payroll.view', module: 'payroll', group: 'M4: Compensation Payroll' },
  { name: 'payroll.create', module: 'payroll', group: 'M4: Compensation Payroll' },
  { name: 'payroll.edit', module: 'payroll', group: 'M4: Compensation Payroll' },
  { name: 'payroll.approve', module: 'payroll', group: 'M4: Compensation Payroll' },
  { name: 'payroll.reject', module: 'payroll', group: 'M4: Compensation Payroll' },
  
  { name: 'paf.view', module: 'paf', group: 'M6: PAF Census' },
  { name: 'paf.create', module: 'paf', group: 'M6: PAF Census' },
  { name: 'paf.edit', module: 'paf', group: 'M6: PAF Census' },
  { name: 'paf.delete', module: 'paf', group: 'M6: PAF Census' },
  { name: 'paf.census', module: 'paf', group: 'M6: PAF Census' },
  
  { name: 'rnr.view', module: 'rnr', group: 'M7: R&R Assets' },
  { name: 'rnr.create', module: 'rnr', group: 'M7: R&R Assets' },
  { name: 'rnr.edit', module: 'rnr', group: 'M7: R&R Assets' },
  { name: 'rnr.approve', module: 'rnr', group: 'M7: R&R Assets' },
  { name: 'rnr.reject', module: 'rnr', group: 'M7: R&R Assets' },
  
  { name: 'payment.view', module: 'payment', group: 'M8: Payment Ledger' },
  { name: 'payment.create', module: 'payment', group: 'M8: Payment Ledger' },
  { name: 'payment.seal', module: 'payment', group: 'M8: Payment Ledger' },
  
  { name: 'nomination.view', module: 'nomination', group: 'M9: Nominee Package' },
  { name: 'nomination.create', module: 'nomination', group: 'M9: Nominee Package' },
  { name: 'nomination.track', module: 'nomination', group: 'M9: Nominee Package' },
  
  { name: 'pool.view', module: 'employment', group: 'M9: Nominee Pool' },
  { name: 'pool.view.own', module: 'employment', group: 'M9: Nominee Pool' },
  { name: 'pool.create', module: 'employment', group: 'M9: Nominee Pool' },
  { name: 'pool.contribute', module: 'employment', group: 'M9: Nominee Pool' },
  { name: 'pool.nominate.internal', module: 'employment', group: 'M9: Nominee Pool' },
  { name: 'pool.revoke_contribution', module: 'employment', group: 'M9: Nominee Pool' },
  { name: 'pool.file.workspace.view', module: 'employment', group: 'M9: Nominee Pool' },
  { name: 'pool.file.workspace.upload', module: 'employment', group: 'M9: Nominee Pool' },
  { name: 'citizen.formA.submit', module: 'employment', group: 'M9: Nominee Pool' },
  { name: 'citizen.pool.view.own', module: 'employment', group: 'M9: Nominee Pool' },
  
  { name: 'employment.view', module: 'employment', group: 'M10: Employment' },
  { name: 'employment.apply', module: 'employment', group: 'M10: Employment' },
  { name: 'employment.approve', module: 'employment', group: 'M10: Employment' },
  { name: 'employment.reject', module: 'employment', group: 'M10: Employment' },
  
  { name: 'workflow.view', module: 'workflow', group: 'Cross-Module Workflow' },
  { name: 'workflow.approve', module: 'workflow', group: 'Cross-Module Workflow' },
  { name: 'workflow.reject', module: 'workflow', group: 'Cross-Module Workflow' },
  { name: 'workflow.return', module: 'workflow', group: 'Cross-Module Workflow' },
  
  { name: 'document.view', module: 'document', group: 'document Engine' },
  { name: 'document.generate', module: 'document', group: 'document Engine' },
  { name: 'document.preview', module: 'document', group: 'document Engine' },
  { name: 'document.download', module: 'document', group: 'document Engine' },
  { name: 'document.sign', module: 'document', group: 'document Engine' },
  
  { name: 'file.upload', module: 'file', group: 'File Management' },
  { name: 'file.download', module: 'file', group: 'File Management' },
  { name: 'file.delete', module: 'file', group: 'File Management' },
  { name: 'file.share', module: 'file', group: 'File Management' },
  
  { name: 'user.view', module: 'user', group: 'Administration' },
  { name: 'user.create', module: 'user', group: 'Administration' },
  { name: 'user.edit', module: 'user', group: 'Administration' },
  { name: 'user.delete', module: 'user', group: 'Administration' },
  
  { name: 'role.view', module: 'role', group: 'Administration' },
  { name: 'role.create', module: 'role', group: 'Administration' },
  { name: 'role.edit', module: 'role', group: 'Administration' },
  { name: 'role.delete', module: 'role', group: 'Administration' },
  { name: 'role.assign', module: 'role', group: 'Administration' },
  
  { name: 'permission.view', module: 'permission', group: 'Administration' },
  { name: 'permission.manage', module: 'permission', group: 'Administration' },
  
  { name: 'settings.view', module: 'settings', group: 'Administration' },
  { name: 'settings.update', module: 'settings', group: 'Administration' },
  
  { name: 'audit.view', module: 'audit', group: 'Audit & Security' },
  { name: 'audit.export', module: 'audit', group: 'Audit & Security' },
  
  { name: 'notification.view', module: 'notification', group: 'Notifications' },
  { name: 'notification.manage', module: 'notification', group: 'Notifications' },
  
  { name: 'report.view', module: 'report', group: 'Reports' },
  { name: 'report.export', module: 'report', group: 'Reports' },
]

export async function runAuthSeed() {
  console.log('Seeding roles and permissions...')

  // 1. Create Roles
  for (const name of ROLES) {
    await db.role.upsert({
      where: { name_guard_name: { name, guard_name: 'web' } },
      update: { updt_ts: new Date() },
      create: { role_id: randomUUID(), name, is_system: true, updt_ts: new Date() },
    })
  }

  // 2. Create Permissions
  const createdPermissions: any[] = []
  for (const p of PERMISSIONS) {
    const perm = await db.permission.upsert({
      where: { name_guard_name: { name: p.name, guard_name: 'web' } },
      update: { module: p.module, group: p.group, updt_ts: new Date() },
      create: { permission_id: randomUUID(), name: p.name, module: p.module, group: p.group, updt_ts: new Date() },
    })
    createdPermissions.push(perm)
  }

  // 2.5 Assign all permissions to all ECL internal roles for now
  // (In a real system, you'd matrix these properly, but for development we give access to internal staff)
  const eclRoles = await db.role.findMany({
    where: { name: { not: 'Citizen' } }
  })

  for (const role of eclRoles) {
    for (const perm of createdPermissions) {
      // Don't give public portal permissions to internal staff? Actually it's fine.
      await db.role_has_permission.upsert({
        where: { role_id_permission_id: { permission_id: perm.permission_id, role_id: role.role_id } },
        update: { updt_ts: new Date() },
        create: { permission_id: perm.permission_id, role_id: role.role_id, updt_ts: new Date() }
      })
    }
  }

  // Grant specific permissions to Citizen role
  const citizenRole = await db.role.findFirst({ where: { name: 'Citizen' } })
  if (citizenRole) {
    const citizenPermNames = ['pool.view.own', 'citizen.formA.submit', 'citizen.pool.view.own']
    for (const pName of citizenPermNames) {
      const p = createdPermissions.find(p => p.name === pName)
      if (p) {
        await db.role_has_permission.upsert({
          where: { role_id_permission_id: { permission_id: p.permission_id, role_id: citizenRole.role_id } },
          update: { updt_ts: new Date() },
          create: { permission_id: p.permission_id, role_id: citizenRole.role_id, updt_ts: new Date() }
        })
      }
    }
  }

  console.log(`Seeded ${ROLES.length} roles and ${PERMISSIONS.length} permissions.`)
}

// Allow direct execution
if (require.main === module) {
  runAuthSeed()
    .then(() => process.exit(0))
    .catch((e) => {
      console.error(e)
      process.exit(1)
    })
}
