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
      const module_name = v.module;
      const keyName = v.key;
      
      if (!messages[module_name]) {
        messages[module_name] = {};
      }
      
      // Deep nest dot-notated keys (e.g., 'nav.dashboard.label' -> { nav: { dashboard: { label: '...' } } })
      const parts = keyName.split('.');
      let current = messages[module_name];
      for (let i = 0; i < parts.length - 1; i++) {
        // A scalar at an intermediate path (stale placeholder row) must not crash
        // nesting — replace it with an object so nested children can land.
        if (typeof current[parts[i]] !== 'object' || current[parts[i]] === null) {
          current[parts[i]] = {};
        }
        current = current[parts[i]];
      }
      // Leaf writes stay last-write-wins (original behavior): some keys are
      // deliberately seeded as both a scalar and a group (e.g. `nav.employment`
      // scalar for the menubar trigger, `nav.employment.label` for menu items).
      // The scalar row is inserted last and must keep winning — making nested
      // groups win here makes next-intl throw INSUFFICIENT_PATH at those callers.
      const leaf = parts[parts.length - 1];
      current[leaf] = v.value;
    }

    return messages;
  }
}
