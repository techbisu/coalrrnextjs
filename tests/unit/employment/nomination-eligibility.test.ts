import { describe, it, expect, vi, beforeEach } from 'vitest';
import { CheckNominationEligibilityUseCase } from '@/application/use-cases/employment/CheckNominationEligibilityUseCase';
import { INomineePoolRepository } from '@/modules/employment/interfaces/INomineePoolRepository';
import { PrismaNomineePoolRepository } from '@/infrastructure/persistence/repositories/PrismaNomineePoolRepository';
import { db } from '@/lib/db';
import { Result } from '@/core/result/Result';

let applications: any[] = [];
let ledgers: any[] = [];
let claimPlots: any[] = [];

vi.mock('@/lib/db', () => {
  return {
    db: {
      application: {
        findFirst: vi.fn(async (args) => {
          const where = args?.where;
          if (!where) return null;
          const targetHash = where.nominee_pan_hash || where.nominee_aadhaar_hash;
          return applications.find(a => 
            (a.nominee_pan_hash === targetHash || a.nominee_aadhaar_hash === targetHash) && 
            (where.state?.in?.includes(a.state) || where.status?.in?.includes(a.status))
          ) || null;
        })
      },
      entitlement_ledger: {
        findFirst: vi.fn(async (args) => {
          const where = args?.where;
          if (!where) return null;
          const orConditions = where.OR || [where];
          return ledgers.find(l => {
            const matchesOr = orConditions.some((cond: any) => 
              cond.payee_pan_hash === l.payee_pan_hash || 
              cond.nominee_aadhaar_hash === l.nominee_aadhaar_hash || 
              cond.share_reg_id === l.share_reg_id ||
              cond.payee_pan_hash === l.nominee_aadhaar_hash // fallback for tests that didn't distinguish
            );
            return matchesOr && l.delta_type === where.delta_type;
          }) || null;
        })
      },
      form_i_claim_plot: {
        findFirst: vi.fn(async (args) => {
          const where = args?.where;
          if (!where) return null;
          return claimPlots.find(p => p.form_i_claim_id === where.form_i_claim_id && (where.opted_monetary_in_lieu ? p.opted_monetary_in_lieu : true)) || null;
        })
      }
    }
  };
});

describe('CheckNominationEligibilityUseCase', () => {
  let useCase: CheckNominationEligibilityUseCase;
  let mockRepo: INomineePoolRepository;

  beforeEach(() => {
    applications = [];
    ledgers = [];
    claimPlots = [];

    mockRepo = new PrismaNomineePoolRepository();
    useCase = new CheckNominationEligibilityUseCase(mockRepo);
    vi.clearAllMocks();
  });

  it('Returns ineligible if share was already exhausted for monetary payout', async () => {
    ledgers.push({
      payee_pan_hash: 'pan-123',
      delta_type: 'AREA_EXHAUSTED_MONETARY'
    });

    const result = await useCase.execute({ nominee_pan_hash: 'pan-123' });
    
    expect(result.isSuccess).toBe(true);
    expect(result.value).toEqual({ eligible: false, reason: 'nomination.share_monetary_exhausted' });
  });

  it('Returns ineligible if nominee PAN already has a job consumed in ledger', async () => {
    ledgers.push({
      payee_pan_hash: 'pan-123',
      delta_type: 'JOB_CONSUMED'
    });

    const result = await useCase.execute({ nominee_pan_hash: 'pan-123' });
    
    expect(result.value).toEqual({ eligible: false, reason: 'nomination.already_employed' });
  });

  it('Returns ineligible if nominee PAN already has an APPOINTED application (canonical employment machine terminal state)', async () => {
    applications.push({
      nominee_aadhaar_hash: 'pan-123',
      // Canonical vocabulary: employmentConfig.appStates.APPOINTED —
      // 'APPROVED' never occurs in this machine (dead-vocabulary check removed).
      state: 'APPOINTED'
    });

    const result = await useCase.execute({ nominee_pan_hash: 'pan-123' });
    
    expect(result.value).toEqual({ eligible: false, reason: 'nomination.already_employed' });
  });

  it('Returns ineligible if claim claimant opted for monetary-in-lieu', async () => {
    claimPlots.push({
      form_i_claim_id: 'claim-1',
      opted_monetary_in_lieu: true
    });

    const result = await useCase.execute({ nominee_pan_hash: 'pan-clean', claim_id: 'claim-1' });
    
    expect(result.value).toEqual({ eligible: false, reason: 'nomination.monetary_in_lieu_opted' });
  });

  it('Returns eligible for non-exhausted, valid tenancy share with clean nominee', async () => {
    claimPlots.push({
      form_i_claim_id: 'claim-clean',
      opted_monetary_in_lieu: false
    });

    const result = await useCase.execute({ nominee_pan_hash: 'pan-clean', claim_id: 'claim-clean' });
    
    expect(result.value).toEqual({ eligible: true });
  });
});
