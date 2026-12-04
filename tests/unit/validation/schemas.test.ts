import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import { ChecklistQuerySchema, UpdateSubmissionSchema } from '@/shared/schemas/checklist.schema'
import { DocumentUploadSchema, MAX_FILE_SIZE_BYTES } from '@/shared/schemas/document-upload.schema'
import { permissionSchema, updatePermissionSchema } from '@/shared/schemas/permission.schema'
import { PlotScheduleSchema, Step1PlotSchema, AddPlotsSchema, PriorPurchaseTaggingSchema } from '@/shared/schemas/plot-schedule.schema'
import { ProjectBoundarySchema, CreateProjectSchema } from '@/shared/schemas/project.schema'
import { CreateProposalSchema } from '@/shared/schemas/proposal.schema'
import { roleSchema, updateRoleSchema } from '@/shared/schemas/role.schema'
import { userSchema, updateUserSchema } from '@/shared/schemas/user.schema'

describe('Validation Schemas Single Source of Truth', () => {
  it('ensures src/core/validation/schemas has been purged', () => {
    const legacyPath = path.resolve(process.cwd(), 'src/core/validation/schemas')
    expect(fs.existsSync(legacyPath)).toBe(false)
  })

  it('validates ChecklistQuerySchema', () => {
    const parsed = ChecklistQuerySchema.safeParse({
      moduleCode: 'LAND_SCHEDULE',
      checkableType: 'acq_land_schedule',
      checkableId: '11111111-1111-4111-8111-111111111111',
    })
    expect(parsed.success).toBe(true)
  })

  it('validates DocumentUploadSchema parameters', () => {
    expect(MAX_FILE_SIZE_BYTES).toBe(10 * 1024 * 1024)
    expect(DocumentUploadSchema).toBeDefined()
  })

  it('validates permissionSchema and roleSchema', () => {
    expect(permissionSchema.safeParse({ name: 'test.perm', display_name: 'Test Permission' }).success).toBe(true)
    expect(roleSchema.safeParse({ name: 'TEST_ROLE', display_name: 'Test Role', is_system: false }).success).toBe(true)
    expect(roleSchema.safeParse({ name: 'TestRole', display_name: 'Test Role', is_system: false }).success).toBe(false)
  })

  it('validates PlotScheduleSchema and Step1PlotSchema', () => {
    expect(PlotScheduleSchema).toBeDefined()
    expect(Step1PlotSchema).toBeDefined()
    expect(AddPlotsSchema).toBeDefined()
    expect(PriorPurchaseTaggingSchema).toBeDefined()
  })

  it('validates ProjectBoundarySchema and CreateProposalSchema', () => {
    expect(ProjectBoundarySchema).toBeDefined()
    expect(CreateProposalSchema).toBeDefined()
  })

  it('validates userSchema', () => {
    expect(userSchema).toBeDefined()
    expect(updateUserSchema).toBeDefined()
  })
})
