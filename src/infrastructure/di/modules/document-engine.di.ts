import { PrismaDocumentInstanceRepository } from '@/modules/document-engine/infrastructure/persistence/PrismaDocumentInstanceRepository'
import { PrismaDocumentTemplateRepository } from '@/modules/document-engine/infrastructure/persistence/PrismaDocumentTemplateRepository'
import { StartDocumentWorkspaceUseCase } from '@/modules/document-engine/application/use-cases/StartDocumentWorkspaceUseCase'
import { SaveDocumentFormUseCase } from '@/modules/document-engine/application/use-cases/SaveDocumentFormUseCase'
import { GenerateDocumentUseCase } from '@/modules/document-engine/application/use-cases/GenerateDocumentUseCase'
import { ResolverRegistry } from '@/modules/document-engine/application/ResolverRegistry'
import { PrismaDocumentQueryService } from '@/modules/document-engine/infrastructure/persistence/PrismaDocumentQueryService'

const globalForDocEngineDI = globalThis as unknown as {
  startDocumentWorkspaceUseCase: StartDocumentWorkspaceUseCase | undefined
  saveDocumentFormUseCase: SaveDocumentFormUseCase | undefined
  generateDocumentUseCase: GenerateDocumentUseCase | undefined
}

export const documentInstanceRepository = new PrismaDocumentInstanceRepository()
export const documentTemplateRepository = new PrismaDocumentTemplateRepository()
export const documentQueryService = new PrismaDocumentQueryService()
export const resolverRegistry = new ResolverRegistry(documentQueryService)

export const startDocumentWorkspaceUseCase = globalForDocEngineDI.startDocumentWorkspaceUseCase ?? new StartDocumentWorkspaceUseCase(
  documentInstanceRepository,
  documentTemplateRepository,
  resolverRegistry
)

export const saveDocumentFormUseCase = globalForDocEngineDI.saveDocumentFormUseCase ?? new SaveDocumentFormUseCase(
  documentInstanceRepository
)

export const generateDocumentUseCase = globalForDocEngineDI.generateDocumentUseCase ?? new GenerateDocumentUseCase(
  documentInstanceRepository,
  documentTemplateRepository,
  resolverRegistry
)

// In development, clear singletons on reload so resolver and generator updates are picked up immediately
if (process.env.NODE_ENV === 'development') {
  globalForDocEngineDI.startDocumentWorkspaceUseCase = undefined
  globalForDocEngineDI.saveDocumentFormUseCase = undefined
  globalForDocEngineDI.generateDocumentUseCase = undefined
} else if (process.env.NODE_ENV !== 'production') {
  globalForDocEngineDI.startDocumentWorkspaceUseCase = startDocumentWorkspaceUseCase
  globalForDocEngineDI.saveDocumentFormUseCase = saveDocumentFormUseCase
  globalForDocEngineDI.generateDocumentUseCase = generateDocumentUseCase
}

