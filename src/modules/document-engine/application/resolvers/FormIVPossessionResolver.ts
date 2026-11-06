import { IDocumentResolver, DocumentResolverResult } from '../../domain/IDocumentResolver';
import { db } from '@/lib/db';
import { BoundaryDemarcationService } from '@/domain/services/possession/BoundaryDemarcationService';
import { PillarCoordinate } from '@/shared/schemas/possession.schema';

export interface FormIvPlotScheduleRow {
  plot_no: string;
  ror_area_acres: number;
  possession_area_acres: number;
  land_type: string;
}

export interface FormIvDemarcationPillarRow {
  pillar_id: string;
  sequence_no: number;
  latitude: number;
  longitude: number;
  distance_to_next_m: number;
  status: string;
}

export class FormIVPossessionResolver implements IDocumentResolver {
  async resolve(
    applicationId: string,
    context?: Record<string, any>
  ): Promise<DocumentResolverResult> {
    const ctx = context || {};
    const formData = ctx.form_data || {};

    // 1. Resolve Possession Record and Proposal
    let record: any = ctx.record || null;
    let proposal: any = ctx.proposal || record?.proposal || null;
    let plots: any[] = ctx.plots || ctx.plot_schedules || [];
    let rawPillars: any[] = ctx.pillars || [];

    if (!record && !ctx.skip_db && db) {
      try {
        record = await db.record.findFirst({
          where: {
            OR: [
              { possession_id: applicationId },
              { proposal_id: applicationId },
            ],
          },
        });
      } catch {
        // Fallback to context
      }
    }

    const proposalId = record?.proposal_id || ctx.proposal_id || applicationId;

    if (!proposal && !ctx.skip_db && db && proposalId) {
      try {
        proposal = await db.acq_proposal.findUnique({
          where: { proposal_id: proposalId },
          include: {
            plot_schedule: true,
          },
        });
        if (proposal?.plot_schedule && plots.length === 0) {
          plots = proposal.plot_schedule;
        }
      } catch {
        // Fallback to synthesized defaults for offline / test environments
      }
    }

    // 2. Pillars resolution and table mapping
    if (rawPillars.length === 0) {
      if (record?.pillars && Array.isArray(record.pillars)) {
        rawPillars = record.pillars;
      } else if (record?.gps_trace && Array.isArray(record.gps_trace)) {
        rawPillars = record.gps_trace.map((pt: any, idx: number) => ({
          pillar_id: pt.pillar_id || pt.pillar_name || `P-${String(idx + 1).padStart(2, '0')}`,
          sequence_no: pt.sequence_no ?? idx + 1,
          latitude: pt.lat ?? pt.latitude ?? 0,
          longitude: pt.lon ?? pt.longitude ?? 0,
          accuracy_meters: pt.accuracy_m ?? pt.accuracy_meters ?? 1.0,
          status: pt.status || 'INSTALLED_INTACT',
        }));
      }
    }

    const pillarCoords: PillarCoordinate[] = rawPillars.map((p: any, idx: number) => ({
      pillar_id: String(p.pillar_id || `P-${String(idx + 1).padStart(2, '0')}`),
      sequence_no: Number(p.sequence_no ?? idx + 1),
      latitude: Number(p.latitude ?? p.lat ?? 0),
      longitude: Number(p.longitude ?? p.lon ?? 0),
      accuracy_meters: Number(p.accuracy_meters ?? p.accuracy_m ?? 1.0),
      status: p.status || 'INSTALLED_INTACT',
      elevation_meters: p.elevation_meters ?? null,
      photo_file_id: p.photo_file_id ?? null,
    }));

    // Demarcation sequence verification
    let closurePerimeter = 0;
    let closureError = 0;

    if (pillarCoords.length >= 3) {
      const verification = BoundaryDemarcationService.verifyPillarSequence(pillarCoords);
      closurePerimeter = verification.totalPerimeterMeters;
      closureError = verification.closureErrorMeters;
    }

    const demarcationPillarsTable: FormIvDemarcationPillarRow[] = pillarCoords.map(
      (pillar, idx) => {
        let distanceToNext = 0;
        if (idx < pillarCoords.length - 1) {
          distanceToNext = BoundaryDemarcationService.calculateHaversineDistance(
            pillar.latitude,
            pillar.longitude,
            pillarCoords[idx + 1].latitude,
            pillarCoords[idx + 1].longitude
          );
        } else if (pillarCoords.length > 1) {
          distanceToNext = BoundaryDemarcationService.calculateHaversineDistance(
            pillar.latitude,
            pillar.longitude,
            pillarCoords[0].latitude,
            pillarCoords[0].longitude
          );
        }

        return {
          pillar_id: pillar.pillar_id,
          sequence_no: pillar.sequence_no,
          latitude: pillar.latitude,
          longitude: pillar.longitude,
          distance_to_next_m: distanceToNext,
          status: pillar.status,
        };
      }
    );

    // 3. Plot Schedule Table
    const plotScheduleTable: FormIvPlotScheduleRow[] = (plots || []).map((plot: any, idx: number) => {
      const plotNo = String(plot.plot_no || plot.plot_number || `Plot-${idx + 1}`);
      const rorArea = Number(plot.ror_area_acres || plot.area_acres || plot.total_area || 0);
      const possessionArea = Number(plot.possession_area_acres || plot.possessed_area || rorArea);
      const landType = String(plot.land_type || plot.classification || 'Rayati');

      return {
        plot_no: plotNo,
        ror_area_acres: rorArea,
        possession_area_acres: possessionArea,
        land_type: landType,
      };
    });

    // 4. Handover Type and metadata
    const rawHandoverType =
      ctx.handover_type ||
      record?.handover_type ||
      formData.handover_type ||
      'PHYSICAL';

    const handoverTypeDisplay =
      String(rawHandoverType).toUpperCase() === 'SYMBOLIC'
        ? 'Symbolic Possession'
        : 'Physical Possession';

    const proposalCode =
      proposal?.proposal_code ||
      ctx.proposal_code ||
      record?.proposal_code ||
      `PROP-${String(proposalId).slice(0, 8).toUpperCase()}`;

    const mineName =
      proposal?.mine_cd ||
      ctx.mine_name ||
      formData.mine_name ||
      'Rajmahal OCP';

    const areaName =
      proposal?.area_cd ||
      ctx.area_name ||
      formData.area_name ||
      'Eastern Coalfields Area';

    const gazetteRef =
      proposal?.gazette_ref ||
      record?.gazette_ref ||
      ctx.gazette_ref ||
      formData.gazette_ref ||
      'SO-2026/LA/CBA-7(1)';

    const notificationDate =
      ctx.notification_date ||
      formData.notification_date ||
      (proposal?.created_at ? new Date(proposal.created_at).toLocaleDateString('en-IN') : new Date().toLocaleDateString('en-IN'));

    const villageName =
      ctx.village_name ||
      formData.village_name ||
      (plots.length > 0 && plots[0].village_name) ||
      'Barora Mouza';

    const mineManagerName =
      ctx.mine_manager_name ||
      record?.manager_signed_by ||
      formData.mine_manager_name ||
      'Project Officer / Mine Manager';

    const collectorName =
      ctx.collector_name ||
      record?.collector_signed_name ||
      formData.collector_name ||
      'Competent Authority & District Collector';

    const dateOfHandover =
      ctx.date_of_handover ||
      formData.date_of_handover ||
      new Date().toLocaleDateString('en-IN');

    // Total area
    const totalPossessedAcres = plotScheduleTable.reduce(
      (sum, p) => sum + p.possession_area_acres,
      0
    );

    const fields: Record<string, unknown> = {
      PROPOSAL_CODE: proposalCode,
      MINE_NAME: mineName,
      AREA_NAME: areaName,
      GAZETTE_REF: gazetteRef,
      NOTIFICATION_DATE: notificationDate,
      VILLAGE_NAME: villageName,
      HANDOVER_TYPE: handoverTypeDisplay,
      CLOSURE_PERIMETER_M: closurePerimeter,
      CLOSURE_ERROR_M: closureError,
      MINE_MANAGER_NAME: mineManagerName,
      COLLECTOR_NAME: collectorName,
      DATE_OF_HANDOVER: dateOfHandover,

      // Word Docx template placeholders
      PossessionDate: dateOfHandover,
      PossessionPurpose: ctx.purpose || formData.purpose || 'Coal Mining & Allied Operations',
      ProjectName: mineName,
      AreaName: areaName,
      SerialNo: '1',
      LandOwnerName: ctx.landowner_name || 'Landowner / Raiyat',
      Mouza: villageName,
      PlotNo: plotScheduleTable.map((p) => p.plot_no).join(', ') || 'N/A',
      TotalArea: totalPossessedAcres > 0 ? totalPossessedAcres.toFixed(4) : '0.0000',
      KhatianNo: ctx.khatian_no || '1',
      OwnerShareArea: totalPossessedAcres.toFixed(4),
      DirectPurchaseArea: '0.0000',
      CBAArea: totalPossessedAcres.toFixed(4),
      PossessionArea: totalPossessedAcres.toFixed(4),
      DirectPurchaseReference: 'N/A',
      CBAReference: gazetteRef,
      Remarks: `Statutory Form-IV Joint Handover (${handoverTypeDisplay}) - Closure error: ${closureError}m`,
      LandOwnerSignature: 'Attested by Landowner',
      AuthorizedOfficerSignature: mineManagerName,
      WitnessOneSignature: 'Witness (1)',
      WitnessTwoSignature: 'Witness (2)',
    };

    const tables: Record<string, any[]> = {
      PLOT_SCHEDULE_TABLE: plotScheduleTable,
      DEMARCATION_PILLARS_TABLE: demarcationPillarsTable,
    };

    return {
      fields,
      tables,
    };
  }
}
