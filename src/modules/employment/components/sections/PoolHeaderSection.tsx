import React from 'react';
import { Badge } from '@/shared/components/ui/badge';
import { Button } from '@/shared/components/ui/button';
import { PlusCircle } from 'lucide-react';
import { PoolProgressBar } from './PoolProgressBar';
import { employmentConfig } from '@/core/config/employment.config';

interface Pool {
  id: string;
  nominee_name: string;
  nominee_pan_hash?: string;
  nominee_aadhaar_hash?: string;
  pooled_acreage: number | string;
  status: string;
}

interface PoolHeaderSectionProps {
  pool: Pool;
  onAddContribution?: () => void;
}

export function PoolHeaderSection({ pool, onAddContribution }: PoolHeaderSectionProps) {
  const pooled = typeof pool.pooled_acreage === 'string' ? parseFloat(pool.pooled_acreage) : pool.pooled_acreage;
  
  // Format masked ID
  const hash = pool.nominee_pan_hash || pool.nominee_aadhaar_hash;
  const maskedId = hash ? `****${hash.slice(-4)}` : 'N/A';

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'THRESHOLD_MET': return 'bg-success/10 hover:bg-brand';
      case 'CONSUMED': return 'bg-info-solid hover:bg-info';
      case 'FORMING': return 'bg-warning text-warning-foreground hover:bg-brand';
      default: return 'bg-muted-foreground hover:bg-muted-foreground/90';
    }
  };

  return (
    <div className="bg-card text-card-foreground border rounded-lg p-6 space-y-6 shadow-sm">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-2xl font-bold">{pool.nominee_name}</h2>
          <p className="text-sm text-muted-foreground mt-1">PAN: {maskedId}</p>
        </div>
        <div className="flex items-center gap-3">
          <Badge className={getStatusColor(pool.status)}>
            {pool.status.replace('_', ' ')}
          </Badge>
          {onAddContribution && (
            <Button onClick={onAddContribution} size="sm">
              <PlusCircle className="w-4 h-4 mr-2" />
              Add Form-A Contribution
            </Button>
          )}
        </div>
      </div>
      
      <div className="max-w-2xl">
        <PoolProgressBar pooled={pooled} threshold={employmentConfig.minPoolAcreage} status={pool.status} />
      </div>
    </div>
  );
}
