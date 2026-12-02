import { NextRequest, NextResponse } from 'next/server'
import { withRequestContext } from '@/app/api/_server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { RecordMutationUseCase } from '@/application/use-cases/mutation/RecordMutationUseCase'
import { z } from 'zod'

const MutationShareSchema = z.object({
  share_id: z.string().optional(),
  original_owner_id: z.string().optional(),
  mutated_acres: z.string().or(z.number()).transform((val) => String(val)),
  share_register_id: z.string().optional(),
})

const RecordMutationSchema = z.object({
  proposal_id: z.string().optional(),
  mutation_no: z.string().min(1, 'mutation_no is required'),
  mutation_date: z.string().optional(),
  mutation_type: z.string().optional(),
  ecl_owner_id: z.string().optional(),
  total_area_mutated: z.string().or(z.number()).optional(),
  mutation_mode: z.string().optional(),
  status: z.string().optional(),
  remarks: z.string().optional().nullable(),
  mutation_order_file_id: z.string().optional().nullable(),
  entry_by: z.string().min(1, 'entry_by is required'),
  mutation_shares: z.array(MutationShareSchema).min(1, 'At least one mutation share is required'),
})

export async function POST(request: NextRequest) {
  return withRequestContext(request, async () => {
    const auth = await authorizeApi([
      'mutation.record',
      'land_acquisition.edit',
      'proposal.edit',
    ])
    if (!auth.success) return auth.response

    try {
      const body = await request.json()
      const parsed = RecordMutationSchema.safeParse(body)
      if (!parsed.success) {
        return NextResponse.json(
          { error: 'Validation failed', details: parsed.error.issues },
          { status: 400 }
        )
      }

      const useCase = new RecordMutationUseCase()
      const res = await useCase.execute(parsed.data)

      if (res.isFailure) {
        return NextResponse.json({ error: res.error }, { status: 400 })
      }

      return NextResponse.json({
        success: true,
        data: res.value,
      })
    } catch (error: any) {
      console.error('Error recording mutation:', error)
      return NextResponse.json(
        { error: 'Internal server error' },
        { status: 500 }
      )
    }
  })
}
