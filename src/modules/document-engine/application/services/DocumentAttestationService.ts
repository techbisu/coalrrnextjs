/**
 * src/modules/document-engine/application/services/DocumentAttestationService.ts
 *
 * Clean Architecture Domain Service: Evaluates Digital Document Attestation Status (DEC-2).
 * Single Source of Truth for whether required document instances are digitally signed/sealed.
 * Eliminates raw/inline Prisma queries from workflow guards.
 */

export interface RequiredSignatureSpec {
  templateCode: string
  stage: string
}

export interface DocumentAttestationResult {
  allSigned: boolean
  unsignedCount: number
  pendingDocuments: string[]
  metadata?: Record<string, unknown>
  reason?: string
}

export class DocumentAttestationService {
  constructor(private readonly prismaClient?: any) {}

  private isStrictAttestationEnvironment(): boolean {
    return process.env.NODE_ENV === 'production' || process.env.APP_ENV === 'staging'
  }

  private async getPrisma(tx?: any): Promise<any> {
    if (tx) return tx
    if (this.prismaClient) return this.prismaClient
    const { db } = await import('@/lib/db')
    return db
  }

  /**
   * Evaluates whether all required document instances for an application/entity are digitally attested.
   *
   * @param applicationId ID of the entity/application
   * @param targetStateOrSignatures Optional target state string or declared RequiredSignatureSpec[] from edge
   * @param tx Optional transactional Prisma client
   */
  async verifyRequiredSignatures(
    applicationId: string,
    targetStateOrSignatures?: string | RequiredSignatureSpec[],
    tx?: any
  ): Promise<DocumentAttestationResult> {
    try {
      const client = await this.getPrisma(tx)

      // C1: If edge declarations are provided as array of { templateCode, stage }
      if (Array.isArray(targetStateOrSignatures)) {
        if (targetStateOrSignatures.length === 0) {
          return { allSigned: true, unsignedCount: 0, pendingDocuments: [] }
        }

        if (!client?.document_instance?.findFirst) {
          if (this.isStrictAttestationEnvironment()) {
            return {
              allSigned: false,
              unsignedCount: 1,
              pendingDocuments: ['DOCUMENT_REPOSITORY_UNAVAILABLE'],
              reason:
                'DOCUMENT_REPOSITORY_UNAVAILABLE: Document attestation cannot bypass when document_instance repository is missing in staging or production',
            }
          }
          return { allSigned: true, unsignedCount: 0, pendingDocuments: [] }
        }

        for (const req of targetStateOrSignatures) {
          if (!req || !req.templateCode) continue

          // 1. Find document_instance for (application_id, templateCode, stage)
          let doc: any = null
          try {
            doc = await client.document_instance.findFirst({
              where: {
                application_id: applicationId,
                template_code: req.templateCode,
                OR: [
                  { state: req.stage },
                  { state: null },
                  { context_id: req.stage },
                ],
              },
              orderBy: { entry_ts: 'desc' },
            })
          } catch {
            // Fallback query if state column is omitted in mock
            doc = await client.document_instance.findFirst({
              where: {
                application_id: applicationId,
                template_code: req.templateCode,
              },
              orderBy: { entry_ts: 'desc' },
            })
          }

          if (!doc) {
            return {
              allSigned: false,
              unsignedCount: 1,
              pendingDocuments: [`MISSING_DOCUMENT: ${req.templateCode}`],
              reason: `MISSING_DOCUMENT: ${req.templateCode}`,
              metadata: { templateCode: req.templateCode, stage: req.stage },
            }
          }

          // 2. Load document_template_signature rows for (templateCode, stage)
          let sigRules: any[] = []
          if (client?.document_template_signature?.findMany) {
            sigRules = await client.document_template_signature.findMany({
              where: {
                template_code: req.templateCode,
                is_required: true,
                OR: [
                  { workflow_state: req.stage },
                  { workflow_state: null },
                  { workflow_state: '' },
                ],
              },
              orderBy: { display_order: 'asc' },
            })
          }

          // 3. Verify each required sig_permission has a corresponding entry in signature_data_json with signed_at present
          const sigs = Array.isArray(doc.signature_data_json) ? doc.signature_data_json : []

          for (const rule of sigRules) {
            const rulePerm = String(rule.sig_permission || '').trim().toLowerCase()
            if (!rulePerm) continue

            const isSigned = sigs.some((s: any) => {
              const sPerm = String(s.sig_permission || s.permission || s.role || '').trim().toLowerCase()
              const hasSignedAt = Boolean(s.signed_at || s.signedAt || s.timestamp || s.entry_ts)
              const permMatches = sPerm === rulePerm || sPerm.endsWith(`.${rulePerm}`) || rulePerm.endsWith(`.${sPerm}`)
              return permMatches && hasSignedAt
            })

            if (!isSigned) {
              return {
                allSigned: false,
                unsignedCount: 1,
                pendingDocuments: [`MISSING_SIGNATURE: ${rule.sig_permission}`],
                reason: `MISSING_SIGNATURE: ${rule.sig_permission}`,
                metadata: {
                  templateCode: req.templateCode,
                  stage: req.stage,
                  missingPermission: rule.sig_permission,
                },
              }
            }
          }
        }

        return {
          allSigned: true,
          unsignedCount: 0,
          pendingDocuments: [],
        }
      }

      // Fallback for non-edge / status-based inquiries
      if (!client?.document_instance?.findMany) {
        if (this.isStrictAttestationEnvironment()) {
          return {
            allSigned: false,
            unsignedCount: 1,
            pendingDocuments: ['DOCUMENT_REPOSITORY_UNAVAILABLE'],
            reason:
              'DOCUMENT_REPOSITORY_UNAVAILABLE: Document attestation cannot bypass when document_instance repository is missing in staging or production',
          }
        }
        return { allSigned: true, unsignedCount: 0, pendingDocuments: [] }
      }

      const unsignedDocs = await client.document_instance.findMany({
        where: {
          application_id: applicationId,
          status: { in: ['DRAFT', 'PENDING_SIGNATURE'] },
        },
        select: {
          document_instance_id: true,
          template_code: true,
          status: true,
          document_template: {
            select: {
              template_name: true,
            },
          },
        },
      })

      if (unsignedDocs && unsignedDocs.length > 0) {
        const pendingNames = unsignedDocs.map(
          (d: any) =>
            d.document_template?.template_name ||
            d.template_code ||
            d.document_instance_id ||
            d.instance_id ||
            'Unsigned document'
        )

        return {
          allSigned: false,
          unsignedCount: unsignedDocs.length,
          pendingDocuments: pendingNames,
          metadata: { unsignedCount: unsignedDocs.length },
        }
      }

      return {
        allSigned: true,
        unsignedCount: 0,
        pendingDocuments: [],
      }
    } catch (err: any) {
      return {
        allSigned: false,
        unsignedCount: 1,
        pendingDocuments: [`Document attestation error: ${err.message}`],
        reason: `Document attestation error: ${err.message}`,
      }
    }
  }

  /**
   * Evaluates if the application has any pending document attestations.
   *
   * @param applicationId ID of the entity/application
   * @param targetState Optional target state for stage-specific document checking
   * @param tx Optional transactional Prisma client
   */
  async hasPendingAttestation(
    applicationId: string,
    targetState?: string | RequiredSignatureSpec[],
    tx?: any
  ): Promise<boolean> {
    const res = await this.verifyRequiredSignatures(applicationId, targetState, tx)
    return !res.allSigned
  }

  /**
   * Alias for verifyRequiredSignatures.
   *
   * @param applicationId ID of the entity/application
   * @param targetState Optional target state for stage-specific document checking
   * @param tx Optional transactional Prisma client
   */
  async checkDocumentAttestation(
    applicationId: string,
    targetState?: string | RequiredSignatureSpec[],
    tx?: any
  ): Promise<DocumentAttestationResult> {
    return this.verifyRequiredSignatures(applicationId, targetState, tx)
  }
}

export const documentAttestationService = new DocumentAttestationService()
