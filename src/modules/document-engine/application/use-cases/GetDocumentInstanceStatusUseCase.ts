import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result, Ok, Fail } from '@/core/result/Result'
import type { IDocumentInstanceStatusRepository, DocumentInstanceStatus } from '../../domain/IDocumentInstanceRepository'

export interface GetDocumentInstanceStatusDTO {
  document_instance_id: string
  application_id: string
}

export class GetDocumentInstanceStatusUseCase
  implements IUseCase<GetDocumentInstanceStatusDTO, DocumentInstanceStatus>
{
  constructor(private readonly instanceRepository: IDocumentInstanceStatusRepository) {}

  async execute(request: GetDocumentInstanceStatusDTO): Promise<Result<DocumentInstanceStatus>> {
    const documentInstanceId = request.document_instance_id?.trim()
    const applicationId = request.application_id?.trim()
    if (!documentInstanceId || !applicationId) {
      return Fail('validation.required')
    }

    try {
      const instance = await this.instanceRepository.findStatusById(documentInstanceId, applicationId)
      if (!instance) {
        return Fail('error.document_instance_not_found')
      }

      return Ok(instance)
    } catch (error) {
      console.error('[GetDocumentInstanceStatusUseCase] Error:', error)
      return Fail('error.failed_to_fetch_document_status')
    }
  }
}
