import { getRequestConfig } from 'next-intl/server';
import { cookies } from 'next/headers';
import { LocalizationEngine } from './services/LocalizationEngine';

export const LOCALE_COOKIE_NAME = 'NEXT_LOCALE';
export const DEFAULT_LOCALE = 'en';

export default getRequestConfig(async () => {
  const cookieStore = await cookies();
  const locale = cookieStore.get(LOCALE_COOKIE_NAME)?.value || DEFAULT_LOCALE;

  let messages: Record<string, any> = {};
  try {
    messages = await LocalizationEngine.loadTranslations(locale);
  } catch (error) {
    console.warn(`[Localization] Failed to load translations from DB for locale '${locale}'. Falling back to default dictionary.`, error);
  }

  // Provide minimum required namespaces if DB is completely empty
  if (!messages.common) messages.common = { fallback: 'true' };

  // Bidirectionally unify paf and paf_census so both prefixes resolve seamlessly
  if (messages.paf || messages.paf_census) {
    const unifiedPaf = { ...(messages.paf || {}), ...(messages.paf_census || {}) };
    messages.paf = unifiedPaf;
    messages.paf_census = unifiedPaf;
  }

  return {
    locale,
    messages,
    timeZone: 'Asia/Kolkata',
    getMessageFallback: ({namespace, key}) => {
      if (!namespace) return key;
      return key ? `${namespace}.${key}` : String(namespace);
    },
    onError: (error) => {
      // Suppress missing message errors in console
      if (error.code === 'MISSING_MESSAGE') return;
      console.error(error);
    }
  };
});
