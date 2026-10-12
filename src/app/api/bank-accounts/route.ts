import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { withRequestContext } from '@/app/api/_server'
import { BankAccountCreateSchema } from '@/shared/schemas/bank-account.schema'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'
import { Container } from '@/infrastructure/di/Container'

export async function GET(request: NextRequest) {
  return withRequestContext(request, async () => {
    const auth = await authorizeApi(['bank_account.view', 'payroll.view', 'claim.view'])
    if (!auth.success) return auth.response

    try {
      const url = new URL(request.url)
      const panParam = url.searchParams.get('pan')
      let panHash = url.searchParams.get('pan_hash')

      if (panParam && !panHash) {
        panHash = IdentityCryptoService.hashPAN(panParam.toUpperCase())
      }

      if (!panHash) {
        return NextResponse.json({ error: 'Missing pan or pan_hash parameter' }, { status: 400 })
      }

      const accounts = await db.bank_account.findMany({
        where: {
          pan_hash: panHash,
          is_active: true,
        },
        orderBy: [{ is_primary: 'desc' }, { entry_ts: 'desc' }],
      })

      return NextResponse.json({
        success: true,
        data: accounts.map((acc) => ({
          account_id: acc.account_id,
          pan_last4: acc.pan_last4,
          account_number_mask: acc.account_number_mask,
          account_holder_name: acc.account_holder_name,
          ifsc_code: acc.ifsc_code,
          bank_name: acc.bank_name,
          branch_name: acc.branch_name,
          account_type: acc.account_type,
          verification_file_id: acc.verification_file_id,
          is_verified: acc.is_verified,
          is_primary: acc.is_primary,
        })),
      })
    } catch (error: any) {
      console.error('Error fetching bank accounts:', error)
      return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
    }
  })
}

export async function POST(request: NextRequest) {
  return withRequestContext(request, async () => {
    const auth = await authorizeApi(['bank_account.create', 'payroll.edit', 'claim.edit'])
    if (!auth.success) return auth.response

    try {
      const body = await request.json()
      const parsed = BankAccountCreateSchema.safeParse(body)
      if (!parsed.success) {
        return NextResponse.json(
          { error: 'Validation failed', details: parsed.error.flatten() },
          { status: 400 }
        )
      }

      const input = parsed.data
      let panHash = input.pan_hash
      let panLast4 = 'XXXX'

      if (input.pan) {
        const cleanPan = input.pan.toUpperCase()
        panHash = IdentityCryptoService.hashPAN(cleanPan)
        panLast4 = IdentityCryptoService.panLast4(cleanPan) || cleanPan.slice(-4)
      }

      if (!panHash) {
        return NextResponse.json({ error: 'Unable to resolve PAN identity' }, { status: 400 })
      }

      const cleanAccountNo = input.account_number.trim()
      const mask = cleanAccountNo.length > 4
        ? `XXXX-XXXX-${cleanAccountNo.slice(-4)}`
        : `XXXX-${cleanAccountNo}`
      const encToken = IdentityCryptoService.encrypt(cleanAccountNo) || cleanAccountNo
      const accEncBuffer = Buffer.from(encToken, 'utf-8')
      const nowEpoch = BigInt(Math.floor(Date.now() / 1000))

      const existing = await db.bank_account.findFirst({
        where: {
          pan_hash: panHash,
          account_number_mask: mask,
          is_active: true,
        },
      })

      let resultAccount
      if (existing) {
        resultAccount = await db.bank_account.update({
          where: { account_id: existing.account_id },
          data: {
            account_holder_name: input.account_holder_name.trim(),
            account_number_enc: accEncBuffer,
            ifsc_code: input.ifsc_code.toUpperCase(),
            bank_name: input.bank_name?.trim() || existing.bank_name,
            branch_name: input.branch_name?.trim() || existing.branch_name,
            account_type: input.account_type,
            verification_file_id: input.verification_file_id || existing.verification_file_id,
            is_verified: !!(input.verification_file_id || existing.verification_file_id),
            is_primary: input.is_primary,
            updt_by: auth.user?.id || 'system',
            updt_ts: nowEpoch,
          },
        })
      } else {
        resultAccount = await db.bank_account.create({
          data: {
            pan_hash: panHash,
            pan_last4: panLast4,
            account_number_enc: accEncBuffer,
            account_number_mask: mask,
            account_holder_name: input.account_holder_name.trim(),
            ifsc_code: input.ifsc_code.toUpperCase(),
            bank_name: input.bank_name?.trim() || null,
            branch_name: input.branch_name?.trim() || null,
            account_type: input.account_type,
            source: 'PAYROLL_M4',
            verification_file_id: input.verification_file_id || null,
            is_verified: !!input.verification_file_id,
            is_primary: input.is_primary,
            entry_by: auth.user?.id || 'system',
            entry_ts: nowEpoch,
          },
        })
      }

      // Audit log entry
      try {
        await Container.auditService.logCustomAction({
          activity: `${existing ? 'Updated' : 'Created'} bank account (${mask}) for PAN hash ${panHash.slice(0, 10)}...`,
          userId: auth.user?.id || 'system',
        })
      } catch (auditErr) {
        console.warn('Audit log failed for bank_account:', auditErr)
      }

      return NextResponse.json(
        {
          success: true,
          data: {
            account_id: resultAccount.account_id,
            pan_last4: resultAccount.pan_last4,
            account_number_mask: resultAccount.account_number_mask,
            account_holder_name: resultAccount.account_holder_name,
            ifsc_code: resultAccount.ifsc_code,
            bank_name: resultAccount.bank_name,
            branch_name: resultAccount.branch_name,
            account_type: resultAccount.account_type,
            verification_file_id: resultAccount.verification_file_id,
            is_verified: resultAccount.is_verified,
            is_primary: resultAccount.is_primary,
          },
        },
        { status: 201 }
      )
    } catch (error: any) {
      console.error('Error creating/updating bank account:', error)
      return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
    }
  })
}
