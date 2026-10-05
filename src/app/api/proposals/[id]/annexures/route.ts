import { NextRequest, NextResponse } from 'next/server';
import { authorizeApi } from '@/core/authorization/middleware/authorize';
import { withRequestContext } from '@/app/api/_server';
import { priorPurchaseResolutionService } from '@/application/services/PriorPurchaseResolutionService';
import { db } from '@/lib/db';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  return withRequestContext(request, async () => {
    const auth = await authorizeApi('proposal.view');
    if (!auth.success) return auth.response;

    try {
      const { id } = await params;

      // Verify proposal exists
      const proposal = await db.acq_proposal.findFirst({
        where: {
          OR: [{ proposal_id: id }, { proposal_no: id }]
        },
        select: { proposal_id: true, proposal_no: true }
      });

      if (!proposal) {
        return NextResponse.json({ error: 'Proposal not found' }, { status: 404 });
      }

      const summary = await priorPurchaseResolutionService.buildAnnexureSummary(proposal.proposal_id);

      return NextResponse.json({
        success: true,
        proposal_id: proposal.proposal_id,
        proposal_no: proposal.proposal_no,
        data: summary
      }, { status: 200 });
    } catch (error: any) {
      console.error('[Annexures API] Error fetching annexure summary:', error);
      return NextResponse.json({ error: error.message || 'Internal server error' }, { status: 500 });
    }
  });
}
