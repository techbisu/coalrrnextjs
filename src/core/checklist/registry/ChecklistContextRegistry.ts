import { IChecklistContextResolver } from '../interfaces/IChecklistContextResolver';
import { GenericEntityContextResolver } from '../services/GenericEntityContextResolver';
import { normalizeModuleCode } from '@/core/config/module-codes.config';
import { ConditionContextBuilder } from '@/core/flags/services/ConditionContextBuilder';
import { FactResolver } from '@/core/flags/services/FactResolver';

/**
 * ChecklistContextRegistry
 *
 * Maps module codes to context resolvers used to populate `show_if` rule
 * evaluation and document generation variable injection.
 *
 * CHANGED: `getResolver` now falls back to a GenericEntityContextResolver
 * instead of throwing. This means any module configured purely via DB
 * (process_definition, checklist_requirement_rule) will work without
 * registering a custom TypeScript resolver class.
 *
 * Injects ConditionContextBuilder / FactResolver into generic context resolvers
 * to support unified domain fact resolution without raw SQL.
 *
 * Module-specific resolvers can still be registered to provide richer context
 * (e.g., domain entity objects with computed properties). They take priority.
 */
export class ChecklistContextRegistry {
  private resolvers = new Map<string, IChecklistContextResolver>();
  private conditionContextBuilder?: ConditionContextBuilder;

  constructor(
    conditionContextBuilder?: ConditionContextBuilder,
    factResolver?: FactResolver
  ) {
    if (conditionContextBuilder) {
      this.conditionContextBuilder = conditionContextBuilder;
    } else if (factResolver) {
      this.conditionContextBuilder = new ConditionContextBuilder(factResolver);
    }
  }

  setConditionContextBuilder(builder: ConditionContextBuilder): void {
    this.conditionContextBuilder = builder;
  }

  setFactResolver(resolver: FactResolver): void {
    this.conditionContextBuilder = new ConditionContextBuilder(resolver);
  }

  getConditionContextBuilder(): ConditionContextBuilder | undefined {
    return this.conditionContextBuilder;
  }

  register(moduleCode: string, resolver: IChecklistContextResolver) {
    const canonical = normalizeModuleCode(moduleCode);
    this.resolvers.set(canonical, resolver);
    this.resolvers.set(moduleCode, resolver);
  }

  getResolver(moduleCode: string): IChecklistContextResolver {
    const canonical = normalizeModuleCode(moduleCode);
    const resolver = this.resolvers.get(canonical) || this.resolvers.get(moduleCode);
    if (resolver) return resolver;

    // Fallback: generic resolver that reads context from domain facts / process_definition config
    console.info(`[ChecklistContextRegistry] No specific resolver for module "${canonical}". Falling back to GenericEntityContextResolver.`);
    return new GenericEntityContextResolver(canonical, this.conditionContextBuilder);
  }

  hasResolver(moduleCode: string): boolean {
    const canonical = normalizeModuleCode(moduleCode);
    return this.resolvers.has(canonical) || this.resolvers.has(moduleCode);
  }
}

