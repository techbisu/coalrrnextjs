/**
 * onClaimPaymentEligible.reaction
 *
 * Background reaction triggered on CLAIM_PAYMENT_ELIGIBLE or CLAIM_STATE_CHANGED (to PaymentEligible).
 * Extracts claim and proposal information and executes claimant promotion into the PAF census.
 */
import type { OnClaimPaymentEligibleHandler } from '@/modules/paf/handlers/OnClaimPaymentEligibleHandler'

let _handler: OnClaimPaymentEligibleHandler | null = null

export function setOnClaimPaymentEligibleHandler(handler: OnClaimPaymentEligibleHandler | null) {
  _handler = handler
}

export async function getOnClaimPaymentEligibleHandler(): Promise<OnClaimPaymentEligibleHandler> {
  if (!_handler) {
    const { onClaimPaymentEligibleHandler } = await import('@/infrastructure/di/modules/paf.di')
    _handler = onClaimPaymentEligibleHandler
  }
  return _handler
}

export async function onClaimPaymentEligibleReaction(
  payload: any,
  handler?: OnClaimPaymentEligibleHandler
): Promise<void> {
  const h = handler || (await getOnClaimPaymentEligibleHandler())

  const claimId = String(
    payload?.entity_id ||
    payload?.data?.claim_id ||
    payload?.data?.claimId ||
    payload?.claim_id ||
    ''
  )

  const proposalId = String(
    payload?.data?.proposal_id ||
    payload?.data?.proposalId ||
    payload?.proposal_id ||
    ''
  )

  const projCd = payload?.data?.proj_cd || payload?.proj_cd
  const actorUserId = String(
    payload?.user_id ||
    payload?.data?.actor_user_id ||
    payload?.data?.actor ||
    'system'
  )

  const pan = payload?.data?.pan
  const panHash = payload?.data?.pan_hash
  const panLast4 = payload?.data?.pan_last4
  const ownerId = payload?.data?.owner_id

  if (!claimId) {
    console.warn('[onClaimPaymentEligibleReaction] Missing claim_id in payload, skipping')
    return
  }

  const result = await h.execute({
    claim_id: claimId,
    proposal_id: proposalId,
    proj_cd: projCd,
    actor_user_id: actorUserId,
    pan,
    pan_hash: panHash,
    pan_last4: panLast4,
    owner_id: ownerId,
  })

  if (result.isFailure) {
    console.error('[onClaimPaymentEligibleReaction] Promotion failed:', result.error)
    throw new Error(`Promotion failed: ${result.error}`)
  }

  console.log('[onClaimPaymentEligibleReaction] Successfully promoted claimant to PAF:', result.value.paf_id)
}
