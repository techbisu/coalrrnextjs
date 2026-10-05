import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { authorizeApi } from '@/core/authorization/middleware/authorize';

// GET /api/document-engine/form-iii-registry
// Fetches all FORM_III document instances from PostgreSQL DB for Tab 3 Employment & Compensation Allotment Registry persistence & signature status
export async function GET() {
  try {
    const auth = await authorizeApi('project.view')
    if (!auth.success) return auth.response
    const instances = await db.document_instance.findMany({
      where: { template_code: "FORM_III" },
      orderBy: { entry_ts: "desc" },
    });

    if (instances.length === 0) {
      return NextResponse.json({ success: true, data: [] });
    }

    // Extract all unique claim IDs across instances
    const allClaimIdsSet = new Set<string>();
    for (const inst of instances) {
      if (inst.application_id) {
        const ids = inst.application_id.split(",").map((s) => s.trim()).filter(Boolean);
        ids.forEach((id) => allClaimIdsSet.add(id));
      }
    }

    const allClaimIds = Array.from(allClaimIdsSet);
    const claims = await db.form_i_claim.findMany({
      where: {
        OR: [
          { id: { in: allClaimIds } },
          { claim_code: { in: allClaimIds } },
        ],
      },
      include: {
        form_i_claim_plot: true,
      },
    });

    const claimMap = new Map(claims.map((c: any) => [c.id, c]));
    claims.forEach((c: any) => {
      if (c.claim_code) claimMap.set(c.claim_code, c);
    });

    const result: any[] = [];
    for (const inst of instances) {
      if (!inst.application_id) continue;
      const ids = inst.application_id.split(",").map((s) => s.trim()).filter(Boolean);
      const matchedClaims = ids.map((id) => claimMap.get(id)).filter(Boolean) as any[];

      const claimCodes = matchedClaims.map((c) => c.claim_code);
      const claimantNames = matchedClaims.map((c) => c.claimant_name);
      const mouzas = Array.from(new Set(matchedClaims.map((c) => c.mouza || "N/A")));

      let sumPlots = 0;
      let sumAcres = 0;
      matchedClaims.forEach((c) => {
        const plotsArr =
          Array.isArray(c.form_i_claim_plot) && c.form_i_claim_plot.length > 0
            ? c.form_i_claim_plot
            : Array.isArray(c.plots) && c.plots.length > 0
            ? c.plots
            : [];

        const pCount = plotsArr.length > 0 ? plotsArr.length : Number(c.plot_count || 1);
        sumPlots += pCount;

        const claimAcresFromPlots = plotsArr.reduce((acc: number, p: any) => {
          const val = Number(
            p.own_share_acres ?? p.share_area_acres ?? p.share_acres ?? p.acquired_area_acres ?? 0
          );
          return acc + val;
        }, 0);

        const claimAcres = claimAcresFromPlots > 0 ? claimAcresFromPlots : Number(c.own_share_acres || 0);
        sumAcres += claimAcres;
      });

      // Extract Form 3 workspace dynamic fields from final_fields_json or form_data
      const finalFields = (inst.final_fields_json as any) || {};
      const formData = (inst.form_data as any) || {};

      const proposalRef = finalFields.ProposalRefNo || formData.ProposalRefNo || `PROP/FORM-III/${inst.application_id}`;
      const boardSanctionNo = finalFields.BoardSanctionNo || formData.BoardSanctionNo || `ECL/BOARD/SANCTION/2026`;
      const employmentCategory = finalFields.EmploymentCategory || formData.EmploymentCategory || "Group C / Group D Employment";
      const nomineeName = finalFields.NomineeName || formData.NomineeName || (claimantNames[0] || "Land Loser");
      const nomineeRelation = finalFields.NomineeRelation || formData.NomineeRelation || "Self";
      const compensationAmount = finalFields.TotalCompensationAmount || formData.TotalCompensationAmount || "As Per Statutory Schedule";

      const landLosers = matchedClaims.map((c, i) => {
        const plotsArr =
          Array.isArray(c.form_i_claim_plot) && c.form_i_claim_plot.length > 0
            ? c.form_i_claim_plot
            : Array.isArray(c.plots) && c.plots.length > 0
            ? c.plots
            : [];

        const claimAcresFromPlots = plotsArr.reduce((acc: number, p: any) => {
          const val = Number(
            p.own_share_acres ?? p.share_area_acres ?? p.share_acres ?? p.acquired_area_acres ?? 0
          );
          return acc + val;
        }, 0);

        const claimAcres = claimAcresFromPlots > 0 ? claimAcresFromPlots : Number(c.own_share_acres || 0);

        return {
          slNo: i + 1,
          claimId: c.id,
          claimCode: c.claim_code,
          claimantName: c.claimant_name,
          fatherName: c.father_husband_name || "N/A",
          mouza: c.mouza || "N/A",
          shareAcres: claimAcres,
          employmentCategory,
          nomineeName: matchedClaims.length > 1 ? c.claimant_name : nomineeName,
          nomineeRelation: matchedClaims.length > 1 ? "Self" : nomineeRelation,
        };
      });

      result.push({
        batchId: inst.application_id,
        instanceId: (inst as any).document_instance_id || (inst as any).id,
        status: inst.status || "GENERATED",
        proposalRef,
        boardSanctionNo,
        employmentCategory,
        nomineeName,
        nomineeRelation,
        compensationAmount,
        claimIds: ids,
        claimCodes: claimCodes.length > 0 ? claimCodes : ids,
        claimantNames: claimantNames.length > 0 ? claimantNames : ["Land Loser"],
        landLosers: landLosers.length > 0 ? landLosers : [
          {
            slNo: 1,
            claimCode: ids[0],
            claimantName: claimantNames[0] || "Land Loser",
            fatherName: "N/A",
            mouza: mouzas[0] || "N/A",
            shareAcres: sumAcres,
            employmentCategory,
            nomineeName,
            nomineeRelation,
          }
        ],
        mouza: mouzas.join(", "),
        totalPlots: sumPlots > 0 ? sumPlots : 1,
        totalShareAcres: sumAcres,
        createdAt: inst.entry_ts
          ? new Date(inst.entry_ts).toLocaleDateString("en-IN")
          : new Date().toLocaleDateString("en-IN"),
      });
    }

    return NextResponse.json({ success: true, data: result });
  } catch (error: any) {
    console.error("Error fetching Form III registry:", error);
    return NextResponse.json(
      { success: false, data: [], error: error.message },
      { status: 500 }
    );
  }
}
