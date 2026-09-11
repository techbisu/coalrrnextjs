import { IUseCase } from "@/core/interfaces/UseCase.interface";
import { Result, Ok, Fail } from "@/core/result/Result";
import { db } from "@/lib/db";
import { IdentityCryptoService } from "@/core/security/IdentityCryptoService";
import { fromGenderCode } from "@/shared/utils/gender.utils";

export interface LookupLandLoserDTO {
  authType: "pan" | "aadhaar" | "epic";
  identifier: string;
}

export class LookupLandLoserProfileUseCase implements IUseCase<
  LookupLandLoserDTO,
  any
> {
  async execute(req: LookupLandLoserDTO): Promise<Result<any>> {
    try {
      if (!req.identifier) {
        return Fail("Identifier is required");
      }

      let profile: any = null;

      if (req.authType === "pan") {
        const citizen_id_hash = IdentityCryptoService.hashPAN(req.identifier);
        profile = await db.land_owner.findUnique({
          where: { pan_hash: citizen_id_hash! },
        });
      } else if (req.authType === "aadhaar") {
        const citizen_id_hash = IdentityCryptoService.hashAadhaar(
          req.identifier,
        )!.slice(0, 16);
        profile = await db.land_owner.findFirst({
          where: { OR: [{ pan_hash: { startsWith: citizen_id_hash } }] },
        });
      } else {
        const targetEpic = req.identifier.trim().toUpperCase();
        const allLosers = await db.land_owner.findMany({
          where: { epic_no_enc: { not: null } },
        });
        profile =
          allLosers.find((l: any) => {
            const decEpic = IdentityCryptoService.decrypt(l.epic_no_enc)
              ?.trim()
              .toUpperCase();
            return decEpic === targetEpic;
          }) || null;
      }

      let pan_hash_lookup =
        profile?.pan_hash ||
        (req.authType === "pan"
          ? IdentityCryptoService.hashPAN(req.identifier)
          : null);

      const citizen = pan_hash_lookup
        ? await db.citizen_account.findFirst({
            where: { pan_hash: pan_hash_lookup },
          })
        : null;

      if (!profile && !citizen) {
        return Ok({ exists: false });
      }

      const activePanHash = profile?.pan_hash || citizen?.pan_hash!;

      const bankAcc = await db.bank_account.findFirst({
        where: {
          pan_hash: activePanHash,
          is_primary: true,
          verified: true,
          del_ts: null,
        },
      });

      let date_of_birth = citizen?.date_of_birth || "";
      let village_lgd = profile?.village_lgd || "";
      let state_lgd = profile?.state_lgd || "";
      let district_lgd = profile?.district_lgd || "";
      let block_lgd = profile?.block_lgd || "";
      let pincode = profile?.pincode || "";

      const priorClaim = await db.form_i_claim.findFirst({
        where: {
          OR: [
            { owner: { pan_hash: activePanHash } },
            { citizen: { pan_hash: activePanHash } },
          ],
        },
        orderBy: { entry_ts: "desc" },
      });
      if (priorClaim) {
        const decls = Array.isArray(priorClaim.statutory_declarations)
          ? (priorClaim.statutory_declarations as any[])
          : [];
        const metaDecl = decls.find(
          (d: any) => d.q_no === 0 || d.date_of_birth || d.village_lgd,
        );
        if (metaDecl) {
          date_of_birth = date_of_birth || metaDecl.date_of_birth || "";
          village_lgd = village_lgd || metaDecl.village_lgd || "";
          state_lgd = state_lgd || metaDecl.state_lgd || "";
          district_lgd = district_lgd || metaDecl.district_lgd || "";
          block_lgd = block_lgd || metaDecl.block_lgd || "";
          pincode = pincode || metaDecl.pincode || "";
        }
      }

      const epic_no = IdentityCryptoService.decrypt(profile?.epic_no_enc) || "";
      const pan_number =
        IdentityCryptoService.decrypt(citizen?.pan_number_enc) || "";
      const primary_mobile_no =
        IdentityCryptoService.decrypt(citizen?.mobile_number_enc) || "";

      return Ok({
        exists: true,
        profile: {
          citizen_id_hash: activePanHash,
          epic_no,
          pan_number,
          full_name: citizen?.full_name || "",
          father_husband_name: citizen?.father_husband_name || "",
          present_address:
            profile?.present_address || priorClaim?.present_address || null,
          permanent_address:
            profile?.permanent_address || priorClaim?.permanent_address || null,
          occupation: profile?.occupation || priorClaim?.occupation || null,
          gender: fromGenderCode(citizen?.gender || null),
          date_of_birth,
          village_lgd,
          state_lgd,
          district_lgd,
          block_lgd,
          pincode,
          nationality:
            profile?.nationality || priorClaim?.nationality || "Indian",
          religion: profile?.religion || priorClaim?.religion || null,
          caste_category:
            profile?.caste_category || priorClaim?.caste_category || null,
          primary_mobile_no,
          bank_name: bankAcc?.bank_name || priorClaim?.bank_name || null,
          bank_branch: bankAcc?.branch || priorClaim?.bank_branch || null,
          bank_account_number:
            bankAcc?.account_number_enc ||
            priorClaim?.bank_account_number ||
            null,
          bank_ifsc: bankAcc?.ifsc_enc || priorClaim?.bank_ifsc || null,
          photo_doc_id:
            profile?.photo_doc_id || priorClaim?.photo_doc_id || null,
        },
      });
    } catch (error: any) {
      return Fail(error.message || "Failed to lookup Land Loser profile");
    }
  }
}
