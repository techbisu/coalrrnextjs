import React, { useState } from 'react';
import { format } from 'date-fns';
import { Button } from '@/shared/components/ui/button';
import { Badge } from '@/shared/components/ui/badge';
import { DataTable, type Column } from '@/shared/components/coalrr';
import { AuditDetailModal } from './AuditDetailModal';
import { Eye, Plus, Pen, Trash2, Activity } from 'lucide-react';

export const AuditLogTable = ({ data, onPageChange, currentPage, totalRecords, loading }: any) => {
  const [selectedLog, setSelectedLog] = useState<any>(null);

  const getActivityStyle = (activity: string) => {
    const act = activity.toLowerCase();
    if (act.includes('create') || act.includes('insert')) return {
      color: 'text-success-soft-foreground dark:text-success-soft-foreground bg-success-soft dark:bg-success/10 border-success/50 dark:border-success/20',
      icon: <Plus className="w-3 h-3 mr-1" />
    };
    if (act.includes('delete') || act.includes('remove')) return {
      color: 'text-destructive-soft-foreground dark:text-destructive bg-destructive-soft dark:bg-destructive/10 border-destructive/50 dark:border-destructive/20',
      icon: <Trash2 className="w-3 h-3 mr-1" />
    };
    if (act.includes('update') || act.includes('modify')) return {
      color: 'text-info-soft-foreground dark:text-info bg-info-soft dark:bg-info/10 border-info/50 dark:border-info/20',
      icon: <Pen className="w-3 h-3 mr-1" />
    };
    return {
      color: 'text-foreground dark:text-muted-foreground bg-muted dark:bg-muted border-border/50 dark:border-border',
      icon: <Activity className="w-3 h-3 mr-1" />
    };
  };

  const columns: Column<any>[] = [
    {
      key: 'timestamp',
      header: 'TIME',
      render: (log) => {
        if (!log.entry_ts) return <span className="text-muted-foreground">-</span>;
        const date = new Date(log.entry_ts);
        return (
          <div className="flex flex-col gap-0.5">
            <span className="text-foreground dark:text-foreground font-medium text-sm whitespace-nowrap">
              {format(date, 'MMM dd, yyyy')}
            </span>
            <span className="text-muted-foreground dark:text-muted-foreground font-mono text-xs whitespace-nowrap">
              {format(date, 'HH:mm:ss')}
            </span>
          </div>
        );
      },
    },
    {
      key: 'activity',
      header: 'EVENT',
      render: (log) => {
        const style = getActivityStyle(log.activity);
        return (
          <Badge variant="outline" className={`font-medium tracking-wide rounded-md py-1 px-2.5 ${style.color}`}>
            <span className="flex items-center">
              {style.icon}
              {log.activity.toUpperCase()}
            </span>
          </Badge>
        );
      },
    },
    {
      key: 'table',
      header: 'TARGET',
      render: (log) => <span className="text-muted-foreground dark:text-muted-foreground font-medium">{log.table_name || 'N/A'}</span>,
    },
    {
      key: 'actor',
      header: 'ACTOR',
      render: (log) => (
        <div className="flex flex-col gap-0.5">
          <span className="text-foreground dark:text-foreground font-medium">{log.action_by || 'System'}</span>
          <span className="text-xs text-muted-foreground dark:text-muted-foreground font-mono bg-muted dark:bg-muted rounded px-1.5 py-0.5 w-fit">
            {log.ip_address}
          </span>
        </div>
      ),
    },
    {
      key: 'details',
      header: '',
      render: (log) => (
        <div className="flex justify-end pr-4">
          <Button 
            variant="ghost" 
            size="sm"
            onClick={() => setSelectedLog(log)}
            className="text-muted-foreground hover:text-success dark:hover:text-success hover:bg-success-soft dark:hover:bg-success/10 h-8 font-medium transition-colors"
          >
            <Eye className="mr-2 w-4 h-4" />
            View Details
          </Button>
        </div>
      ),
    }
  ];

  return (
    <div className="space-y-4">
      <DataTable
        columns={columns}
        data={data}
        getRowId={(row) => row.id}
        loading={loading}
        serverSide={true}
        totalRecords={totalRecords || 0}
        currentPage={currentPage}
        onPageChange={onPageChange}
        searchable={false}
        pageSize={20}
      />
      <AuditDetailModal 
        isOpen={!!selectedLog} 
        onClose={() => setSelectedLog(null)} 
        log={selectedLog} 
      />
    </div>
  );
};
