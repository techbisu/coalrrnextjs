import * as z from 'zod'

export const UPPER_SNAKE_CASE_ROLE_REGEX = /^[A-Z][A-Z0-9_]*$/

export const roleSchema = z.object({
  name: z
    .string()
    .min(2, 'validation.role_name_min_length')
    .regex(UPPER_SNAKE_CASE_ROLE_REGEX, 'validation.role_name_upper_snake_case'),
  display_name: z.string().min(2, 'validation.display_name_min_length'),
  description: z.string().optional().or(z.literal('')),
  is_system: z.boolean(),
})

export const updateRoleSchema = z.object({
  name: z
    .string()
    .min(2, 'validation.role_name_min_length')
    .regex(UPPER_SNAKE_CASE_ROLE_REGEX, 'validation.role_name_upper_snake_case')
    .optional(),
  display_name: z.string().min(2, 'validation.display_name_min_length').optional(),
  description: z.string().optional().or(z.literal('')),
})
