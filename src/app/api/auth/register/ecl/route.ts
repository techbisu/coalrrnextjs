// POST /api/auth/register/ecl — Public ECL Employee Registration endpoint
import { db } from '@/lib/db'
import { eclRegistrationSchema } from '@/shared/schemas/ecl-registration.schema'
import { RegistrationContactTokenService } from '@/modules/admin/users/application/services/RegistrationContactTokenService'
import { validateCaptchaUseCase } from '@/infrastructure/di/modules/captcha.di'
import { inferScopeFromDesignation } from '@/core/config/user-scope.config'
import { Audit } from '@/core/audit/services/AuditService'
import { ok, badRequest, serverError } from '../../../_lib'
import bcrypt from 'bcrypt'
import type { NextRequest } from 'next/server'

export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    const parsed = eclRegistrationSchema.safeParse(body)
    if (!parsed.success) {
      return badRequest('Validation failed: ' + parsed.error.issues.map((i) => i.message).join(', '))
    }

    const data = parsed.data
    const ipAddress = req.headers.get('x-forwarded-for') || req.headers.get('x-real-ip') || undefined
    const userAgent = req.headers.get('user-agent') || undefined

    // 1. Verify CAPTCHA challenge
    const captchaRes = await validateCaptchaUseCase.execute(
      data.captcha_id,
      data.captcha_solution,
      ipAddress
    )
    if (!captchaRes.valid) {
      return badRequest(captchaRes.reason || 'Invalid or expired CAPTCHA')
    }

    // 2. Verify email and mobile OTP signed tokens
    const isEmailValid = RegistrationContactTokenService.verifyToken(
      data.email_otp_token,
      data.email,
      'email'
    )
    if (!isEmailValid) {
      return badRequest('Email verification token is invalid or expired. Please verify your email again.')
    }

    const isMobileValid = RegistrationContactTokenService.verifyToken(
      data.mobile_otp_token,
      data.mobile,
      'mobile'
    )
    if (!isMobileValid) {
      return badRequest('Mobile verification token is invalid or expired. Please verify your mobile number again.')
    }

    // 3. Check uniqueness constraints in public.user (email, mobile, employee_id, username)
    const normalizedEmail = data.email.trim().toLowerCase()
    const normalizedMobile = data.mobile.trim()
    const normalizedEmpId = data.employee_id.trim().toUpperCase()
    const normalizedUsername = data.username.trim()

    const existingUser = await db.user.findFirst({
      where: {
        OR: [
          { email: { equals: normalizedEmail, mode: 'insensitive' } },
          { mobile: normalizedMobile },
          { employee_id: { equals: normalizedEmpId, mode: 'insensitive' } },
          { username: { equals: normalizedUsername, mode: 'insensitive' } },
        ],
      },
      select: {
        email: true,
        mobile: true,
        employee_id: true,
        username: true,
      },
    })

    if (existingUser) {
      if (existingUser.email && existingUser.email.toLowerCase() === normalizedEmail) {
        return badRequest('An employee account with this email address already exists.')
      }
      if (existingUser.mobile && existingUser.mobile === normalizedMobile) {
        return badRequest('An employee account with this mobile number already exists.')
      }
      if (existingUser.employee_id && existingUser.employee_id.toUpperCase() === normalizedEmpId) {
        return badRequest('An employee account with this Employee ID already exists.')
      }
      if (existingUser.username && existingUser.username.toLowerCase() === normalizedUsername.toLowerCase()) {
        return badRequest('This username is already taken. Please choose another username.')
      }
      return badRequest('An account with these employee credentials already exists.')
    }

    // 4. Resolve scope from designation
    const scope = inferScopeFromDesignation(data.designation)
    if (!scope) {
      return badRequest('Invalid designation for ECL organization scope.')
    }

    // 5. Hash password
    const passwordHash = await bcrypt.hash(data.password, 12)
    const now = new Date()

    // 6. Execute atomic transaction to insert user and user_org_scope
    const newUser = await db.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          name: data.name.trim(),
          email: normalizedEmail,
          mobile: normalizedMobile,
          employee_id: normalizedEmpId,
          username: normalizedUsername,
          password_hash: passwordHash,
          designation: data.designation.trim(),
          is_active: false,
          verified_at: null,
          entry_by: 'self_registration',
          entry_ts: now,
          updt_ts: now,
        },
      })

      await tx.user_org_scope.create({
        data: {
          user_id: user.user_id,
          scope_level: scope,
          area_cd: data.area_cd ? data.area_cd.trim() : null,
          mine_cd: data.mine_cd ? data.mine_cd.trim() : null,
          effective_from: now,
          entry_by: 'self_registration',
        },
      })

      return user
    })

    // 7. Audit log the self-registration action
    await Audit.logCustomAction({
      activity: 'ECL Employee Self-Registration',
      userId: newUser.user_id.toString(),
      ipAddress,
      userAgent,
      metadata: {
        employee_id: normalizedEmpId,
        username: normalizedUsername,
        designation: data.designation,
        scope_level: scope,
        area_cd: data.area_cd || null,
        mine_cd: data.mine_cd || null,
      },
    })

    return ok(
      {
        success: true,
        message:
          'Registration submitted successfully. Your account is pending administrator review and role assignment before you can log in.',
        user_id: newUser.user_id,
      },
      { status: 201 }
    )
  } catch (e) {
    return serverError('Registration failed', e instanceof Error ? e.message : String(e))
  }
}
