import { MasterIDBCache } from '@/core/master-lookup/cache/MasterIDBCache';
import type { LanguageOption } from '@/localization/locale.constants';

/**
 * Cache-first supported-language loader.
 *
 * Mirrors the master-lookup strategy: IndexedDB is consulted first (24h hard TTL
 * inside MasterIDBCache), so a warm browser never reaches the API — and therefore
 * never reaches Postgres. The API is only called on a cache miss or expiry.
 */
const LANGUAGES_CACHE_KEY = 'localization.languages';
const LANGUAGES_CACHE_VERSION = '1';

async function fetchLanguages(): Promise<LanguageOption[]> {
  const res = await fetch('/api/localization/languages');
  if (!res.ok) throw new Error(`Failed to load supported languages (${res.status})`);
  const data: { languages?: LanguageOption[] } = await res.json();
  return data.languages ?? [];
}

export async function loadLanguages(): Promise<LanguageOption[]> {
  const cached = await MasterIDBCache.get(LANGUAGES_CACHE_KEY);
  if (cached) {
    return cached.options.map((option) => ({
      code: option.value,
      name: option.label,
      native_name: option.label,
    }));
  }

  const languages = await fetchLanguages();

  if (languages.length > 0) {
    await MasterIDBCache.set(
      LANGUAGES_CACHE_KEY,
      undefined,
      languages.map((language) => ({ value: language.code, label: language.native_name })),
      LANGUAGES_CACHE_VERSION
    );
  }

  return languages;
}
