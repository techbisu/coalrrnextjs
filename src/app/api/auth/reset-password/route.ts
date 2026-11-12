import { NextRequest } from 'next/server'
import { ok, badRequest, serverError } from '../../_lib'
import { ResetPasswordUseCase } from '@/modules/admin/users/application/use-cases/ResetPasswordUseCase'
import { z } from 'zod'

const ResetPasswordSchema = z.object({
  token: z.string(),
  newPassword: z.string().min(8),
})

export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    const parsed = ResetPasswordSchema.safeParse(body)
    if (!parsed.success) {
      return badRequest('Invalid request body: ' + parsed.error.issues.map(i => i.message).join(', '))
    }

    const useCase = new ResetPasswordUseCase()
    const result = await useCase.execute({ token: parsed.data.token, newPassword: parsed.data.newPassword })

    if (!result.isSuccess) {
      return badRequest(result.error || 'Failed to reset password')
    }

    return ok({ message: 'Password has been successfully reset. You can now login.' })
  } catch (error) {
    console.error('Reset Password Error:', error)
    return serverError('Failed to reset password', error instanceof Error ? error.message : String(error))
  }
}
