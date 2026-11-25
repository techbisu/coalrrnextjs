/**
 * ConditionEvaluator — Unified AST & Flat Key-Value rule evaluator for show_if rules.
 *
 * Provides a universal rule evaluation engine across TaskWorkflowEngine,
 * GetChecklistStatusUseCase, and other condition-driven workflow components.
 */

/**
 * Normalizes a string by converting it to lowercase and removing all underscores and hyphens.
 * This bridges camelCase, snake_case, and other casing variations.
 */
export function normalizeString(str: string): string {
  return str.replace(/[-_\s]/g, '').toLowerCase();
}

/**
 * Resolves field values from context across camelCase, snake_case, and casing variations.
 */
export function getContextFieldValue(context: Record<string, any>, field: string): any {
  if (context[field] !== undefined) return context[field];

  const normalizedField = normalizeString(field);

  // 1. Check for exact match under normalized casing
  for (const [key, value] of Object.entries(context)) {
    if (normalizeString(key) === normalizedField) {
      return value;
    }
  }

  return undefined;
}

/**
 * Evaluates a condition node (AST or flat key-value object) against context facts.
 *
 * Supports:
 *  - Logical AND: { and: [ ... ] }
 *  - Logical OR:  { or: [ ... ] }
 *  - Leaf AST:    { field: '...', op: 'eq'|'neq'|'in'|'notin'|'gt'|'gte'|'lt'|'lte', value: ... }
 *  - Flat KV:     { key: val, ... } (with support for arrays)
 */
export function evaluateConditionNode(node: any, context: Record<string, any>): boolean {
  if (!node || typeof node !== 'object') return true;

  // 1. Handle logical 'and' array
  if (Array.isArray(node.and)) {
    return node.and.every((child: any) => evaluateConditionNode(child, context));
  }

  // 2. Handle logical 'or' array
  if (Array.isArray(node.or)) {
    return node.or.some((child: any) => evaluateConditionNode(child, context));
  }

  // 3. Leaf condition with explicit 'field' property
  const fieldName = node.field;
  const op = node.op || 'eq';
  const expectedValue = node.value;

  if (fieldName) {
    let actualValue = getContextFieldValue(context, fieldName);
    if (typeof actualValue === 'bigint') actualValue = Number(actualValue);

    switch (op) {
      case 'eq':
        return actualValue == expectedValue || String(actualValue) === String(expectedValue);
      case 'neq':
        return actualValue != expectedValue && String(actualValue) !== String(expectedValue);
      case 'in':
        if (actualValue === undefined || actualValue === null) return false;
        return Array.isArray(expectedValue) && expectedValue.some(v => v == actualValue || String(v) === String(actualValue));
      case 'notin':
        if (actualValue === undefined || actualValue === null) return true;
        return Array.isArray(expectedValue) && !expectedValue.some(v => v == actualValue || String(v) === String(actualValue));
      case 'gt':
        return Number(actualValue) > Number(expectedValue);
      case 'gte':
        return Number(actualValue) >= Number(expectedValue);
      case 'lt':
        return Number(actualValue) < Number(expectedValue);
      case 'lte':
        return Number(actualValue) <= Number(expectedValue);
      default:
        return true;
    }
  }

  // 4. Fallback for legacy flat key-value map e.g. { acqModeId: [1, 2, 6] }
  return Object.entries(node).every(([k, v]) => {
    let actualValue = getContextFieldValue(context, k);
    if (typeof actualValue === 'bigint') actualValue = Number(actualValue);

    if (Array.isArray(v)) {
      return v.some((item: any) => item == actualValue || String(item) === String(actualValue));
    }
    return actualValue == v || String(actualValue) === String(v);
  });
}

/**
 * Extracts target stage code from show_if rule if specified
 */
export function extractTargetStageCode(node: any, currentStateCode: string): string | null {
  if (!node || typeof node !== 'object') return null;
  if (Array.isArray(node.and)) {
    for (const child of node.and) {
      const res = extractTargetStageCode(child, currentStateCode);
      if (res) return res;
    }
  }
  // Canonical stage/state keys take precedence; current_stage_cd retained only for legacy serialized rules
  if (
    node.field === 'stage' ||
    node.field === 'current_state' ||
    node.field === 'stage_code' ||
    node.field === 'statutory_stage' ||
    node.field === 'statutory_stage_cd' ||
    node.field === 'current_stage_cd'
  ) {
    if (Array.isArray(node.value)) {
      if (node.value.includes(currentStateCode)) return currentStateCode;
      return String(node.value[0]);
    }
    return String(node.value);
  }
  if (
    node.stage ||
    node.current_state ||
    node.stage_code ||
    node.statutory_stage ||
    node.statutory_stage_cd ||
    node.current_stage_cd
  ) {
    const val =
      node.stage ||
      node.current_state ||
      node.stage_code ||
      node.statutory_stage ||
      node.statutory_stage_cd ||
      node.current_stage_cd;
    if (Array.isArray(val)) {
      if (val.includes(currentStateCode)) return currentStateCode;
      return String(val[0]);
    }
    return String(val);
  }
  return null;
}
