import { IChecklistContextResolver } from '@/core/checklist/interfaces/IChecklistContextResolver';
import { db } from '@/lib/db';
import { CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config';
import { ConditionContextBuilder } from '@/core/flags/services/ConditionContextBuilder';

export class PayrollChecklistResolver implements IChecklistContextResolver {
  constructor(private contextBuilder?: ConditionContextBuilder) {}

  async resolve(entityId: string): Promise<Record<string, any>> {
    let factContext: Record<string, any> = {};

    if (this.contextBuilder) {
      try {
        const conditionContext = await this.contextBuilder.buildContext(
          CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL,
          entityId
        );
        factContext = conditionContext.toDictionary();
      } catch (err: any) {
        console.warn(`[PayrollChecklistResolver] Failed to resolve ConditionContext for ${entityId}:`, err.message);
      }
    }

    // Direct fallback from DB if fact adapter didn't return facts
    if (Object.keys(factContext).length === 0) {
      const payroll =
        typeof (db as any)?.compensation_payroll?.findUnique === 'function'
          ? await db.compensation_payroll.findUnique({
              where: { id: entityId },
            })
          : null;

      if (!payroll) {
        throw new Error(`Compensation payroll ${entityId} not found`);
      }

      let metaObj: Record<string, any> = {};
      if (payroll.meta) {
        try {
          metaObj = typeof payroll.meta === 'string' ? JSON.parse(payroll.meta) : (payroll.meta as Record<string, any>);
        } catch {
          metaObj = {};
        }
      }

      return {
        payroll_id: payroll.id,
        payroll_code: payroll.payroll_code,
        state: payroll.state,
        status: payroll.state,
        total_award: Number(payroll.total_award || 0),
        landowner_count: payroll.landowner_count,
        multiplication_factor: Number(payroll.multiplication_factor || 1.0),
        is_s14_agreed: Boolean((payroll as any).is_s14_agreed),
        acq_mode_id: (payroll as any).acq_mode_id ? Number((payroll as any).acq_mode_id) : 2,
        ...metaObj,
      };
    }

    return factContext;
  }
}
