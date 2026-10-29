import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result } from '@/core/result/Result'
import { Decimal } from 'decimal.js'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'
import { INomineePoolRepository } from '@/modules/employment/interfaces/INomineePoolRepository'
import { CreateNomineePoolInput, CreateNomineePoolSchema } from '@/shared/schemas/nominee-pool.schema'
import { employmentConfig } from '@/core/config/employment.config'

export interface CreateNomineePoolRequest extends CreateNomineePoolInput {
  actor_id: string
}

export class CreateNomineePoolUseCase implements IUseCase<CreateNomineePoolRequest, any> {
  constructor(private readonly poolRepository: INomineePoolRepository) {}

  async execute(request: CreateNomineePoolRequest): Promise<Result<any>> {
    try {
      const parsed = CreateNomineePoolSchema.safeParse(request)
      if (!parsed.success) {
        return Result.fail(parsed.error.issues[0]?.message || 'validation.required')
      }
      const data = parsed.data

      // ── 1. Derive Canonical PAN Hash ──────────────────────────────────────
      let nomineePanHash = data.nominee_pan_hash
      let panLast4 = nomineePanHash ? nomineePanHash.slice(-4) : undefined
      const candidateHashes: string[] = []

      if (data.nominee_pan) {
        const cleanPan = data.nominee_pan.trim().toUpperCase()
        const canonicalPanHash = IdentityCryptoService.hashPAN(cleanPan)
        if (canonicalPanHash) {
          nomineePanHash = canonicalPanHash
          panLast4 = cleanPan.slice(-4)
          candidateHashes.push(canonicalPanHash)
        }
      } else if (nomineePanHash) {
        candidateHashes.push(nomineePanHash)
      }

      if (!nomineePanHash) {
        return Result.fail('employment.missing_pan')
      }

      // ── 2. Arbitrary-Precision Land Arithmetic & 2.0000-Acre Threshold ────
      let totalAcres = new Decimal(0)
      const shareSet = new Set<string>()

      for (const contrib of data.contributions) {
        if (shareSet.has(contrib.share_reg_id)) {
          return Result.fail('employment.duplicate_contributing_share')
        }
        shareSet.add(contrib.share_reg_id)

        const shareDec = new Decimal(contrib.share_acres.toString())
        if (shareDec.lte(0)) {
          return Result.fail('validation.positive_number')
        }
        totalAcres = totalAcres.add(shareDec)
      }

      // Enforce 4 decimal places
      totalAcres = new Decimal(totalAcres.toFixed(4))
      const minThreshold = new Decimal(employmentConfig.minPoolAcreage.toFixed(4))

      if (totalAcres.lt(minThreshold)) {
        return Result.fail('employment.insufficient_pooled_acreage')
      }

      // ── 3. BR-1 Statutory Lifetime Gate (One Job per PAN) ─────────────────
      // a. Check if PAN has already consumed a job in entitlement_ledger
      const consumedJob = await this.poolRepository.hasCandidateJobConsumed(candidateHashes)
      if (consumedJob) {
        return Result.fail('employment.pan_already_employed')
      }

      // b. Check if PAN has an appointed application in employment.application
      const appointedApp = await this.poolRepository.hasCandidateAppointedApplication(candidateHashes)
      if (appointedApp) {
        return Result.fail('employment.pan_already_employed')
      }

      // c. Check if PAN already has an active nominee pool
      const existingPool = await this.poolRepository.hasActiveNomineePoolForCandidates(candidateHashes)
      if (existingPool) {
        return Result.fail('employment.duplicate_nominee_pool')
      }

      // d. Nominee must be an adult family member (>= 18 years of age)
      if (data.nominee_age !== undefined && data.nominee_age < 18) {
        return Result.fail('employment.nominee_underage')
      }

      const pafMemberUnderage = await this.poolRepository.isPafMemberUnderage(candidateHashes)
      if (pafMemberUnderage) {
        return Result.fail('employment.nominee_underage')
      }

      // ── 4. Double-Pledge Prevention ───────────────────────────────────────
      for (const contrib of data.contributions) {
        const activeContribution = await this.poolRepository.findActiveContributionByShare(contrib.share_reg_id)
        if (activeContribution) {
          return Result.fail('employment.share_already_pledged')
        }
      }

      // ── 5. BR-2 XOR Burn Rule (Monetary In-Lieu Pre-Check) ────────────────
      for (const contrib of data.contributions) {
        const exhaustedCheck = await this.poolRepository.isShareMonetaryExhausted(contrib.share_reg_id)
        if (exhaustedCheck.isExhausted) {
          if (exhaustedCheck.reason === 'OPTED_MONETARY_IN_LIEU') {
            return Result.fail('employment.monetary_in_lieu_opted')
          }
          return Result.fail('employment.share_monetary_exhausted')
        }
      }

      // ── 6. Atomic Persistence ─────────────────────────────────────────────
      const contributionsData = data.contributions.map((c) => ({
        share_reg_id: c.share_reg_id,
        share_acres: new Decimal(c.share_acres.toString()),
        owner_id: c.owner_id,
        plot_id: c.plot_id,
        form_i_claim_id: c.form_i_claim_id,
      }))

      const createdPool = await this.poolRepository.createNomineePoolWithContributions({
        proj_cd: data.proj_cd,
        nominee_name: data.nominee_name,
        nominee_pan_hash: nomineePanHash!,
        nominee_pan_last4: panLast4,
        relationship_with_landloser: data.relationship_with_landloser,
        owner_id: data.owner_id,
        pooled_acreage: totalAcres,
        threshold_met: true,
        apply_button_unlocked: true,
        status: employmentConfig.poolStatuses.THRESHOLD_MET,
        entry_by: request.actor_id,
        contributions: contributionsData,
      })

      return Result.ok(createdPool)
    } catch (error: any) {
      return Result.fail(error.message || 'employment.failed_to_create_pool')
    }
  }
}

export { CreateNomineePoolUseCase as RegisterNomineePoolUseCase }
