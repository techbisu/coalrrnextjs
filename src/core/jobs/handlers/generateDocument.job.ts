import { GenerationLeaseBusyError } from '@/modules/document-engine/domain/GenerationLease'

export interface GenerateDocumentJobPayload {
  instanceId: string
}

export const generateDocumentJob = async (payload: GenerateDocumentJobPayload): Promise<void> => {
  const { instanceId } = payload
  if (!instanceId) {
    console.warn('[generateDocumentJob] Missing instanceId in payload')
    return
  }

  const { runLeasedDocumentGenerationUseCase } = await import('@/infrastructure/di/modules/document-engine.di')
  const result = await runLeasedDocumentGenerationUseCase.execute({ instanceId })
  if (result.isFailure) {
    throw new Error(String(result.error))
  }

  if (result.value.status === 'BUSY') {
    throw new GenerationLeaseBusyError(instanceId)
  }
  if (result.value.status === 'NOT_CLAIMABLE') {
    console.info(`[generateDocumentJob] Instance ${instanceId} is not queued or recoverable`)
    return
  }

  if (result.value.status === 'FAILED') {
    console.error(`[generateDocumentJob] Generation failed for ${instanceId}:`, result.value.error)
    return
  }

  console.log(`[generateDocumentJob] Successfully generated document for ${instanceId} (FileId: ${result.value.fileId})`)
}
