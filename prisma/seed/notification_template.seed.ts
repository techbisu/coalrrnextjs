import type { PrismaClient } from '@/lib/generated/prisma/client'
import { randomUUID } from 'crypto'

export async function seedNotificationTemplate(db: PrismaClient) {
  console.log('🌱 Seeding notification_template...')

  const templates = [
    {
      code: 'TPL_MASTER_DATA_INAPP',
      channel: 'IN_APP',
      subject: 'Master Data Updated: {{tableName}}',
      body: 'The master data table {{tableName}} was updated by {{userName}}.',
      is_active: true
    },
    {
      code: 'TPL_ROLE_ASSIGNED_INAPP',
      channel: 'IN_APP',
      subject: 'Role Assignment Changed',
      body: 'User {{targetUserName}} was assigned the role {{roleName}} by {{adminName}}.',
      is_active: true
    },
    {
      code: 'TPL_SETTINGS_CHANGED_INAPP',
      channel: 'IN_APP',
      subject: 'System Settings Changed',
      body: 'Critical enterprise settings were updated by {{userName}}.',
      is_active: true
    },
    {
      code: 'CHECKLIST_ACTION_REQUIRED',
      channel: 'IN_APP',
      subject: 'Action Required: Checklist Item for {{entity_no}}',
      body: 'Action is required on checklist item "{{item_title}}" in stage {{stage_label}} for entity {{entity_no}}.',
      is_active: true
    },
    {
      code: 'CHECKLIST_STAGE_CLEARED',
      channel: 'IN_APP',
      subject: 'Checklist Stage Cleared: {{stage_label}} for {{entity_no}}',
      body: 'All mandatory requirements for stage {{stage_label}} have been cleared for entity {{entity_no}}.',
      is_active: true
    }
  ]

  for (const tpl of templates) {
    await db.notification_template.upsert({
      where: { code: tpl.code },
      update: {},
      create: { ...tpl, id: randomUUID(), updt_ts: new Date() }
    })
  }
}
