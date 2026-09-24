import { Card, CardHeader, CardTitle, CardContent } from '@/shared/components/ui/card';
import { AddLanguageDialog } from './AddLanguageDialog';
import { LanguageDataTable } from './LanguageDataTable';
import { GetLanguagesUseCase } from '../application/use-cases/GetLanguagesUseCase';

export async function LanguagesTab() {
  const useCase = new GetLanguagesUseCase();
  const languages = await useCase.execute();

  return (
    <div className="space-y-4">
      <Card className="border-0 shadow-sm ring-1 ring-border dark:ring-border">
        <CardContent className="p-0">
          <div className="flex justify-end p-3 border-b border-border dark:border-border bg-card">
            <AddLanguageDialog />
          </div>
          <LanguageDataTable data={languages} />
        </CardContent>
      </Card>
    </div>
  );
}
