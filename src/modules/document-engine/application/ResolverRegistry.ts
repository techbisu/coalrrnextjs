import { IDocumentResolver } from '../domain/IDocumentResolver'
import { FormIResolver } from './resolvers/FormIResolver'
import { FormIIResolver } from './resolvers/FormIIResolver'
import { FormIIIResolver } from './resolvers/FormIIIResolver'
import { FormAResolver } from './resolvers/FormAResolver'
import { FormXXIIResolver } from './resolvers/FormXXIIResolver'
import { FormVIIResolver } from './resolvers/FormVIIResolver'
import { FormXVIResolver } from './resolvers/FormXVIResolver'
import { FormIVPossessionResolver } from './resolvers/FormIVPossessionResolver'
import { FormVResolver } from './resolvers/FormVResolverxx'
import { FormVIResolver } from './resolvers/FormVIResolver'
import { FormXIResolver } from './resolvers/FormXIResolver'
import { FormXIIResolver } from './resolvers/FormXIIResolver'
import { FormVIIIResolver } from './resolvers/FormVIIIResolver'
import { FormIXResolver } from './resolvers/FormIXResolver'
import { FormXResolver } from './resolvers/FormXResolver'
import { FormXIIIResolver } from './resolvers/FormXIIIResolver'
import { FormXIVResolver } from './resolvers/FormXIVResolver'
import { FormXVResolver } from './resolvers/FormXVResolver'
import { FormXVIIResolver } from './resolvers/FormXVIIResolver'
import { FormXVIIIResolver } from './resolvers/FormXVIIIResolver'
import { FormXXIResolver } from './resolvers/FormXXIResolver'
import { FormXXIIIResolver } from './resolvers/FormXXIIIResolver'
import { FormXXIVResolver } from './resolvers/FormXXIVResolver'
import { FormXIXResolver } from './resolvers/FormXIXResolver'
import { RnrAwardLetterResolver } from './resolvers/RnrAwardLetterResolver'
import { FormBResolver } from './resolvers/FormBResolver'
import { FormCResolver } from './resolvers/FormCResolver'
import { FormDResolver } from './resolvers/FormDResolver'
import { AttestationFormResolver } from './resolvers/AttestationFormResolver'
import { IDocumentQueryService } from './queries/IDocumentQueryService'
import { DOCUMENT_TEMPLATES } from '@/core/config/document-engine.config'
import type { StorageProvider } from '@/modules/file-management/storage/StorageProvider'

export class ResolverRegistry {
  private resolvers: Map<string, IDocumentResolver> = new Map()
  private queryService: IDocumentQueryService | null = null

  constructor(queryService?: IDocumentQueryService, storageProvider?: StorageProvider) {
    this.queryService = queryService || null

    this.resolvers.set('FORM_I', new FormIResolver())
    this.resolvers.set('FORM_II', new FormIIResolver())
    this.resolvers.set('FORM_III', new FormIIIResolver())
    this.resolvers.set('FORM_V', new FormVResolver())
    this.resolvers.set('FORM_VI', new FormVIResolver())
    this.resolvers.set('FORM_XI', new FormXIResolver())
    this.resolvers.set('FORM_XII', new FormXIIResolver())
    if (this.queryService) {
      this.resolvers.set(
        DOCUMENT_TEMPLATES.FORM_A,
        new FormAResolver(this.queryService, storageProvider)
      )
      this.resolvers.set(
        DOCUMENT_TEMPLATES.FORM_B,
        new FormBResolver(this.queryService)
      )
      this.resolvers.set(
        DOCUMENT_TEMPLATES.FORM_C,
        new FormCResolver(this.queryService)
      )
      this.resolvers.set(
        DOCUMENT_TEMPLATES.FORM_D,
        new FormDResolver(this.queryService)
      )
      this.resolvers.set(
        DOCUMENT_TEMPLATES.FORM_X,
        new FormXResolver(this.queryService)
      )
      this.resolvers.set('FORM_XXII', new FormXXIIResolver(this.queryService))
      this.resolvers.set('FORM_VII', new FormVIIResolver(this.queryService))
      this.resolvers.set('FORM_XVI', new FormXVIResolver(this.queryService))
    } else {
      this.resolvers.set(DOCUMENT_TEMPLATES.FORM_A, new FormAResolver())
      this.resolvers.set(DOCUMENT_TEMPLATES.FORM_B, new FormBResolver())
      this.resolvers.set(DOCUMENT_TEMPLATES.FORM_C, new FormCResolver())
      this.resolvers.set(
        DOCUMENT_TEMPLATES.FORM_D,
        new FormDResolver()
      )
      this.resolvers.set(
        DOCUMENT_TEMPLATES.FORM_X,
        new FormXResolver()
      )
      this.resolvers.set('FORM_XXII', new FormXXIIResolver())
      this.resolvers.set('FORM_VII', new FormVIIResolver())
      this.resolvers.set('FORM_XVI', new FormXVIResolver())
    }
    const formIvResolver = new FormIVPossessionResolver()
    this.resolvers.set('FORM_IV', formIvResolver)
    this.resolvers.set('FORM_IV_POSSESSION', formIvResolver)

    const formViResolver = new FormVIResolver()
    this.resolvers.set('FORM_VI', formViResolver)

    this.resolvers.set('FORM_VIII', new FormVIIIResolver())
    this.resolvers.set('FORM_IX', new FormIXResolver())
    this.resolvers.set('FORM_XIII', new FormXIIIResolver())
    this.resolvers.set('FORM_XIV', new FormXIVResolver())

    const formXvResolver = new FormXVResolver()
    this.resolvers.set('FORM_XV', formXvResolver)
    this.resolvers.set('FORM_XVA', formXvResolver)

    this.resolvers.set('FORM_XVII', new FormXVIIResolver())

    const formXviiiResolver = new FormXVIIIResolver()
    this.resolvers.set('FORM_XVIII', formXviiiResolver)
    this.resolvers.set('FORM_XIX', new FormXIXResolver())
    this.resolvers.set('FORM_XX', formXviiiResolver)

    this.resolvers.set('RNR_AWARD_LETTER', new RnrAwardLetterResolver())

    this.resolvers.set('FORM_XXI', new FormXXIResolver())
    this.resolvers.set('FORM_XXIII', new FormXXIIIResolver())
    this.resolvers.set('FORM_XXIV', new FormXXIVResolver())

    const attestationFormResolver = new AttestationFormResolver()
    this.resolvers.set('FORM_ATTESTATION', attestationFormResolver)
  }

  hasResolver(templateCode: string): boolean {
    const code = templateCode?.toUpperCase()
    return this.resolvers.has(code)
  }

  getResolver(templateCode: string): IDocumentResolver {
    const code = templateCode?.toUpperCase()
    const resolver = this.resolvers.get(code)
    if (!resolver) {
      throw new Error(`Resolver not found for template code: ${templateCode}`)
    }
    return resolver
  }
}
