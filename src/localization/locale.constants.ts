/**
 * Locale identifiers shared by the intl request config, the language switcher
 * and the supported-languages cache.
 */
export const LOCALE_COOKIE_NAME = 'NEXT_LOCALE';

export const DEFAULT_LOCALE = 'en';

export interface LanguageOption {
  code: string;
  name: string;
  native_name: string;
}

/** Always offered, even when the languages API returns nothing or fails. */
export const DEFAULT_LANGUAGE: LanguageOption = {
  code: DEFAULT_LOCALE,
  name: 'English',
  native_name: 'English',
};

/**
 * Guarantees the default locale is selectable: the switcher must never render
 * an empty list because the API was empty, failed, or only returned other locales.
 */
export function ensureDefaultLanguage(languages: LanguageOption[]): LanguageOption[] {
  if (languages.some((language) => language.code === DEFAULT_LOCALE)) return languages;
  return [DEFAULT_LANGUAGE, ...languages];
}
