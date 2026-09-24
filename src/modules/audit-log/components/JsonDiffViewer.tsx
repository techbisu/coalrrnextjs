import React, { useMemo } from 'react';
import { Badge } from '@/shared/components/ui/badge';

interface JsonDiffViewerProps {
  oldData?: any;
  newData?: any;
}

type DiffStatus = 'added' | 'removed' | 'changed' | 'unchanged';

interface DiffItem {
  key: string;
  oldValue: string;
  newValue: string;
  status: DiffStatus;
}

export const JsonDiffViewer: React.FC<JsonDiffViewerProps> = ({ oldData = {}, newData = {} }) => {
  const diffs = useMemo(() => {
    const oldObj = typeof oldData === 'string' ? JSON.parse(oldData || '{}') : (oldData || {});
    const newObj = typeof newData === 'string' ? JSON.parse(newData || '{}') : (newData || {});

    const allKeys = Array.from(new Set([...Object.keys(oldObj), ...Object.keys(newObj)])).sort();

    return allKeys.map((key): DiffItem => {
      const oldVal = oldObj[key];
      const newVal = newObj[key];
      
      const oldStr = typeof oldVal === 'object' ? JSON.stringify(oldVal) : String(oldVal ?? '');
      const newStr = typeof newVal === 'object' ? JSON.stringify(newVal) : String(newVal ?? '');

      let status: DiffStatus = 'unchanged';
      if (oldVal === undefined && newVal !== undefined) status = 'added';
      else if (oldVal !== undefined && newVal === undefined) status = 'removed';
      else if (oldStr !== newStr) status = 'changed';

      return {
        key,
        oldValue: oldStr,
        newValue: newStr,
        status
      };
    }).filter(d => d.status !== 'unchanged');
  }, [oldData, newData]);

  if (diffs.length === 0) {
    return <div className="text-sm text-muted-foreground italic p-6 text-center bg-muted dark:bg-muted/50">No payload data to display.</div>;
  }

  const isCreateAction = diffs.every(d => d.status === 'added');
  const isDeleteAction = diffs.every(d => d.status === 'removed');

  return (
    <div className="w-full bg-card font-mono text-sm">
      <div className="overflow-x-auto">
      <table className="w-full text-left">
        <thead className="bg-muted border-b border-border dark:bg-muted dark:border-border text-muted-foreground dark:text-muted-foreground">
          <tr>
            <th className="px-4 py-3 font-semibold text-xs tracking-wider w-1/4">FIELD KEY</th>
            <th className="px-4 py-3 font-semibold text-xs tracking-wider w-1/4">STATUS</th>
            {!isCreateAction && <th className="px-4 py-3 font-semibold text-xs tracking-wider w-1/4">PREV VAL</th>}
            {!isDeleteAction && <th className="px-4 py-3 font-semibold text-xs tracking-wider w-1/4">NEW VAL</th>}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {diffs.map(({ key, oldValue, newValue, status }) => (
            <tr key={key} className={status === 'unchanged' ? 'bg-muted/50 dark:bg-muted/20' : 'bg-transparent'}>
              <td className="px-4 py-3 text-foreground dark:text-muted-foreground font-medium text-xs">{key}</td>
              <td className="px-4 py-3">
                {status === 'added' && <Badge variant="outline" className="bg-success-soft text-success-soft-foreground border-success dark:bg-success/10 dark:text-success dark:border-success/20 rounded-sm">++ ADDED</Badge>}
                {status === 'removed' && <Badge variant="outline" className="bg-destructive-soft text-destructive-soft-foreground border-destructive dark:bg-destructive/10 dark:text-destructive dark:border-destructive/20 rounded-sm">-- REMOVED</Badge>}
                {status === 'changed' && <Badge variant="outline" className="bg-info-soft text-info-soft-foreground border-info dark:bg-info/10 dark:text-info dark:border-info/20 rounded-sm">~~ CHANGED</Badge>}
                {status === 'unchanged' && <Badge variant="outline" className="text-muted-foreground border-border dark:border-border rounded-sm">== UNCHANGED</Badge>}
              </td>
              {!isCreateAction && (
                <td className={`px-4 py-3 break-all text-xs ${status === 'removed' || status === 'changed' ? 'bg-destructive-soft/50 text-destructive line-through dark:bg-destructive-soft/30 dark:text-destructive-soft-foreground/70' : 'text-muted-foreground'}`}>
                  {oldValue}
                </td>
              )}
              {!isDeleteAction && (
                <td className={`px-4 py-3 break-all text-xs ${status === 'added' || status === 'changed' ? 'bg-success-soft text-success-soft-foreground font-medium dark:bg-success-soft/30 dark:text-success' : 'text-muted-foreground'}`}>
                  {newValue}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
      </div>
    </div>
  );
};
