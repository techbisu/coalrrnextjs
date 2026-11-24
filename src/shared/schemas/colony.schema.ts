/**
 * Resettlement Colony Validation Schema — Shared Client & Server
 * Per AGENTS.md validation.md: Single source of truth using Zod.
 * Translation keys used for all validation error messages.
 */
import { z } from 'zod';

export const CreateColonySchema = z.object({
  colony_code: z
    .string({ message: 'validation.required' })
    .min(1, 'validation.required')
    .min(3, 'validation.colony_code_min_length')
    .max(30, 'validation.colony_code_max_length')
    .regex(/^[A-Z0-9_-]+$/, 'validation.invalid_colony_code'),

  colony_name: z
    .string({ message: 'validation.required' })
    .min(1, 'validation.required')
    .min(3, 'validation.colony_name_min_length')
    .max(100, 'validation.colony_name_max_length'),

  proj_cd: z
    .string({ message: 'validation.required' })
    .min(1, 'validation.required'),

  mouza_lgd: z.union([
    z
      .number({ message: 'validation.required' })
      .int('validation.integer')
      .min(1, 'validation.positive_integer'),
    z
      .string({ message: 'validation.required' })
      .trim()
      .min(1, 'validation.required')
      .regex(/^[1-9]\d*$/, 'validation.positive_integer')
      .transform((val) => parseInt(val, 10)),
  ]),

  total_plots: z
    .number({ message: 'validation.required' })
    .int('validation.integer')
    .min(1, 'validation.min_plots')
    .max(2000, 'validation.max_plots')
    .default(50),

  is_urban: z.boolean().default(false),
});

export type CreateColonyInput = z.input<typeof CreateColonySchema>;
export type CreateColonyOutput = z.output<typeof CreateColonySchema>;
