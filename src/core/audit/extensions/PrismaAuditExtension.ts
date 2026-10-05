import { nowEpoch } from '@/shared/utils/epoch';
import { randomUUID } from 'node:crypto'
import { Prisma } from '@/lib/generated/prisma/client'
import { auditConfig } from '@/core/config/audit.config'
import { getRequestContext } from '@/core/context/RequestContext'
import { createAuditFieldResolver, type RuntimeDataModel } from './AuditFieldResolver'

const EXCLUDED_MODELS = auditConfig.excludedModels as readonly string[]
const NO_AUDIT_FIELDS_MODELS = auditConfig.noAuditFieldsModels as readonly string[]

// ─── Helper: inject entry_by / updt_by / timestamps ─────────────────────────

function injectAuditFields(
  resolver: ReturnType<typeof createAuditFieldResolver>,
  model: string,
  args: any,
  userId: string | undefined | null,
  operation: 'create' | 'update'
) {
  if (!args.data) return

  const modelNameLower = model.toLowerCase()
  const skipInject =
    NO_AUDIT_FIELDS_MODELS.includes(modelNameLower) ||
    NO_AUDIT_FIELDS_MODELS.includes(model)
  if (skipInject) return

  const isCamel = resolver.hasCamelAuditFields(model)

  if (isCamel) {
    if (operation === 'create') {
      if (resolver.hasField(model, 'entryBy')) {
        if (userId) (args.data as any).entryBy = userId;
        else if (!(args.data as any).entryBy) (args.data as any).entryBy = 'system';
      }
      if (resolver.hasField(model, 'entryTs') && !(args.data as any).entryTs)
        (args.data as any).entryTs = Math.floor(Date.now() / 1000)
    }
    if (resolver.hasField(model, 'updtBy')) {
      if (userId) (args.data as any).updtBy = userId;
      else if (!(args.data as any).updtBy) (args.data as any).updtBy = 'system';
    }
    if (resolver.hasField(model, 'updtTs') && !(args.data as any).updtTs)
      (args.data as any).updtTs = Math.floor(Date.now() / 1000)
  } else {
    const isBigIntEntry = resolver.fieldType(model, 'entry_ts') === 'BigInt'
    const isBigIntUpdt = resolver.fieldType(model, 'updt_ts') === 'BigInt'

    if (operation === 'create') {
      if (resolver.hasField(model, 'entry_by')) {
        if (userId) (args.data as any).entry_by = userId;
        else if (!(args.data as any).entry_by) (args.data as any).entry_by = 'system';
      }
      if (resolver.hasField(model, 'entry_ts') && !(args.data as any).entry_ts)
        (args.data as any).entry_ts = isBigIntEntry ? nowEpoch() : new Date()
    }
    if (resolver.hasField(model, 'updt_by')) {
      if (userId) (args.data as any).updt_by = userId;
      else if (!(args.data as any).updt_by) (args.data as any).updt_by = 'system';
    }
    if (resolver.hasField(model, 'updt_ts') && !(args.data as any).updt_ts)
      (args.data as any).updt_ts = isBigIntUpdt ? nowEpoch() : new Date()
  }
}

// ─── Extension ───────────────────────────────────────────────────────────────

/**
 * Runtime-data-model resolver for audit-field detection.
 *
 * Prisma ORM 7 removed the `Prisma.dmmf` runtime export. The client factory in
 * `src/lib/db.ts` calls `setAuditRuntimeDataModel` with the generated client's
 * runtime data model, which carries the same per-model field names and scalar
 * types that `Prisma.dmmf.datamodel.models` used to provide.
 */
let auditFieldResolver = createAuditFieldResolver(undefined)

export function setAuditRuntimeDataModel(runtimeDataModel: RuntimeDataModel | undefined) {
  auditFieldResolver = createAuditFieldResolver(runtimeDataModel)

  if (!auditFieldResolver.isAvailable) {
    console.error(
      '[PrismaAuditExtension] Runtime data model unavailable — entry_by / updt_by / entry_ts / updt_ts ' +
        'will NOT be auto-injected. Run `npx prisma generate` and restart the server.'
    )
  }
}

export const withAuditExtension = Prisma.defineExtension({
  name: 'PrismaAuditExtension',
  query: {
    $allModels: {
      async create({ model, args, query }) {
        // Read from AsyncLocalStorage — works in HTTP, BullMQ, cron, tests
        const { userId, ipAddress, userAgent } = getRequestContext()

        const modelName = String(model).toLowerCase()

        // Auto-assign document_instance_id if missing and strip stray id argument
        if (model === 'document_instance') {
          if (!(args.data as any).document_instance_id) {
            ;(args.data as any).document_instance_id = (args.data as any).id || randomUUID()
          }
          delete (args.data as any).id
        }

        injectAuditFields(auditFieldResolver, String(model), args, userId, 'create')

        const txTimestamp = new Date()
        const result = await query(args)

        if (
          !EXCLUDED_MODELS.includes(modelName) &&
          !EXCLUDED_MODELS.includes(model as string)
        ) {
          import('@/core/audit/services/AuditService').then(({ Audit }) => {
            Audit.updateRecord(
              model,
              'CREATE',
              undefined,
              undefined,
              result,
              userId,
              ipAddress,
              userAgent,
              txTimestamp
            ).catch(console.error)
          }).catch(() => {})
        }

        return result
      },

      async update({ model, args, query }) {
        const { userId, ipAddress, userAgent } = getRequestContext()

        const modelName = String(model).toLowerCase()
        const prismaModel =
          String(model).charAt(0).toLowerCase() + String(model).slice(1)

        let oldData: any = undefined
        if (
          !EXCLUDED_MODELS.includes(modelName) &&
          !EXCLUDED_MODELS.includes(model as string)
        ) {
          try {
            if ((args as any).where) {
              const { db } = await import('@/lib/db')
              if (db && (db as any)[prismaModel]) {
                oldData = await (db as any)[prismaModel].findUnique({
                  where: (args as any).where,
                })
              }
            }
          } catch (e) {
            console.error('Failed to fetch oldData for audit:', e)
          }
        }

        injectAuditFields(auditFieldResolver, String(model), args, userId, 'update')

        const txTimestamp = new Date()
        const result = await query(args)

        if (
          !EXCLUDED_MODELS.includes(modelName) &&
          !EXCLUDED_MODELS.includes(model as string)
        ) {
          import('@/core/audit/services/AuditService').then(({ Audit }) => {
            Audit.updateRecord(
              model,
              'UPDATE',
              (args as any).where,
              oldData,
              result,
              userId,
              ipAddress,
              userAgent,
              txTimestamp
            ).catch(console.error)
          }).catch(() => {})
        }

        return result
      },

      async delete({ model, args, query }) {
        const { userId, ipAddress, userAgent } = getRequestContext()

        const txTimestamp = new Date()
        const result = await query(args)

        const modelName = String(model).toLowerCase()
        if (
          !EXCLUDED_MODELS.includes(modelName) &&
          !EXCLUDED_MODELS.includes(model as string)
        ) {
          import('@/core/audit/services/AuditService').then(({ Audit }) => {
            Audit.updateRecord(
              model,
              'DELETE',
              (args as any).where,
              result,
              undefined,
              userId,
              ipAddress,
              userAgent,
              txTimestamp
            ).catch(console.error)
          }).catch(() => {})
        }

        return result
      },
    },
  },
})
