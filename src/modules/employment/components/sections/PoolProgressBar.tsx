import React from 'react';
import { Progress } from '@/shared/components/ui/progress';
import { Badge } from '@/shared/components/ui/badge';
import { CheckCircle2, Loader2, Archive } from 'lucide-react';
import { cn } from '@/lib/utils';

interface PoolProgressBarProps {
  pooled: number;
  /** Must be supplied by the server component from employmentConfig.minPoolAcreage */
  threshold: number;
  status?: string;
}

const STATUS_CONFIG: Record<string, { bar: string; badge: string; icon: React.ReactNode; label: string }> = {
  FORMING: {
    bar: '[&>div]:bg-warning',
    badge: 'bg-warning-soft text-warning-soft-foreground border-warning',
    icon: <Loader2 className="w-3 h-3 mr-1 animate-spin" />,
    label: 'Accumulating',
  },
  THRESHOLD_MET: {
    bar: '[&>div]:bg-success/10',
    badge: 'bg-success-soft text-success-soft-foreground border-success',
    icon: <CheckCircle2 className="w-3 h-3 mr-1" />,
    label: 'Threshold Met',
  },
  CONSUMED: {
    bar: '[&>div]:bg-muted400',
    badge: 'bg-muted text-muted-foreground border-border',
    icon: <Archive className="w-3 h-3 mr-1" />,
    label: 'Consumed',
  },
};

export function PoolProgressBar({ pooled, threshold, status = 'FORMING' }: PoolProgressBarProps) {
  const percentage = Math.min((pooled / threshold) * 100, 100);
  const cfg = STATUS_CONFIG[status] ?? STATUS_CONFIG.FORMING;

  return (
    <div className="w-full space-y-2">
      <div className="flex justify-between text-sm font-medium">
        <span>{pooled.toFixed(4)} Acres Pooled</span>
        <span className="text-muted-foreground">{threshold.toFixed(4)} Acres Required</span>
      </div>

      <div className="relative">
        <Progress
          value={percentage}
          className={cn('h-3', cfg.bar)}
          role="progressbar"
          aria-valuenow={pooled}
          aria-valuemin={0}
          aria-valuemax={threshold}
          aria-label={`${pooled.toFixed(4)} of ${threshold.toFixed(4)} acres pooled`}
        />
      </div>

      <div className="flex justify-between items-center text-sm">
        <span className="text-muted-foreground">{percentage.toFixed(1)}%</span>
        <Badge variant="outline" className={cn('inline-flex items-center border text-xs font-medium', cfg.badge)}>
          {cfg.icon}
          {cfg.label}
        </Badge>
      </div>
    </div>
  );
}

