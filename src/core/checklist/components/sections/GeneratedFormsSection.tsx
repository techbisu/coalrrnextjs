'use client'

import React from 'react'
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/shared/components/ui/card'
import { Badge } from '@/shared/components/ui/badge'
import { Sparkles, FileText } from 'lucide-react'
import { GeneratedDocumentField } from '../fields/GeneratedDocumentField'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'

interface GeneratedFormsSectionProps {
  items: any[];
  onOpenWorkspace: (templateCode: string, contextId?: string) => void;
  onSubmitRequirement?: (requirementId: string, documentId?: string, userInput?: any) => Promise<void>;
  checkableType?: string;
  checkableId?: string;
  moduleCode?: string;
  readonly?: boolean;
}

export function GeneratedFormsSection({
  items,
  onOpenWorkspace,
  onSubmitRequirement,
  checkableType,
  checkableId,
  moduleCode,
  readonly = false
}: GeneratedFormsSectionProps) {
  if (items.length === 0) return null;
  const t = useAppTranslation('employment');
  const translateTitle = (item: any) =>
    item?.chkCode ? t(`${item.chkCode}.title`, item.title || item.label || item.chkCode) : (item?.title || item?.label || item?.chkCode);
  const translateDesc = (item: any) =>
    item?.chkCode ? t(`${item.chkCode}.description`, item.description || '') : (item?.description || '');

  // Use the authoritative `isSatisfied` field from the checklist DTO — single source of truth
  const completedCount = items.filter(item => item.isSatisfied === true).length;

  return (
    <Card className="border-info/80 dark:border-info/40 bg-gradient-to-br from-info-soft/20 via-card to-card shadow-sm overflow-hidden">
      <CardHeader className="border-b border-info dark:border-info/30 pb-4">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-lg bg-info-soft text-info-soft-foreground dark:bg-info-soft dark:text-info-soft-foreground">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <CardTitle className="text-base font-bold text-foreground">
                Generated Forms & Statutory Documents
              </CardTitle>
              <CardDescription className="text-xs">
                Official legal templates projected & compiled via the Docx Engine Service
              </CardDescription>
            </div>
          </div>

          <Badge variant="outline" className="bg-info-soft text-info-soft-foreground border-info dark:bg-info-soft dark:text-info-soft-foreground font-mono text-xs">
            {completedCount} of {items.length} Finalized
          </Badge>
        </div>
      </CardHeader>

      <CardContent className="pt-5 space-y-4">
        <div className="grid gap-4">
          {items.map((item) => (
            <GeneratedDocumentField
              key={item.virtualKey || item.ruleId}
              ruleId={item.ruleId}
              title={translateTitle(item)}
              description={translateDesc(item)}
              isMandatory={item.isMandatory}
              inputSchema={item.inputSchema}
              generatedDocInfo={item.generatedDocInfo}
              submission={item.submission}
              onOpenWorkspace={(templateCode) => onOpenWorkspace(templateCode, item.contextId)}
              onSubmitRequirement={onSubmitRequirement}
              checkableType={checkableType}
              checkableId={checkableId}
              moduleCode={moduleCode}
              readonly={readonly}
              isSatisfied={item.isSatisfied}
            />
          ))}
        </div>
      </CardContent>
    </Card>
  )
}
