import { randomUUID } from 'crypto';
import Decimal from 'decimal.js';
import { IUseCase } from '@/core/interfaces/UseCase.interface';
import { Result, Ok, Fail } from '@/core/result/Result';
import { Audit } from '@/core/audit/services/AuditService';
import { db } from '@/lib/db';
import { nowEpoch } from '@/shared/utils/epoch';

export interface MutationShareInput {
  share_id?: string;
  original_owner_id?: string;
  mutated_acres: string | number;
  share_register_id?: string;
}

export interface RecordMutationDTO {
  proposal_id?: string;
  mutation_no: string;
  mutation_date?: string | Date;
  mutation_type?: string;
  ecl_owner_id?: string;
  total_area_mutated?: string | number;
  mutation_mode?: string;
  status?: string;
  remarks?: string | null;
  mutation_order_file_id?: string | null;
  entry_by: string;
  mutation_shares: MutationShareInput[];
}

export interface RecordMutationResult {
  mutation_id: string;
  mutation_no: string;
  status: string;
  total_area_mutated: string;
  share_count: number;
}

export class RecordMutationUseCase
  implements IUseCase<RecordMutationDTO, RecordMutationResult>
{
  async execute(request: RecordMutationDTO): Promise<Result<RecordMutationResult>> {
    const {
      proposal_id,
      mutation_no,
      mutation_date,
      mutation_type = 'BULK',
      ecl_owner_id,
      total_area_mutated,
      mutation_mode,
      status = 'APPLIED',
      remarks,
      mutation_order_file_id,
      entry_by,
      mutation_shares,
    } = request;

    if (!mutation_no) {
      return Fail('mutation_no is required');
    }

    if (!entry_by) {
      return Fail('entry_by is required');
    }

    if (!mutation_shares || mutation_shares.length === 0) {
      return Fail('At least one mutation share is required');
    }

    // Validate total area mutated
    const totalMutated = total_area_mutated != null ? new Decimal(String(total_area_mutated)) : null;
    const shareAcresSum = mutation_shares.reduce(
      (acc, s) => acc.plus(new Decimal(String(s.mutated_acres || 0))),
      new Decimal(0)
    );

    if (totalMutated && totalMutated.lt(shareAcresSum)) {
      return Fail(
        `total_area_mutated (${totalMutated.toFixed(4)}) is less than sum of mutation_shares (${shareAcresSum.toFixed(4)})`
      );
    }

    try {
      const mutationId = randomUUID();
      const entryTs = nowEpoch();

      // 1. Create master.mutation record
      const createdMutation = await db.mutation.create({
        data: {
          mutation_id: mutationId,
          proposal_id: proposal_id || null,
          mutation_no,
          mutation_date: mutation_date ? new Date(mutation_date) : undefined,
          mutation_type,
          ecl_owner_id: ecl_owner_id || null,
          total_area_mutated: total_area_mutated != null ? String(total_area_mutated) : shareAcresSum.toFixed(4),
          mutation_mode: mutation_mode || null,
          status,
          remarks: remarks || null,
          mutation_order_file_id: mutation_order_file_id || null,
          entry_by,
          entry_ts: entryTs,
        },
      });

      // 2. Create master.mutation_share records
      const createdShares = await db.mutation_share.createMany({
        data: mutation_shares.map((share) => ({
          mutation_share_id: randomUUID(),
          mutation_id: mutationId,
          share_id: share.share_id || null,
          original_owner_id: share.original_owner_id || null,
          mutated_acres: String(share.mutated_acres || 0),
          share_register_id: share.share_register_id || null,
          entry_by,
          entry_ts: entryTs,
        })),
      });

      // 3. Audit log
      await Audit.logCustomAction({
        activity: `MUTATION_RECORDED: Mutation ${mutation_no} recorded with ${createdShares.count} share(s), total area ${createdMutation.total_area_mutated} acres`,
        userId: entry_by,
        metadata: {
          mutation_id: mutationId,
          mutation_no,
          proposal_id,
          ecl_owner_id,
          total_area_mutated: createdMutation.total_area_mutated,
          share_count: createdShares.count,
          status,
        },
      }).catch(() => {});

      return Ok({
        mutation_id: mutationId,
        mutation_no,
        status: createdMutation.status,
        total_area_mutated: String(createdMutation.total_area_mutated),
        share_count: createdShares.count,
      });
    } catch (err: any) {
      return Fail(`RECORD_MUTATION_FAILED: ${err.message || String(err)}`);
    }
  }
}
