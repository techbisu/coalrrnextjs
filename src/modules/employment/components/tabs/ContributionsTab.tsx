import React from 'react';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from '@/shared/components/ui/table';
import { Button } from '@/shared/components/ui/button';
import { Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { StateBadge } from '@/shared/components/coalrr/StateBadge';

interface Contribution {
  id: string;
  claimant_name?: string;
  share_acres: string | number;
  source?: string;
  status?: string;
  revoked_reason?: string;
  claim_code?: string;
  plot_number?: string;
  nominee_pan_last4?: string;
}

interface ContributionsTabProps {
  contributions: Contribution[];
  onRevoke?: (contributionId: string) => void;
  canRevoke?: boolean;
}

export function ContributionsTab({ contributions, onRevoke, canRevoke = false }: ContributionsTabProps) {
  if (!contributions || contributions.length === 0) {
    return (
      <div className="text-center py-10 text-muted-foreground border rounded-lg">
        No contributions found in this pool.
      </div>
    );
  }

  return (
    <div className="border rounded-md overflow-hidden">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Contributor / Claimant</TableHead>
            <TableHead>Nominee PAN</TableHead>
            <TableHead>Plot / Ref</TableHead>
            <TableHead className="text-right">Share (Acres)</TableHead>
            <TableHead>Source</TableHead>
            <TableHead>Status</TableHead>
            {canRevoke && <TableHead className="text-right">Actions</TableHead>}
          </TableRow>
        </TableHeader>
        <TableBody>
          {contributions.map((contrib) => {
            const share = typeof contrib.share_acres === 'string'
              ? parseFloat(contrib.share_acres)
              : contrib.share_acres;

            const status = contrib.status || 'ACTIVE';
            const isActive = status === 'ACTIVE';

            return (
              <TableRow
                key={contrib.id}
                className={cn(!isActive && 'opacity-60 line-through text-muted-foreground')}
              >
                <TableCell className="font-medium">
                  {contrib.claimant_name || 'Unknown Claimant'}
                </TableCell>
                <TableCell className="font-mono text-sm">
                  {contrib.nominee_pan_last4 ? `••••${contrib.nominee_pan_last4}` : '—'}
                </TableCell>
                <TableCell>
                  {contrib.plot_number || contrib.claim_code || 'N/A'}
                </TableCell>
                <TableCell className="text-right">
                  {share.toFixed(4)}
                </TableCell>
                <TableCell>
                  {contrib.source || 'PORTAL'}
                </TableCell>
                <TableCell>
                  <StateBadge state={status} />
                  {contrib.revoked_reason && (
                    <div className="text-xs text-muted-foreground mt-1 no-underline" style={{ textDecoration: 'none' }}>
                      {contrib.revoked_reason.replaceAll('_', ' ')}
                    </div>
                  )}
                </TableCell>
                {canRevoke && (
                  <TableCell className="text-right">
                    {isActive && onRevoke && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => onRevoke(contrib.id)}
                        className="text-destructive hover:text-destructive hover:bg-destructive/10"
                      >
                        <Trash2 className="w-4 h-4 mr-1" />
                        Revoke
                      </Button>
                    )}
                  </TableCell>
                )}
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}


