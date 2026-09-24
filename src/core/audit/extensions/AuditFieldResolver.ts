/**
 * Resolves per-model audit-field metadata.
 *
 * Prisma ORM 7 removed the `Prisma.dmmf` runtime export from the generated
 * client. The identical metadata still ships inside every generated client as
 * its runtime data model (`PrismaClient._runtimeDataModel`), which
 * `src/lib/db.ts` reads once and passes to the audit extension.
 *
 * This resolver indexes that raw structure into fast lookups so that no model
 * name, field name or field type is ever hardcoded in the extension logic.
 */

export type RuntimeDataField = { name: string; kind?: string; type?: string }
export type RuntimeDataModel = {
  models?: Record<string, { fields?: RuntimeDataField[] } | undefined>
}

export function createAuditFieldResolver(runtimeDataModel: RuntimeDataModel | undefined) {
  const index = new Map<string, RuntimeDataField[]>()

  for (const [modelName, model] of Object.entries(runtimeDataModel?.models ?? {})) {
    index.set(modelName.toLowerCase(), model?.fields ?? [])
  }

  const fieldsOf = (model: string): RuntimeDataField[] => index.get(model.toLowerCase()) ?? []

  return {
    /** False when the generated runtime data model could not be read. */
    get isAvailable(): boolean {
      return index.size > 0
    },

    /** True when the model exposes the camelCase audit field pair. */
    hasCamelAuditFields(model: string): boolean {
      const fields = fieldsOf(model)
      return fields.some((f) => f.name === 'entryBy') || fields.some((f) => f.name === 'updtBy')
    },

    /** True when the model physically declares the given field. */
    hasField(model: string, field: string): boolean {
      return fieldsOf(model).some((f) => f.name === field)
    },

    /** Scalar type of a model field (e.g. `BigInt`, `DateTime`), if declared. */
    fieldType(model: string, field: string): string | undefined {
      return fieldsOf(model).find((f) => f.name === field)?.type
    },
  }
}

export type AuditFieldResolver = ReturnType<typeof createAuditFieldResolver>
