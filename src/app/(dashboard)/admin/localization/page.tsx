import { Metadata } from 'next';
import { searchParamsCache } from '@/modules/localization/components/search-params';
import { SearchParams } from 'nuqs/server';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/shared/components/ui/tabs';
import { TranslationsTab } from '@/modules/localization/components/TranslationsTab';
import { LanguagesTab } from '@/modules/localization/components/LanguagesTab';
import { Languages, Globe } from 'lucide-react';

import { BackButton } from '@/shared/components/ui/back-button';
import { getTranslations } from 'next-intl/server';
import { authorizeApi } from '@/core/authorization/middleware/authorize';
import { redirect } from 'next/navigation';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('admin');
  return { title: t('localization.metadata_title') };
}

interface LocalizationPageProps {
  searchParams: Promise<SearchParams>;
}

export default async function AdminLocalizationPage({ searchParams }: LocalizationPageProps) {
  const auth = await authorizeApi('*');
  if (!auth.success) redirect('/');

  const { module: currentModule, search: currentSearch, page: currentPage } = await searchParamsCache.parse(searchParams);

  const t = await getTranslations('admin');

  return (
    <Tabs defaultValue="translations" className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div className="flex items-start gap-2">
          <BackButton iconOnly />
          <div>
            <h2 className="text-xl font-bold tracking-tight">{t('localization.title')}</h2>
            <p className="text-sm text-muted-foreground mt-1">{t('localization.desc')}</p>
          </div>
        </div>

        <TabsList className="bg-muted/50 dark:bg-muted/50 border shrink-0">
          <TabsTrigger value="translations" className="gap-2">
            <Globe className="h-4 w-4" />
            {t('localization.tab_translations')}
          </TabsTrigger>
          <TabsTrigger value="languages" className="gap-2">
            <Languages className="h-4 w-4" />
            {t('localization.tab_languages')}
          </TabsTrigger>
        </TabsList>
      </div>

        <TabsContent value="translations" className="m-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-ring">
          <TranslationsTab 
            currentModule={currentModule} 
            currentSearch={currentSearch} 
            currentPage={currentPage} 
          />
        </TabsContent>

        <TabsContent value="languages" className="m-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-ring">
          <LanguagesTab />
        </TabsContent>
      </Tabs>
  );
}
