import { IDocumentResolver } from '../domain/IDocumentResolver'
import { FormIResolver } from './resolvers/FormIResolver'
import { FormIIResolver } from './resolvers/FormIIResolver'
import { FormIIIResolver } from './resolvers/FormIIIResolver'
import { FormIVResolver } from './resolvers/FormIVResolver'
import { FormVResolver } from './resolvers/FormVResolver'
import { FormVIResolver } from './resolvers/FormVIResolver'
import { FormVIIResolver } from './resolvers/FormVIIResolver'
import { FormVIIIResolver } from './resolvers/FormVIIIResolver'
import { FormIXResolver } from './resolvers/FormIXResolver'
import { FormXResolver } from './resolvers/FormXResolver'
import { FormXIResolver } from './resolvers/FormXIResolver'
import { FormXIIResolver } from './resolvers/FormXIIResolver'
import { FormXIIIResolver } from './resolvers/FormXIIIResolver'
import { FormXIVResolver } from './resolvers/FormXIVResolver'
import { FormXVResolver } from './resolvers/FormXVResolver'
import { FormXVIResolver } from './resolvers/FormXVIResolver'
import { FormXVIIResolver } from './resolvers/FormXVIIResolver'
import { FormXVIIIResolver } from './resolvers/FormXVIIIResolver'
import { FormXXIResolver } from './resolvers/FormXXIResolver'
import { FormXXIIResolver } from './resolvers/FormXXIIResolver'
import { FormXXIIIResolver } from './resolvers/FormXXIIIResolver'
import { FormXXIVResolver } from './resolvers/FormXXIVResolver'
import { FormXXVIResolver } from './resolvers/FormXXVIResolver'
import { FormAResolver } from './resolvers/FormAResolver'
import { FormBResolver } from './resolvers/FormBResolver'
import { FormCResolver } from './resolvers/FormCResolver'
import { FormDCompensationRegisterResolver } from './resolvers/FormDCompensationRegisterResolver'
import { AttestationFormResolver } from './resolvers/AttestationFormResolver'
import { IDocumentQueryService } from './queries/IDocumentQueryService'

export class ResolverRegistry {
  private resolvers: Map<string, IDocumentResolver> = new Map()
  private queryService: IDocumentQueryService | null = null

  constructor(queryService?: IDocumentQueryService) {
    this.queryService = queryService || null

    // ── PROPER RESOLVERS (Full Domain Data Queries & Real Calculations) ──
    this.resolvers.set('FORM_I', new FormIResolver())
    this.resolvers.set('FORM_II', new FormIIResolver())
    this.resolvers.set('FORM_III', new FormIIIResolver())
    this.resolvers.set('FORM_A', new FormAResolver())

    if (this.queryService) {
      this.resolvers.set('FORM_XXII', new FormXXIIResolver(this.queryService))
      this.resolvers.set('FORM_VII', new FormVIIResolver(this.queryService))
      this.resolvers.set('FORM_XVI', new FormXVIResolver(this.queryService))
    } else {
      this.resolvers.set('FORM_XXII', new FormXXIIResolver())
      this.resolvers.set('FORM_VII', new FormVIIResolver())
      this.resolvers.set('FORM_XVI', new FormXVIResolver())
    }

    // ── STUB RESOLVERS (Preserved Templates & Future Workflow Extensions) ──
    this.resolvers.set('FORM_IV', new FormIVResolver())
    this.resolvers.set('FORM_IV_POSSESSION', new FormIVResolver())
    this.resolvers.set('FORM_V', new FormVResolver())
    this.resolvers.set('FORM_VI', new FormVIResolver())
    this.resolvers.set('FORM_VIII', new FormVIIIResolver())
    this.resolvers.set('FORM_IX', new FormIXResolver())
    this.resolvers.set('FORM_X', new FormXResolver())
    this.resolvers.set('FORM_XI', new FormXIResolver())
    this.resolvers.set('FORM_XII', new FormXIIResolver())
    this.resolvers.set('FORM_XIII', new FormXIIIResolver())
    this.resolvers.set('FORM_XIV', new FormXIVResolver())
    this.resolvers.set('FORM_XV', new FormXVResolver())
    this.resolvers.set('FORM_XVA', new FormXVResolver())
    this.resolvers.set('FORM_XVII', new FormXVIIResolver())
    this.resolvers.set('FORM_XVIII', new FormXVIIIResolver())
    this.resolvers.set('FORM_XXI', new FormXXIResolver())
    this.resolvers.set('FORM_XXIII', new FormXXIIIResolver())
    this.resolvers.set('FORM_XXIV', new FormXXIVResolver())
    this.resolvers.set('FORM_XXVI', new FormXXVIResolver())
    this.resolvers.set('FORM_B', new FormBResolver())
    this.resolvers.set('FORM_C', new FormCResolver())
    this.resolvers.set('FORM_D', new FormDCompensationRegisterResolver())
    this.resolvers.set('ATTESTATION_FORM', new AttestationFormResolver())
  }

  registerResolver(templateCode: string, resolver: IDocumentResolver): void {
    this.resolvers.set(templateCode, resolver)
  }

  hasResolver(templateCode: string): boolean {
    return this.resolvers.has(templateCode)
  }

  getResolver(templateCode: string): IDocumentResolver {
    const resolver = this.resolvers.get(templateCode)
    if (!resolver) {
      throw new Error(`Resolver not found for template code: ${templateCode}`)
    }
    return resolver
  }
}

