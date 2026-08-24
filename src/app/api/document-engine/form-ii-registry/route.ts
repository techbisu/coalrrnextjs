import { NextResponse } from "next/server";
import { db } from "@/lib/db";

// GET /api/document-engine/form-ii-registry
// Fetches all FORM_II document instances from PostgreSQL DB for Tab 2 Inquiry Registry persistence & signature status
export async function GET() {
  try {
    const instances = await db.document_instance.findMany({
      where: { template_code: "FORM_II" },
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
      const mouzas = Array.from(new Set(matchedClaims.map((c) => c.mouza || "MADHAIPUR")));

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

        // Sum own_share_acres across all plots of this claim
        const claimAcresFromPlots = plotsArr.reduce((acc: number, p: any) => {
          const val = Number(
            p.own_share_acres ?? p.share_area_acres ?? p.share_acres ?? p.acquired_area_acres ?? 0
          );
          return acc + val;
        }, 0);

        const claimAcres = claimAcresFromPlots > 0 ? claimAcresFromPlots : Number(c.own_share_acres || 0);
        sumAcres += claimAcres;
      });

      // Extract Digital Signature Info from document_instance
      const sigs = Array.isArray(inst.signature_data_json)
        ? (inst.signature_data_json as any[])
        : [];
      const lastSig = sigs.length > 0 ? sigs[sigs.length - 1] : null;

      const signatureInfo = lastSig
        ? {
            signed: true,
            role: lastSig.role || lastSig.sig_permission || "Authorized Signee",
            signeeName: lastSig.signatureText || lastSig.userName || "Officer",
            signedAt: lastSig.signedAt
              ? new Date(lastSig.signedAt).toLocaleDateString("en-IN")
              : new Date().toLocaleDateString("en-IN"),
          }
        : {
            signed: false,
            role: null,
            signeeName: null,
            signedAt: null,
          };

      result.push({
        batchId: inst.application_id,
        instanceId: inst.id,
        status: inst.status || "DRAFT",
        claimIds: ids,
        claimCodes: claimCodes.length > 0 ? claimCodes : ids,
        claimantNames: claimantNames.length > 0 ? claimantNames : ["Land Loser"],
        mouza: mouzas.join(", "),
        totalPlots: sumPlots > 0 ? sumPlots : 1,
        totalShareAcres: sumAcres,
        signatureInfo,
        createdAt: inst.entry_ts
          ? new Date(inst.entry_ts).toLocaleDateString("en-IN")
          : new Date().toLocaleDateString("en-IN"),
      });
    }

    return NextResponse.json({ success: true, data: result });
  } catch (error: any) {
    console.error("Error fetching Form II registry:", error);
    return NextResponse.json(
      { success: false, data: [], error: error.message },
      { status: 500 }
    );
  }
}
