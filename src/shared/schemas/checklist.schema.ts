import { z } from 'zod';

export const ChecklistQuerySchema = z.object({
  moduleCode: z.string().min(1, 'Module code is required'),
  checkableType: z.string().min(1, 'Checkable type is required'),
  checkableId: z.string().min(1, 'Checkable ID is required'),
});

export const UpdateSubmissionSchema = z.object({
  moduleCode: z.string().min(1, 'Module code is required'),
  chk_id: z.string().optional(),
  requirementId: z.string().optional(),
  checkableType: z.string().min(1, 'Checkable type is required'),
  checkableId: z.string().min(1, 'Checkable ID is required'),
  documentId: z.string().optional(),
  userInput: z.any().optional(),
}).refine(data => Boolean(data.chk_id || data.requirementId), {
  message: 'chk_id or requirementId is required',
  path: ['chk_id']
}).transform(data => ({
  ...data,
  chk_id: (data.chk_id || data.requirementId) as string,
  requirementId: (data.chk_id || data.requirementId) as string,
}));
