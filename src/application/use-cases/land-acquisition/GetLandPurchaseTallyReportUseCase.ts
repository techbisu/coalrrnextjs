/**
 * src/application/use-cases/land-acquisition/GetLandPurchaseTallyReportUseCase.ts
 *
 * Use case to retrieve the Land Purchase Tally & Benefit Reconciliation Report (DEC-41).
 * Adheres strictly to Result<T, E> and Clean Architecture conventions (DEC-2).
 */

import { Result, Ok, Fail } from '@/core/result/Result';
import {
  ILandPurchaseTallyRepository,
  LandPurchaseTallyFilter,
  LandPurchaseTallyReportResult,
} from '@/modules/land-acquisition/interfaces/ILandPurchaseTallyRepository';

export class GetLandPurchaseTallyReportUseCase {
  constructor(private readonly tallyRepo: ILandPurchaseTallyRepository) {}

  async execute(filter: LandPurchaseTallyFilter): Promise<Result<LandPurchaseTallyReportResult, string>> {
    try {
      if (filter.limit !== undefined && (filter.limit <= 0 || filter.limit > 1000)) {
        return Fail('validation.invalid_limit: Limit must be between 1 and 1000');
      }

      if (filter.offset !== undefined && filter.offset < 0) {
        return Fail('validation.invalid_offset: Offset cannot be negative');
      }

      const report = await this.tallyRepo.getTallyReport(filter);
      return Ok(report);
    } catch (error: any) {
      console.error('[GetLandPurchaseTallyReportUseCase] Error generating tally report:', error);
      return Fail(error.message || 'Failed to fetch land purchase tally report');
    }
  }
}
