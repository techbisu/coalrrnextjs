/**
 * TemplateEngine — Safe string interpolation for notification templates.
 * 
 * Features:
 *  1. Double-brace `{{var}}`: HTML entity escaping to prevent Cross-Site Scripting (XSS).
 *  2. Triple-brace `{{{var}}}`: Raw unescaped interpolation for intentional HTML snippets.
 *  3. Dot-notation path resolution (e.g., `proposal.id`, `user.profile.name`).
 *  4. Missing key safety: Fallback to empty string with warning log (avoids raw leaked {{var}} tokens).
 * 
 * Per security.md & DEC-22.
 */
export class TemplateEngine {
  /**
   * Escape standard HTML characters to sanitize user-supplied input against XSS.
   */
  public static escapeHtml(str: string): string {
    const htmlEscapes: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
      '`': '&#96;',
    };
    return str.replace(/[&<>"'`]/g, (char) => htmlEscapes[char] || char);
  }

  /**
   * Resolve nested object path safely (e.g. `data.proposal.id`).
   */
  private static resolveValue(data: Record<string, any>, key: string): any {
    const keys = key.split('.');
    let value: any = data;
    for (const k of keys) {
      if (value === undefined || value === null) return undefined;
      value = value[k];
    }
    return value;
  }

  /**
   * Compiles template string against supplied data dictionary.
   */
  public static compile(template: string, data: Record<string, any> = {}): string {
    if (!template) return '';

    // Pass 1: Handle triple-brace {{{var}}} for intentional raw unescaped HTML
    let result = template.replace(/\{\{\{\s*([a-zA-Z0-9_.]+)\s*\}\}\}/g, (_match, key) => {
      const val = this.resolveValue(data, key);
      if (val !== undefined && val !== null) {
        return String(val);
      }
      console.warn(`[TemplateEngine] Missing key in template data: {{{${key}}}}`);
      return '';
    });

    // Pass 2: Handle standard double-brace {{var}} with HTML entity escaping
    result = result.replace(/\{\{\s*([a-zA-Z0-9_.]+)\s*\}\}/g, (_match, key) => {
      const val = this.resolveValue(data, key);
      if (val !== undefined && val !== null) {
        return this.escapeHtml(String(val));
      }
      console.warn(`[TemplateEngine] Missing key in template data: {{${key}}}`);
      return '';
    });

    return result;
  }
}
