/**
 * GenericEntityContextResolver
 *
 * A zero-configuration context resolver for the ChecklistContextRegistry.
 * When no module-specific resolver is registered, this fallback is used.
 *
 * It resolves entity context by querying:
 * 1. ConditionContextBuilder / FactResolver (authoritative domain facts and flags)
 * 2. Cached checklist_entity_context table via typed Prisma queries
 *
 * Adheres to Clean Architecture (DEC-2: zero raw SQL outside repositories).
 */
import 'server-only';
import { db } from '@/lib/db';
import { IChecklistContextResolver } from '../interfaces/IChecklistContextResolver';
import { ConditionContextBuilder } from '@/core/flags/services/ConditionContextBuilder';
import { normalizeCheckableEntityType } from '@/core/config/module-codes.config';

export class GenericEntityContextResolver implements IChecklistContextResolver {
  constructor(
    private readonly moduleCode: string,
    private readonly contextBuilder?: ConditionContextBuilder
  ) {}

  async resolve(entityId: string): Promise<Record<string, any>> {
    try {
      // 1. If contextBuilder is present, resolve via ConditionContextBuilder
      if (this.contextBuilder) {
        try {
          const conditionContext = await this.contextBuilder.buildContext(
            this.moduleCode,
            entityId
          );
          const facts = typeof (conditionContext as any).getAllFacts === 'function'
            ? (conditionContext as any).getAllFacts()
            : conditionContext.toDictionary();
          if (facts && Object.keys(facts).length > 0) {
            return facts;
          }
        } catch (err: any) {
          console.warn(
            `[GenericEntityContextResolver] ConditionContextBuilder error for module "${this.moduleCode}", entity "${entityId}":`,
            err.message
          );
        }
      }

      // 2. Cached fallback: Query checklist_entity_context table via typed Prisma query
      let cached = await db.checklist_entity_context.findUnique({
        where: {
          checkable_type_checkable_id: {
            checkable_type: this.moduleCode,
            checkable_id: entityId,
          },
        },
        select: {
          context_data: true,
        },
      }).catch(() => null);

      if (!cached) {
        try {
          const normalized = normalizeCheckableEntityType(this.moduleCode);
          if (normalized !== this.moduleCode) {
            cached = await db.checklist_entity_context.findUnique({
              where: {
                checkable_type_checkable_id: {
                  checkable_type: normalized,
                  checkable_id: entityId,
                },
              },
              select: {
                context_data: true,
              },
            }).catch(() => null);
          }
        } catch {
          // Ignore if normalizeCheckableEntityType throws for non-standard module code
        }
      }

      if (cached?.context_data) {
        const data = typeof cached.context_data === 'string'
          ? JSON.parse(cached.context_data)
          : cached.context_data;
        if (data && typeof data === 'object') {
          return data as Record<string, any>;
        }
      }

      return {};
    } catch (e: any) {
      console.warn(
        `[GenericEntityContextResolver] Failed to resolve context for module "${this.moduleCode}", entity "${entityId}":`,
        e.message
      );
      return {};
    }
  }
}

