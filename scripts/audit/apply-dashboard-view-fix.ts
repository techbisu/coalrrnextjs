import { db } from '@/lib/db'
import { PermissionCache } from '@/core/authorization/cache/PermissionCache'

async function main() {
  console.log('--- Applying dashboard.view Permission Remediation ---')

  const perm = await db.permission.findFirst({
    where: { name: 'dashboard.view' }
  })

  if (!perm) {
    throw new Error("Critical: Permission 'dashboard.view' not found in database!")
  }

  console.log(`Found permission 'dashboard.view' with ID: ${perm.permission_id}`)

  // Find all internal enterprise roles (excluding public portal 'Citizen')
  const internalRoles = await db.role.findMany({
    where: {
      name: { not: 'Citizen' }
    }
  })

  console.log(`Found ${internalRoles.length} internal enterprise roles.`)

  let insertedCount = 0
  for (const role of internalRoles) {
    const existing = await db.role_has_permission.findUnique({
      where: {
        role_id_permission_id: {
          role_id: role.role_id,
          permission_id: perm.permission_id
        }
      }
    })

    if (!existing) {
      await db.role_has_permission.create({
        data: {
          role_id: role.role_id,
          permission_id: perm.permission_id,
          entry_ts: new Date(),
          updt_ts: new Date(),
        }
      })
      console.log(`+ Granted 'dashboard.view' to: ${role.name} (${role.display_name})`)
      insertedCount++
    }
  }

  console.log(`\nSuccessfully granted 'dashboard.view' to ${insertedCount} roles.`)

  // Invalidate in-memory permissions cache
  await PermissionCache.invalidateAll()
  console.log('Cleared PermissionCache in-memory store.')

  // Verification
  const surveyorCheck = await db.role.findMany({
    where: {
      OR: [
        { name: 'Surveyor' },
        { name: 'Unit Surveyor' }
      ]
    },
    include: {
      role_has_permission: {
        where: {
          permission_id: perm.permission_id
        }
      }
    }
  })

  console.log('\n--- Verification ---')
  for (const r of surveyorCheck) {
    console.log(`Role: ${r.name} has dashboard.view? ${r.role_has_permission.length > 0}`)
  }
}

main().catch(console.error).finally(() => process.exit(0))
