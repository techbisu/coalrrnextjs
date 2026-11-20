import { db } from '@/lib/db'

export class TranslationService {
  static async getTranslationsForLocale(locale: string): Promise<Record<string, Record<string, string>>> {
    const language = await db.language.findUnique({
      where: { code: locale, is_active: true },
    });

    if (!language) {
      return {};
    }

    // Fetch approved translations
    const values = await db.translation.findMany({
      where: {
        language_id: language.language_id,
      }
    });

    const messages: Record<string, any> = {};

    for (const v of values) {
      // In next-intl, top-level keys in messages represent namespaces and cannot contain "."
      // (which throws: "INVALID_KEY: Namespace keys cannot contain the character '.'").
      // If a module contains a dot (e.g. "common.shell"), nest it under the root namespace ("common" -> shell -> ...).
      const moduleParts = v.module.split('.');
      const rootModule = moduleParts[0];
      const allParts = [...moduleParts.slice(1), ...v.key.split('.')];

      if (!messages[rootModule]) {
        messages[rootModule] = {};
      }

      // Deep nest dot-notated keys (e.g., 'nav.dashboard.label' -> { nav: { dashboard: { label: '...' } } })
      let current = messages[rootModule];
      for (let i = 0; i < allParts.length - 1; i++) {
        // A scalar at an intermediate path (stale placeholder row) must not crash
        // nesting — replace it with an object so nested children can land.
        if (typeof current[allParts[i]] !== 'object' || current[allParts[i]] === null) {
          current[allParts[i]] = {};
        }
        current = current[allParts[i]];
      }
      // Leaf writes stay last-write-wins (original behavior): some keys are
      // deliberately seeded as both a scalar and a group (e.g. `nav.employment`
      // scalar for the menubar trigger, `nav.employment.label` for menu items).
      // The scalar row is inserted last and must keep winning — making nested
      // groups win here makes next-intl throw INSUFFICIENT_PATH at those callers.
      const leaf = allParts[allParts.length - 1];
      current[leaf] = v.value;
    }

    // Defensive guard: ensure next-intl never receives any top-level key with a dot
    for (const key of Object.keys(messages)) {
      if (key.includes('.')) {
        delete messages[key];
      }
    }

    // Module namespace aliasing to support both canonical and domain prefix variants
    if (messages.paf || messages.paf_census) {
      const unifiedPaf = { ...(messages.paf || {}), ...(messages.paf_census || {}) };
      messages.paf = unifiedPaf;
      messages.paf_census = unifiedPaf;
    }

    return messages;
  }
}
