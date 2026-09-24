import os

unmerged_files = [
    'package.json',
    'prisma.config.ts',
    'prisma/schema.prisma',
    'prisma/seed/form_i_claim.seed.ts',
    'prisma/seed/index.ts',
    'prisma/seed/proposal_checklist.seed.ts',
    'prisma/seed/translations.seed.ts',
    'src/app/(dashboard)/profile/ProfileView.tsx',
    'src/app/(dashboard)/profile/page.tsx',
    'src/app/api/auth/login/route.ts',
    'src/app/api/auth/register/route.ts',
    'src/app/api/auth/verify-otp/route.ts',
    'src/app/api/claims/route.ts',
    'src/app/api/document-engine/generate/route.ts',
    'src/app/api/document-engine/save-form/route.ts',
    'src/app/api/document-engine/workspace/route.ts',
    'src/app/api/employment/apply/route.ts',
    'src/app/api/employment/route.ts',
    'src/app/api/files/[fileId]/download/route.ts',
    'src/app/api/plots/route.ts',
    'src/app/api/profile/route.ts',
    'src/app/api/schedules/route.ts',
    'src/app/api/workflow/transition/route.ts',
    'src/application/use-cases/land-acquisition/claims/GetClaimsUseCase.ts',
    'src/core/authorization/middleware/authorize.ts',
    'src/infrastructure/di/modules/land.di.ts',
    'src/infrastructure/persistence/repositories/PrismaClaimRepository.ts',
    'src/infrastructure/persistence/repositories/PrismaDashboardRepository.ts',
    'src/lib/auth.ts',
    'src/lib/constants/navigation.ts',
    'src/lib/db.ts',
    'src/modules/document-engine/application/ResolverRegistry.ts',
    'src/modules/document-engine/application/use-cases/StartDocumentWorkspaceUseCase.ts',
    'src/modules/document-engine/infrastructure/persistence/PrismaDocumentInstanceRepository.ts',
    'src/modules/file-management/components/FilePreview.tsx',
    'src/modules/file-management/infrastructure/persistence/PrismaFileRepository.ts',
    'src/shared/components/coalrr/DocumentWorkspaceModal.tsx',
    'src/shared/components/coalrr/WizardShell.tsx',
    'src/shared/components/coalrr/views/AuthView.tsx',
    'src/shared/components/coalrr/views/FormIWizardView.tsx',
    'src/shared/components/layout/EnterpriseShell.tsx',
    'tsconfig.json'
]

with open('conflicts_summary.txt', 'w', encoding='utf-8') as out:
    for f in unmerged_files:
        if not os.path.exists(f):
            continue
        try:
            with open(f, 'r', encoding='utf-8') as fp:
                lines = fp.readlines()
        except:
            continue
            
        in_conflict = False
        conflict_blocks = []
        current_block = []
        for line in lines:
            if line.startswith('<<<<<<< HEAD'):
                in_conflict = True
                current_block = [line]
            elif in_conflict:
                current_block.append(line)
                if line.startswith('>>>>>>> '):
                    in_conflict = False
                    conflict_blocks.append(''.join(current_block))
                    current_block = []
        
        if conflict_blocks:
            out.write(f'--- {f} ---\n')
            for i, b in enumerate(conflict_blocks):
                out.write(f'Conflict {i+1}:\n{b}\n')

