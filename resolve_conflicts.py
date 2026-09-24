import os
import re

files = [
    'package.json',
    'prisma.config.ts',
    'prisma/schema.prisma',
    'prisma/seed/form_i_claim.seed.ts',
    'prisma/seed/index.ts',
    'prisma/seed/proposal_checklist.seed.ts',
    'prisma/seed/translations.seed.ts',
    'run-transitions-seed.ts',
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

keep_both = ['package.json', 'prisma.config.ts', 'prisma/schema.prisma', 'tsconfig.json']

for f in files:
    if not os.path.exists(f):
        continue
    with open(f, 'r', encoding='utf-8') as fp:
        content = fp.read()
    
    if f in keep_both:
        res = re.sub(r'<<<<<<< HEAD\n(.*?)\n=======\n(.*?)\n>>>>>>> biswajit\n?', r'\1\n\2\n', content, flags=re.DOTALL)
    else:
        res = re.sub(r'<<<<<<< HEAD\n(.*?)\n=======\n.*?\n>>>>>>> biswajit\n?', r'\1\n', content, flags=re.DOTALL)
    
    with open(f, 'w', encoding='utf-8') as fp:
        fp.write(res)
