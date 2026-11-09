import { IDocumentResolver } from '../domain/IDocumentResolver'
import { FormIResolver } from './resolvers/FormIResolver'
import { FormIIResolver } from './resolvers/FormIIResolver'
import { FormIIIResolver } from './resolvers/FormIIIResolver'
import { FormAResolver } from './resolvers/FormAResolver'
import { FormXXIIResolver } from './resolvers/FormXXIIResolver'
import { FormVIIResolver } from './resolvers/FormVIIResolver'
import { FormXVIResolver } from './resolvers/FormXVIResolver'
import { FormIVPossessionResolver } from './resolvers/FormIVPossessionResolver'
import { FormVResolver } from './resolvers/FormVResolver'
import { FormVIResolver } from './resolvers/FormVIResolver'
import { FormXIResolver } from './resolvers/FormXIResolver'
import { FormXIIResolver } from './resolvers/FormXIIResolver'
import { IDocumentQueryService } from './queries/IDocumentQueryService'

export class ResolverRegistry {
  private resolvers: Map<string, IDocumentResolver> = new Map()
  private queryService: IDocumentQueryService | null = null

  constructor(queryService?: IDocumentQueryService) {
    this.queryService = queryService || null

    this.resolvers.set('FORM_I', new FormIResolver())
    this.resolvers.set('FORM_II', new FormIIResolver())
    this.resolvers.set('FORM_III', new FormIIIResolver())
    this.resolvers.set('FORM_A', new FormAResolver())
    this.resolvers.set('FORM_V', new FormVResolver())
    this.resolvers.set('FORM_VI', new FormVIResolver())
    this.resolvers.set('FORM_XI', new FormXIResolver())
    this.resolvers.set('FORM_XII', new FormXIIResolver())
    if (this.queryService) {
      this.resolvers.set('FORM_XXII', new FormXXIIResolver(this.queryService))
      this.resolvers.set('FORM_VII', new FormVIIResolver(this.queryService))
      this.resolvers.set('FORM_XVI', new FormXVIResolver(this.queryService))
    } else {
      this.resolvers.set('FORM_XXII', new FormXXIIResolver())
      this.resolvers.set('FORM_VII', new FormVIIResolver())
      this.resolvers.set('FORM_XVI', new FormXVIResolver())
    }
    const formIvResolver = new FormIVPossessionResolver()
    this.resolvers.set('FORM_IV', formIvResolver)
    this.resolvers.set('FORM_IV_POSSESSION', formIvResolver)
    // Add other resolvers here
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
