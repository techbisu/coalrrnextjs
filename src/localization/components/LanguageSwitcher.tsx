'use client';

import { useTransition, useState, useEffect, useSyncExternalStore } from 'react';
import { useRouter } from 'next/navigation';
const LOCALE_COOKIE_NAME = 'NEXT_LOCALE';
const LOCALE_EVENT = 'coalrr:locale';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/components/ui/select';
import { Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';

type language = { code: string; name: string; native_name: string };

// The NEXT_LOCALE cookie is the single source of truth for the current locale.
// useSyncExternalStore keeps SSR hydration-safe (server snapshot = 'en') and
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
  return match?.[2] ?? 'en';
}

function getServerLocaleSnapshot(): string {
  return 'en';
}

export function LanguageSwitcher({ compact = false }: { compact?: boolean }) {
  const [isPending, startTransition] = useTransition();
  const router = useRouter();
  const currentLocale = useSyncExternalStore(subscribeLocale, getLocaleSnapshot, getServerLocaleSnapshot);
  const [languages, setLanguages] = useState<language[]>([]);

  useEffect(() => {
    // Fetch supported languages from API
    fetch('/api/localization/languages')
      .then((res) => res.json())
      .then((data) => {
        if (data.languages) setLanguages(data.languages);
      })
      .catch(console.error);
  }, []);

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
      <Select value={currentLocale} onValueChange={onSelectChange} disabled={isPending}>
        <SelectTrigger className={cn('h-8 text-xs', compact ? 'w-[84px] sm:w-[120px]' : 'w-[120px]')}>
          <SelectValue placeholder="language" />
        </SelectTrigger>
        <SelectContent>
          {languages.map((lang) => (
            <SelectItem key={lang.code} value={lang.code}>
              {lang.native_name}
            </SelectItem>
          ))}
          {languages.length === 0 && (
            <SelectItem value="en">English</SelectItem>
          )}
        </SelectContent>
      </Select>
      {isPending && <Loader2 className="h-3 w-3 animate-spin text-muted-foreground" />}
    </div>
  );
}
