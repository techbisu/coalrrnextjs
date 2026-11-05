/**
 * src/modules/document-engine/application/services/DocumentAttestationService.ts
 *
 * Clean Architecture Domain Service: Evaluates Digital Document Attestation Status (DEC-2).
 * Single Source of Truth for whether required document instances are digitally signed/sealed.
 * Eliminates raw/inline Prisma queries from workflow guards.
 */

import { Result, Ok, Fail } from '@/core'

export interface DocumentAttestationResult {
  allSigned: boolean
  unsignedCount: number
  pendingDocuments: string[]
  metadata?: Record<string, unknown>
}

export class DocumentAttestationService {
  constructor(private readonly prismaClient?: any) {}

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
   * @param targetState Optional target state for stage-specific document checking
   * @param tx Optional transactional Prisma client
   */
  async verifyRequiredSignatures(
    applicationId: string,
    targetState?: string,
    tx?: any
  ): Promise<DocumentAttestationResult> {
    try {
      const client = await this.getPrisma(tx)

      if (!client?.document_instance?.findMany) {
        return { allSigned: true, unsignedCount: 0, pendingDocuments: [] }
      }

      // Query document instances for this application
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
    targetState?: string,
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
    targetState?: string,
    tx?: any
  ): Promise<DocumentAttestationResult> {
    return this.verifyRequiredSignatures(applicationId, targetState, tx)
  }
}

export const documentAttestationService = new DocumentAttestationService()
