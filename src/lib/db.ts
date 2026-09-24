import { createRawPrismaClient, readRuntimeDataModel } from '@/lib/prisma-client'
import {
  setAuditRuntimeDataModel,
  withAuditExtension,
} from '@/core/audit/extensions/PrismaAuditExtension'

// Prisma stores audit timestamps as epoch `BigInt` — teach JSON how to serialize them.
if (!(BigInt.prototype as any).toJSON) {
  (BigInt.prototype as any).toJSON = function () {
    return this.toString();
  };
}

function createExtendedClient() {
  const baseClient = createRawPrismaClient()

  // `Prisma.dmmf` was removed in v7 — hand the runtime data model to the audit
  // extension so entry_by / updt_by / entry_ts / updt_ts injection keeps working.
  setAuditRuntimeDataModel(readRuntimeDataModel(baseClient))

  return baseClient.$extends(withAuditExtension);
}

type ExtendedPrismaClient = ReturnType<typeof createExtendedClient>

const globalForPrisma = globalThis as unknown as {
  prisma: ExtendedPrismaClient | undefined
}

// In development, force re-creation if schema migrations or Prisma generate occurred
if (process.env.NODE_ENV === 'development') {
  globalForPrisma.prisma = undefined;
}

export const db = globalForPrisma.prisma ?? createExtendedClient();

// Cache on non-dev environments or preserve singleton in dev after re-creation:
globalForPrisma.prisma = db;

export default db;