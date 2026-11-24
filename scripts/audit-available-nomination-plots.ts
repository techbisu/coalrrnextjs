import 'dotenv/config'
import { createRawPrismaClient } from '../src/lib/prisma-client'
import { IdentityCryptoService } from '../src/core/security/IdentityCryptoService'

async function runAudit() {
  const db = createRawPrismaClient()
  try {
    // 1. Land owners
    const owners: any[] = await db.$queryRawUnsafe(`
      SELECT 
        lo.owner_id,
        lo.full_name,
        lo.owner_code,
        lo.owner_type,
        lo.pan_last4,
        lo.pan_hash,
        lo.village_lgd,
        lo.present_address
      FROM master.land_owner lo
      ORDER BY lo.full_name
    `)

    // 2. Citizen accounts
    const citizenAccounts: any[] = await db.$queryRawUnsafe(`
      SELECT 
        ca.id as citizen_id,
        ca.owner_id,
        ca.pan_hash,
        ca.full_name,
        ca.kyc_status,
        ca.status,
        ca.mobile_number_enc,
        ca.mobile_hash
      FROM citizen.account ca
    `)

    // 3. Share register
    const shares: any[] = await db.$queryRawUnsafe(`
      SELECT 
        sr.share_reg_id,
        sr.proposal_id,
        p.proposal_no,
        p.proj_cd,
        pr.proj_nm as proj_name,
        sr.schedule_id,
        sr.plot_id,
        lp.plot_number,
        lp.bata_no,
        m.mouza_en,
        sr.khatian_id,
        k.khatian_no,
        sr.owner_id,
        lo.full_name as owner_name,
        lo.pan_hash as owner_pan_hash,
        lo.pan_last4 as owner_pan_last4,
        sr.share_id,
        COALESCE(ks.share_acres, 0) as khatian_share_acres,
        sr.share_status,
        sr.claim_id,
        fic.claim_code,
        fic.state as claim_state,
        fic.ecl_approval_status
      FROM claims.share_register sr
      LEFT JOIN acquisition.acq_proposal p ON sr.proposal_id = p.proposal_id
      LEFT JOIN master.project pr ON p.proj_cd = pr.proj_cd
      LEFT JOIN master.land_plot lp ON sr.plot_id = lp.plot_id
      LEFT JOIN master.mouza m ON lp.mouza_lgd = m.mouza_lgd
      LEFT JOIN master.land_owner lo ON sr.owner_id = lo.owner_id
      LEFT JOIN master.khatian k ON sr.khatian_id = k.khatian_id
      LEFT JOIN master.khatian_share ks ON sr.share_id = ks.share_id
      LEFT JOIN claims.form_i_claim fic ON sr.claim_id = fic.id
      ORDER BY sr.owner_id, sr.share_reg_id
    `)

    // 4. Nominee pool contributions
    const contributions: any[] = await db.$queryRawUnsafe(`
      SELECT 
        npc.id,
        npc.pool_id,
        npc.share_reg_id,
        npc.share_acres,
        npc.status as contrib_status,
        npc.nomination_source,
        npc.owner_id,
        npc.plot_id,
        npc.form_i_claim_id,
        npc.revoked_reason,
        np.proj_cd,
        np.nominee_name,
        np.nominee_pan_last4,
        np.nominee_pan_hash,
        np.status as pool_status,
        np.threshold_met,
        np.apply_button_unlocked
      FROM employment.nominee_pool_contribution npc
      JOIN employment.nominee_pool np ON npc.pool_id = np.pool_id
    `)

    // 5. Entitlement ledger
    const ledger: any[] = await db.$queryRawUnsafe(`
      SELECT 
        el.entry_id,
        el.owner_id,
        el.payee_pan_hash as pan_hash,
        el.delta_type,
        el.job_delta as job_count,
        el.area_delta_acres as area_acres,
        el.nominee_pool_id,
        el.share_reg_id,
        el.job_serial_code
      FROM disbursement.entitlement_ledger el
    `)

    // 6. Applications
    const applications: any[] = await db.$queryRawUnsafe(`
      SELECT 
        app.application_id,
        app.application_code,
        app.proj_cd,
        app.pool_id,
        app.nominee_name,
        app.nominee_pan_hash,
        app.state,
        app.job_serial_no,
        app.job_serial_code
      FROM employment.application app
    `)

    // Citizen map
    const citizenByOwnerId = new Map<string, any>()
    const citizenByPanHash = new Map<string, any>()
    const citizenByName = new Map<string, any>()

    for (const ca of citizenAccounts) {
      let mobile: string | null = null
      if (ca.mobile_number_enc) {
        try {
          mobile = IdentityCryptoService.decrypt(ca.mobile_number_enc)
        } catch {}
      }
      const item = { ...ca, mobile }
      if (ca.owner_id) citizenByOwnerId.set(ca.owner_id, item)
      if (ca.pan_hash) citizenByPanHash.set(ca.pan_hash, item)
      if (ca.full_name) citizenByName.set(ca.full_name.trim().toLowerCase(), item)
    }

    // Mapping structures
    const contribByShare = new Map<string, any[]>()
    for (const c of contributions) {
      if (!contribByShare.has(c.share_reg_id)) contribByShare.set(c.share_reg_id, [])
      contribByShare.get(c.share_reg_id)!.push(c)
    }

    const ledgerByPan = new Map<string, any[]>()
    const ledgerByOwner = new Map<string, any[]>()
    const ledgerByShare = new Map<string, any[]>()
    for (const l of ledger) {
      if (l.pan_hash) {
        if (!ledgerByPan.has(l.pan_hash)) ledgerByPan.set(l.pan_hash, [])
        ledgerByPan.get(l.pan_hash)!.push(l)
      }
      if (l.owner_id) {
        if (!ledgerByOwner.has(l.owner_id)) ledgerByOwner.set(l.owner_id, [])
        ledgerByOwner.get(l.owner_id)!.push(l)
      }
      if (l.share_reg_id) {
        if (!ledgerByShare.has(l.share_reg_id)) ledgerByShare.set(l.share_reg_id, [])
        ledgerByShare.get(l.share_reg_id)!.push(l)
      }
    }

    const sharesByOwner = new Map<string, any[]>()
    for (const s of shares) {
      const oid = s.owner_id || 'UNASSIGNED'
      if (!sharesByOwner.has(oid)) sharesByOwner.set(oid, [])
      sharesByOwner.get(oid)!.push(s)
    }

    console.log('Total Land Owners:', owners.length)
    console.log('Total Shares:', shares.length)
    console.log('Total Active/Consumed Contributions:', contributions.length)

    const ownerReports: any[] = []

    for (const owner of owners) {
      const ownerShares = sharesByOwner.get(owner.owner_id) || []
      const citizen = citizenByOwnerId.get(owner.owner_id) || 
                      (owner.pan_hash ? citizenByPanHash.get(owner.pan_hash) : null) ||
                      citizenByName.get(owner.full_name.trim().toLowerCase())

      const ownerLedger = [
        ...(owner.pan_hash ? (ledgerByPan.get(owner.pan_hash) || []) : []),
        ...(ledgerByOwner.get(owner.owner_id) || [])
      ]
      const hasJobConsumed = ownerLedger.some(l => l.delta_type === 'JOB_CONSUMED')

      let totalVerifiedAcres = 0
      let totalPledgedAcres = 0
      let totalMonetaryExhaustedAcres = 0
      const plotDetails: any[] = []

      for (const share of ownerShares) {
        const shareAcres = Number(share.khatian_share_acres || 0)
        const shareContribs = contribByShare.get(share.share_reg_id) || []
        const activePledged = shareContribs
          .filter(c => c.contrib_status === 'ACTIVE' || c.contrib_status === 'CONSUMED')
          .reduce((sum, c) => sum + Number(c.share_acres || 0), 0)

        const isMonetaryExhausted = share.share_status === 'EXHAUSTED_MONETARY' || 
          (ledgerByShare.get(share.share_reg_id) || []).some(l => l.delta_type === 'AREA_EXHAUSTED_MONETARY')

        const availableAcres = Math.max(0, isMonetaryExhausted ? 0 : (shareAcres - activePledged))

        totalVerifiedAcres += shareAcres
        totalPledgedAcres += activePledged
        if (isMonetaryExhausted) totalMonetaryExhaustedAcres += shareAcres

        plotDetails.push({
          share_reg_id: share.share_reg_id,
          proposal_no: share.proposal_no,
          proj_cd: share.proj_cd,
          proj_name: share.proj_name,
          plot_number: share.plot_number + (share.bata_no ? `/${share.bata_no}` : ''),
          khatian_no: share.khatian_no,
          mouza_en: share.mouza_en,
          share_acres: shareAcres,
          share_status: share.share_status,
          claim_code: share.claim_code,
          claim_state: share.claim_state,
          ecl_approval_status: share.ecl_approval_status,
          active_pledged_acres: activePledged,
          is_monetary_exhausted: isMonetaryExhausted,
          available_unpledged_acres: availableAcres,
          contributions: shareContribs.map(c => ({
            pool_id: c.pool_id,
            nominee_name: c.nominee_name,
            contrib_acres: Number(c.share_acres),
            status: c.contrib_status,
            pool_status: c.pool_status
          }))
        })
      }

      const availableUnpledgedAcres = Math.max(0, totalVerifiedAcres - totalPledgedAcres - totalMonetaryExhaustedAcres)

      let eligibility = 'INELIGIBLE_ZERO_ACRE'
      if (hasJobConsumed) {
        eligibility = 'INELIGIBLE_ALREADY_EMPLOYED'
      } else if (availableUnpledgedAcres >= 2.0000) {
        eligibility = 'READY_FOR_SOLO_NOMINATION'
      } else if (availableUnpledgedAcres > 0.0000) {
        eligibility = 'READY_FOR_JOINT_POOLING'
      }

      ownerReports.push({
        owner_id: owner.owner_id,
        full_name: owner.full_name,
        owner_code: owner.owner_code,
        pan_last4: owner.pan_last4,
        mobile: citizen?.mobile || 'N/A',
        citizen_id: citizen?.citizen_id || 'N/A',
        kyc_status: citizen?.kyc_status || 'N/A',
        total_plots: ownerShares.length,
        total_share_acres: Number(totalVerifiedAcres.toFixed(4)),
        total_pledged_acres: Number(totalPledgedAcres.toFixed(4)),
        total_monetary_exhausted: Number(totalMonetaryExhaustedAcres.toFixed(4)),
        available_unpledged_acres: Number(availableUnpledgedAcres.toFixed(4)),
        has_job_consumed: hasJobConsumed,
        eligibility,
        plots: plotDetails
      })
    }

    console.log('\n--- SUMMARY REPORT ---')
    console.log(JSON.stringify(ownerReports, null, 2))

  } finally {
    await db.$disconnect()
  }
}

runAudit().catch(console.error)
