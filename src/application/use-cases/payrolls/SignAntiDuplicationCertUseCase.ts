/**
 * Sign Anti-Duplication Certificate Use Case (M4 — Checklist CL-1.1(3))
 * Orchestrates the mandatory 4-signature anti-duplication sequence:
 * Surveyor -> Land Dealing Official -> Mine Manager -> Project Officer/Agent.
 */
import { IUseCase } from '@/core/interfaces/UseCase.interface';
import { Result, Ok, Fail } from '@/core/result/Result';
import { IPayrollsRepository, PayrollHeader } from '@/modules/payrolls/interfaces/IPayrollsRepository';
import { AntiDuplicationSignSchema, AntiDuplicationSignInput, CompensationPayrollStateEnum, CompensationPayrollState } from '@/shared/schemas/compensation-payroll.schema';
import { Audit } from '@/core/audit/services/AuditService';

export const ANTI_DUP_ROLES_SEQUENCE = [
  'SURVEYOR',
  'LAND_OFFICER',
  'MINE_MANAGER',
  'PROJECT_OFFICER',
] as const;

export class SignAntiDuplicationCertUseCase implements IUseCase<AntiDuplicationSignInput, PayrollHeader> {
  constructor(private repo: IPayrollsRepository) {}

  async execute(request: AntiDuplicationSignInput): Promise<Result<PayrollHeader>> {
    try {
      const parsed = AntiDuplicationSignSchema.safeParse(request);
      if (!parsed.success) {
        return Fail(`Validation failed: ${parsed.error.issues.map((i) => i.message).join(', ')}`);
      }

      const input = parsed.data;
      const payroll = await this.repo.findPayrollById(input.payroll_id);
      if (!payroll) return Fail('Payroll not found');

      // State gate: certification is strictly completed during the Drafting phase.
      // The 4th signature authorizes unit submission. Signing after submission
      // or during vetting/publication is strictly forbidden.
      const ALLOWED_SIGNING_STATES: CompensationPayrollState[] = ['DRAFTING'];
      const signingStates: readonly string[] = ALLOWED_SIGNING_STATES;
      if (!signingStates.includes(payroll.state)) {
        return Fail(`Cannot sign anti-duplication certificate in state ${payroll.state}. Anti-duplication certification is only allowed in Drafting state.`);
      }

      // Parse existing anti-dup metadata
      let metaObj: any = {};
      try {
        metaObj = payroll.meta ? JSON.parse(payroll.meta) : {};
      } catch {
        metaObj = {};
      }
      if (typeof metaObj !== 'object' || metaObj === null || Array.isArray(metaObj)) {
        metaObj = {};
      }

      const signatures = Array.isArray(metaObj.anti_duplication_signatures)
        ? metaObj.anti_duplication_signatures
        : [];

      // Check sequential ordering
      const currentRoleIndex = ANTI_DUP_ROLES_SEQUENCE.indexOf(input.role as any);
      if (currentRoleIndex > 0) {
        const priorRole = ANTI_DUP_ROLES_SEQUENCE[currentRoleIndex - 1];
        const hasPriorSignature = signatures.some((s: any) => s.role === priorRole);
        if (!hasPriorSignature) {
          return Fail(`Sequential signature required: ${priorRole} must sign before ${input.role}`);
        }
      }

      // Check already signed by this role
      const alreadySigned = signatures.some((s: any) => s.role === input.role);
      if (alreadySigned) {
        return Fail(`Role ${input.role} has already signed the anti-duplication certificate`);
      }

      // Distinct-signatory gate: signed_by is the authenticated principal captured
      // server-side (never client input). The same person must not accumulate
      // several statutory roles — each of the 4 signatures must belong to a
      // different accountable officer (M4 review fix C4).
      const alreadySignedByPrincipal = signatures.some((s: any) => s.signed_by === input.signed_by);
      if (alreadySignedByPrincipal) {
        return Fail(
          `Distinct signatories required: user ${input.signed_by} has already signed the anti-duplication certificate in another role`
        );
      }

      // Record signature — signed_by is the authenticated principal captured
      // server-side (never client-supplied), making the statutory 4-signature
      // chain individually attributable and auditable.
      signatures.push({
        role: input.role,
        signed_by: input.signed_by,
        signature_date: input.signature_date,
        comments: input.comments || null,
        signed_at: new Date().toISOString(),
      });

      metaObj.anti_duplication_signatures = signatures;
      metaObj.anti_duplication_completed = signatures.length === ANTI_DUP_ROLES_SEQUENCE.length;

      const updated = await this.repo.updatePayrollState(payroll.id, payroll.state, metaObj);

      // Statutory audit trail: anti-duplication certification is a legally significant act
      await Audit.logCustomAction({
        activity: `PAYROLL_ANTIDUP_SIGNED: payroll ${payroll.payroll_code} role ${input.role} signed by user ${input.signed_by} (${signatures.length}/${ANTI_DUP_ROLES_SEQUENCE.length})`,
        userId: input.signed_by,
      });

      return Ok(updated);
    } catch (e) {
      return Fail(e instanceof Error ? e.message : String(e));
    }
  }
}
