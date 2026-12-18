import { PrismaDocumentInstanceRepository } from '@/modules/document-engine/infrastructure/persistence/PrismaDocumentInstanceRepository'
import { PrismaDocumentTemplateRepository } from '@/modules/document-engine/infrastructure/persistence/PrismaDocumentTemplateRepository'
import { StartDocumentWorkspaceUseCase } from '@/modules/document-engine/application/use-cases/StartDocumentWorkspaceUseCase'
import { SaveDocumentFormUseCase } from '@/modules/document-engine/application/use-cases/SaveDocumentFormUseCase'
import { GenerateDocumentUseCase } from '@/modules/document-engine/application/use-cases/GenerateDocumentUseCase'
import { RunLeasedDocumentGenerationUseCase } from '@/modules/document-engine/application/use-cases/RunLeasedDocumentGenerationUseCase'
import { GenerateDocumentInstanceUseCase } from '@/modules/document-engine/application/use-cases/GenerateDocumentInstanceUseCase'
import { ReviewDocumentInstanceUseCase } from '@/modules/document-engine/application/use-cases/ReviewDocumentInstanceUseCase'
import { ResolverRegistry } from '@/modules/document-engine/application/ResolverRegistry'
import { PrismaDocumentQueryService } from '@/modules/document-engine/infrastructure/persistence/PrismaDocumentQueryService'
import { jobDispatcher } from '@/core/jobs/services/JobDispatcherService'

import { GetDocumentInstancesUseCase } from '@/modules/document-engine/application/use-cases/GetDocumentInstancesUseCase'
import { GetDocumentInstanceStatusUseCase } from '@/modules/document-engine/application/use-cases/GetDocumentInstanceStatusUseCase'
import { documentSignatureRequirementResolver } from '@/core/document-requirement/DocumentSignatureRequirementResolver'
import { claimRepository } from '@/infrastructure/di/modules/land.di'
import { storageProvider } from '@/infrastructure/di/modules/file.di'
import { DOCUMENT_TEMPLATES } from '@/core/config/document-engine.config'

import { SignDocumentUseCase } from '@/modules/document-engine/application/use-cases/SignDocumentUseCase'

const globalForDocEngineDI = globalThis as unknown as {
  startDocumentWorkspaceUseCase: StartDocumentWorkspaceUseCase | undefined
  saveDocumentFormUseCase: SaveDocumentFormUseCase | undefined
  generateDocumentUseCase: GenerateDocumentUseCase | undefined
  runLeasedDocumentGenerationUseCase: RunLeasedDocumentGenerationUseCase | undefined
  generateDocumentInstanceUseCase: GenerateDocumentInstanceUseCase | undefined
  reviewDocumentInstanceUseCase: ReviewDocumentInstanceUseCase | undefined
  getDocumentInstancesUseCase: GetDocumentInstancesUseCase | undefined
  getDocumentInstanceStatusUseCase: GetDocumentInstanceStatusUseCase | undefined
  signDocumentUseCase: SignDocumentUseCase | undefined
}

export const documentInstanceRepository = new PrismaDocumentInstanceRepository()
export const documentTemplateRepository = new PrismaDocumentTemplateRepository()
export const documentQueryService = new PrismaDocumentQueryService()
export const resolverRegistry = new ResolverRegistry(documentQueryService, storageProvider)
export const formAResolver = resolverRegistry.getResolver(DOCUMENT_TEMPLATES.FORM_A)
export const formBResolver = resolverRegistry.getResolver(DOCUMENT_TEMPLATES.FORM_B)
export const formCResolver = resolverRegistry.getResolver(DOCUMENT_TEMPLATES.FORM_C)
export const formDResolver = resolverRegistry.getResolver(DOCUMENT_TEMPLATES.FORM_D)
export const formXResolver = resolverRegistry.getResolver(DOCUMENT_TEMPLATES.FORM_X)

export const startDocumentWorkspaceUseCase = globalForDocEngineDI.startDocumentWorkspaceUseCase ?? new StartDocumentWorkspaceUseCase(
  documentInstanceRepository,
  documentTemplateRepository,
  resolverRegistry
)

export const saveDocumentFormUseCase = globalForDocEngineDI.saveDocumentFormUseCase ?? new SaveDocumentFormUseCase(
  documentInstanceRepository,
  documentTemplateRepository
)

export const generateDocumentUseCase = globalForDocEngineDI.generateDocumentUseCase ?? new GenerateDocumentUseCase(
  documentInstanceRepository,
  documentTemplateRepository,
  resolverRegistry
)

export const runLeasedDocumentGenerationUseCase =
  globalForDocEngineDI.runLeasedDocumentGenerationUseCase ?? new RunLeasedDocumentGenerationUseCase(
    documentInstanceRepository,
    generateDocumentUseCase
  )

export const generateDocumentInstanceUseCase = globalForDocEngineDI.generateDocumentInstanceUseCase ?? new GenerateDocumentInstanceUseCase(
  documentInstanceRepository,
  jobDispatcher
)

export const reviewDocumentInstanceUseCase = globalForDocEngineDI.reviewDocumentInstanceUseCase ?? new ReviewDocumentInstanceUseCase(
  documentInstanceRepository
)

export const getDocumentInstancesUseCase = globalForDocEngineDI.getDocumentInstancesUseCase ?? new GetDocumentInstancesUseCase(
  documentInstanceRepository,
  documentSignatureRequirementResolver,
  claimRepository
)

export const getDocumentInstanceStatusUseCase = globalForDocEngineDI.getDocumentInstanceStatusUseCase ?? new GetDocumentInstanceStatusUseCase(
  documentInstanceRepository
)

export const signDocumentUseCase = globalForDocEngineDI.signDocumentUseCase ?? new SignDocumentUseCase(
  documentInstanceRepository,
  documentSignatureRequirementResolver,
  resolverRegistry,
  jobDispatcher,
  claimRepository
)

if (process.env.NODE_ENV !== 'production') {
  globalForDocEngineDI.startDocumentWorkspaceUseCase = startDocumentWorkspaceUseCase
  globalForDocEngineDI.saveDocumentFormUseCase = saveDocumentFormUseCase
  globalForDocEngineDI.generateDocumentUseCase = generateDocumentUseCase
  globalForDocEngineDI.runLeasedDocumentGenerationUseCase = runLeasedDocumentGenerationUseCase
  globalForDocEngineDI.generateDocumentInstanceUseCase = generateDocumentInstanceUseCase
  globalForDocEngineDI.reviewDocumentInstanceUseCase = reviewDocumentInstanceUseCase
  globalForDocEngineDI.getDocumentInstancesUseCase = getDocumentInstancesUseCase
  globalForDocEngineDI.getDocumentInstanceStatusUseCase = getDocumentInstanceStatusUseCase
  globalForDocEngineDI.signDocumentUseCase = signDocumentUseCase
}
