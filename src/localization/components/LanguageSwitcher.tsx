'use client';

import { useTransition, useSyncExternalStore } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/components/ui/select';
import { Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  DEFAULT_LOCALE,
  LOCALE_COOKIE_NAME,
  ensureDefaultLanguage,
} from '@/localization/locale.constants';
import { loadLanguages } from '@/localization/services/LanguageCache';

const LANGUAGES_QUERY_KEY = ['localization-languages'];
const LANGUAGES_STALE_TIME = 1000 * 60 * 60 * 24;
const LOCALE_EVENT = 'coalrr:locale';

// The NEXT_LOCALE cookie is the single source of truth for the current locale.
// useSyncExternalStore keeps SSR hydration-safe (server snapshot = DEFAULT_LOCALE) and
// re-reads the cookie after mount and whenever the switcher dispatches the
// locale event — no state copy, no setState-in-effect.
function subscribeLocale(onChange: () => void) {
  window.addEventListener(LOCALE_EVENT, onChange);
  window.addEventListener('storage', onChange);
  return () => {
    window.removeEventListener(LOCALE_EVENT, onChange);
    window.removeEventListener('storage', onChange);
  };
}

function getLocaleSnapshot(): string {
  const match = document.cookie.match(new RegExp('(^| )' + LOCALE_COOKIE_NAME + '=([^;]+)'));
  return match?.[2] ?? DEFAULT_LOCALE;
}

function getServerLocaleSnapshot(): string {
  return DEFAULT_LOCALE;
}

export function LanguageSwitcher({ compact = false }: { compact?: boolean }) {
  const [isPending, startTransition] = useTransition();
  const router = useRouter();
  const currentLocale = useSyncExternalStore(subscribeLocale, getLocaleSnapshot, getServerLocaleSnapshot);

  // Cache-first: loadLanguages() returns from IndexedDB when warm, so a normal
  // page load issues no request at all. staleTime keeps re-runs to once a day.
  const { data: languages } = useQuery({
    queryKey: LANGUAGES_QUERY_KEY,
    queryFn: loadLanguages,
    staleTime: LANGUAGES_STALE_TIME,
  });

  const options = ensureDefaultLanguage(languages ?? []);
  // The saved cookie may name a locale the loaded list doesn't contain (failed or
  // empty API). Radix renders a blank placeholder for an unknown value, so fall
  // back to the default locale until that option is available.
  const selectedLocale = options.some((language) => language.code === currentLocale)
    ? currentLocale
    : DEFAULT_LOCALE;

  const onSelectChange = (nextLocale: string) => {
    startTransition(() => {
      document.cookie = `${LOCALE_COOKIE_NAME}=${nextLocale};path=/;max-age=31536000`;
      window.dispatchEvent(new Event(LOCALE_EVENT));
      // Refresh the route to apply the new locale server-side
      router.refresh();
    });
  };

  return (
    <div className="flex items-center gap-2">
      <Select value={selectedLocale} onValueChange={onSelectChange} disabled={isPending}>
        <SelectTrigger className={cn('h-9 text-xs', compact ? 'w-[84px] sm:w-[120px]' : 'w-[120px]')}>
          <SelectValue placeholder="language" />
        </SelectTrigger>
        <SelectContent>
          {options.map((lang) => (
            <SelectItem key={lang.code} value={lang.code}>
              {lang.native_name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {isPending && <Loader2 className="h-3 w-3 animate-spin text-muted-foreground" />}
    </div>
  );
}
