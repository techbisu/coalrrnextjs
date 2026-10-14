/**
 * Safe parsing utility for file_record tags.
 * Handles:
 * - null / undefined / empty string -> null
 * - Array of strings -> string[]
 * - JSON array string e.g. '["tag1", "tag2"]' -> string[]
 * - JSON object / string map e.g. '{"category": "valuation"}' -> string[] or normalized
 * - Comma-delimited plain text string e.g. "Rate Valuation, Land" -> ['Rate Valuation', 'Land']
 * - Plain scalar string e.g. "Rate Valuation" -> ['Rate Valuation']
 */
export function safeParseTags(tags: unknown): string[] | null {
  if (tags === null || tags === undefined) {
    return null
  }

  if (Array.isArray(tags)) {
    const cleaned = tags.map(t => String(t).trim()).filter(Boolean)
    return cleaned.length > 0 ? cleaned : null
  }

  if (typeof tags === 'string') {
    const trimmed = tags.trim()
    if (!trimmed) {
      return null
    }

    // Try parsing as JSON first
    try {
      const parsed = JSON.parse(trimmed)
      if (Array.isArray(parsed)) {
        const cleaned = parsed.map(t => String(t).trim()).filter(Boolean)
        return cleaned.length > 0 ? cleaned : null
      }
      if (parsed === null) {
        return null
      }
      if (typeof parsed === 'object') {
        const values = Object.values(parsed)
          .flat()
          .filter(v => typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean')
          .map(v => String(v).trim())
          .filter(Boolean)
        return values.length > 0 ? values : null
      }
      if (typeof parsed === 'string') {
        const subTrimmed = parsed.trim()
        if (!subTrimmed) return null
        const parts = subTrimmed.split(',').map(s => s.trim()).filter(Boolean)
        return parts.length > 0 ? parts : [subTrimmed]
      }
      if (typeof parsed === 'number' || typeof parsed === 'boolean') {
        return [String(parsed)]
      }
    } catch {
      // Not valid JSON, fall through to delimiter splitting
    }

    // Comma-separated or single string
    const items = trimmed.split(',').map(s => s.trim()).filter(Boolean)
    return items.length > 0 ? items : [trimmed]
  }

  if (typeof tags === 'object') {
    const values = Object.values(tags as Record<string, unknown>)
      .flat()
      .filter(v => typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean')
      .map(v => String(v).trim())
      .filter(Boolean)
    return values.length > 0 ? values : null
  }

  return null
}
