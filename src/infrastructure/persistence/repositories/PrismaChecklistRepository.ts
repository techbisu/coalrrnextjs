import { db } from '@/lib/db'
import { IChecklistRepository } from '@/core/checklist/interfaces/IChecklistRepository'
import { v4 as uuidv4 } from 'uuid'

import { ConfigCacheService } from '@/core/config/cache/ConfigCacheService'
import { CHECKABLE_ENTITY_TYPES, ACQ_LAND_SCHEDULE, normalizeCheckableEntityType } from '@/core/config/module-codes.config'

/**
 * UUID shape guard for chk_id (FK → master.checklist_requirement_rule.chk_id, a UUID column).
 * Defensive only: with a healthy FK this never rejects a legitimate value. It exists so that a
 * single corrupt row or a malformed id can never crash checklist hydration with Prisma's
 * "Inconsistent column data: Error creating UUID" (see db/migrations/M36_checklist_submission_uuid_fix.sql).
 */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const isUuid = (value: unknown): value is string =>
  typeof value === 'string' && UUID_RE.test(value)

export class PrismaChecklistRepository implements IChecklistRepository {
  async findRulesByModule(moduleCode: string) {
    return ConfigCacheService.getChecklistRules(moduleCode)
  }

  private normalizeTypes(checkableType: string): string[] {
    try {
      const canonical = normalizeCheckableEntityType(checkableType)
      return [canonical]
    } catch {
      return [checkableType]
    }
  }

  /**
   * FK-valid chk_id set (all checklist_requirement_rule.chk_id values, cached).
   * Constraining submission reads to this set guarantees every returned row hydrates
   * safely, even if a corrupt/non-UUID row somehow exists in checklist_submission.
   */
  private async getValidRequirementIds(): Promise<string[]> {
    const ruleIds = await ConfigCacheService.getAllChecklistRuleIds()
    return ruleIds.filter(isUuid)
  }

  async findSubmissions(checkableType: string, checkableId: string, tx?: any) {
    const types = this.normalizeTypes(checkableType);
    const ruleIds = await this.getValidRequirementIds();
    if (ruleIds.length === 0) return [];
    const client = (tx as any) ?? db;
    return client.checklist_submission.findMany({
      where: {
        checkable_type: { in: types },
        checkable_id: checkableId,
        // FK-valid chk_ids only — corrupt rows are excluded, never hydrated
        chk_id: { in: ruleIds }
      }
    })
  }

  async findSubmission(chkId: string, checkableType: string, checkableId: string, contextId?: string, tx?: any) {
    // A non-UUID chk_id can never match the uuid FK column — fail soft (null)
    // instead of crashing Prisma hydration with "Error creating UUID".
    if (!isUuid(chkId)) {
      console.warn(`[PrismaChecklistRepository] findSubmission: non-UUID chk_id '${chkId}' — returning null`);
      return null;
    }
    const types = this.normalizeTypes(checkableType);
    const client = (tx as any) ?? db;
    const submissions = await client.checklist_submission.findMany({
      where: {
        chk_id: chkId,
        checkable_type: { in: types },
        checkable_id: checkableId
      },
      orderBy: { updt_ts: 'desc' }
    });

    if (contextId) {
      return submissions.find(s => {
        const rc = (s.respondent_context as any) || {};
        return rc.contextId === contextId || rc.context_id === contextId;
      }) || null;
    }

    return submissions[0] ?? null;
  }

  async upsertSubmission(data: {
    chk_id?: string;
    requirement_id?: string;
    checkable_type: string;
    checkable_id: string;
    status: string;
    document_id?: string;
    user_input?: any;
    respondent_context?: any;
    entry_by?: string;
  }, tx?: any) {
    const chkId = data.chk_id || data.requirement_id;
    // Fail loud on write: refuse to persist a row the uuid FK could never accept.
    if (!chkId || !isUuid(chkId)) {
      throw new Error(`Invalid chk_id '${chkId}': must be a UUID (master.checklist_requirement_rule.chk_id)`);
    }

    const canonicalType = (() => {
      try {
        return normalizeCheckableEntityType(data.checkable_type)
      } catch {
        return data.checkable_type
      }
    })();

    const contextId = data.respondent_context?.contextId || data.respondent_context?.context_id;
    const existing = await this.findSubmission(chkId, canonicalType, data.checkable_id, contextId, tx);
    const client = (tx as any) ?? db;
    if (existing) {
      return client.checklist_submission.update({
        where: { checklist_submission_id: existing.checklist_submission_id },
        data: {
          status: data.status,
          document_id: data.document_id !== undefined ? data.document_id : existing.document_id,
          user_input: data.user_input ?? existing.user_input,
          respondent_context: data.respondent_context ?? existing.respondent_context,
          updt_by: data.entry_by
        }
      })
    } else {
      return client.checklist_submission.create({
        data: {
          checklist_submission_id: uuidv4(),
          chk_id: chkId,
          checkable_type: canonicalType,
          checkable_id: data.checkable_id,
          status: data.status,
          document_id: data.document_id,
          user_input: data.user_input,
          respondent_context: data.respondent_context,
          entry_by: data.entry_by
        }
      })
    }
  }

  async findFileRecord(fileId: string) {
    if (!fileId) return null;
    const file = await db.file_record.findUnique({
      where: { file_id: fileId },
    });
    if (!file) return null;
    let virusScanStatus = (file as any).virus_scan_status;
    if (!virusScanStatus && file.tags) {
      try {
        const parsed = typeof file.tags === 'string' ? JSON.parse(file.tags) : file.tags;
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && parsed.virus_scan_status) {
          virusScanStatus = parsed.virus_scan_status;
        }
      } catch {}
    }
    return {
      ...file,
      virus_scan_status: virusScanStatus || 'clean',
    };
  }
}
