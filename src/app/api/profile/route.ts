import { ok, badRequest, serverError, readJson } from "@/app/api/_lib";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { z } from "zod";
import bcrypt from "bcrypt";
import { IdentityCryptoService } from "@/core/security/IdentityCryptoService";

const updateProfileSchema = z.object({
  name: z.string().min(2, "Name must be at least 2 characters"),
  designation: z.string().optional().or(z.literal("")),
  mobile: z.string().optional().or(z.literal("")),
  email: z.string().email().optional().or(z.literal("")),
});

const changePasswordSchema = z.object({
  current_password: z.string().min(1, "Current password is required"),
  new_password: z.string().min(8, "Password must be at least 8 characters"),
});

async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 12);
}

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return ok({ error: "Unauthorized" });

  const isCitizen =
    user.roles?.some((r: string) => r.toLowerCase().includes("citizen")) ||
    user.tenant_id === "public";
  const numericUserId = parseInt(user.id, 10);
  const isValidNumericId = !isNaN(numericUserId);

  try {
    if (!isCitizen && isValidNumericId) {
      const fullUser = await db.user.findUnique({
        where: { id: numericUserId },
        select: {
          id: true,
          name: true,
          email: true,
          mobile: true,
          designation: true,
          tenant_id: true,
          entry_ts: true,
        },
      });

      // Load active scope
      const activeScope = await db.user_org_scope.findFirst({
        where: { user_id: numericUserId, effective_to: null },
        include: {
          area: { select: { area_cd: true, area_en: true } },
          mine: { select: { mine_cd: true, mine_en: true } },
        },
        orderBy: { effective_from: "desc" },
      });

      // Load assigned roles
      const assignedRoles = await db.model_has_role.findMany({
        where: { model_id: user.id.toString(), model_type: "user" },
        include: {
          role: { select: { id: true, name: true, display_name: true } },
        },
      });

      return ok({
        user: fullUser,
        scope: activeScope,
        roles: assignedRoles.map((r) => r.role),
      });
    } else {
      // Citizen profile
      const citizenAccount = await db.citizen_account.findUnique({
        where: { id: user.id },
      });

      const plainMobile = citizenAccount?.mobile_number_enc
        ? IdentityCryptoService.decrypt(citizenAccount.mobile_number_enc)
        : user.mobile;

      const plainPan = citizenAccount?.pan_number_enc
        ? IdentityCryptoService.decrypt(citizenAccount.pan_number_enc)
        : null;

      const maskedPan = plainPan
        ? IdentityCryptoService.mask(plainPan, "PAN")
        : null;

      return ok({
        user: {
          id: citizenAccount?.id ?? user.id,
          name: citizenAccount?.full_name ?? user.name,
          email: user.email || null,
          mobile: plainMobile || null,
          designation: "Citizen / Land Owner",
          tenant_id: "public",
          entry_ts: citizenAccount?.entry_ts
            ? new Date(Number(citizenAccount.entry_ts) * 1000)
            : new Date(),
          pan_number: plainPan,
          pan_masked: maskedPan,
          kyc_status: citizenAccount?.kyc_status || "PENDING",
          date_of_birth: citizenAccount?.date_of_birth || null,
          father_husband_name: citizenAccount?.father_husband_name || null,
          gender: citizenAccount?.gender || null,
        },
        scope: null,
        roles: [
          {
            id: "citizen",
            name: "citizen",
            display_name: "Land Owner / Citizen",
          },
        ],
      });
    }
  } catch (error: any) {
    return serverError(error.message);
  }
}

export async function PATCH(req: Request) {
  const user = await getCurrentUser();
  if (!user) return ok({ error: "Unauthorized" });

  const isCitizen =
    user.roles?.some((r: string) => r.toLowerCase().includes("citizen")) ||
    user.tenant_id === "public";
  const numericUserId = parseInt(user.id, 10);
  const isValidNumericId = !isNaN(numericUserId);

  try {
    const body = await readJson(req);
    const result = updateProfileSchema.safeParse(body);
    if (!result.success)
      return badRequest("Validation failed", result.error.format());

    if (!isCitizen && isValidNumericId) {
      const updated = await db.user.update({
        where: { id: numericUserId },
        data: {
          name: result.data.name,
          designation: result.data.designation || null,
          mobile: result.data.mobile || null,
          email: result.data.email || null,
          updt_ts: new Date(),
        },
        select: {
          id: true,
          name: true,
          email: true,
          mobile: true,
          designation: true,
        },
      });

      return ok({ user: updated });
    } else {
      // Citizen profile update
      const mobileEnc = result.data.mobile
        ? IdentityCryptoService.encrypt(result.data.mobile)
        : undefined;

      const updatedCitizen = await db.citizen_account.update({
        where: { id: user.id },
        data: {
          full_name: result.data.name,
          ...(mobileEnc ? { mobile_number_enc: mobileEnc } : {}),
          updt_ts: BigInt(Math.floor(Date.now() / 1000)),
          updt_by: "citizen-portal",
        },
        select: { id: true, full_name: true, mobile_number_enc: true },
      });

      return ok({
        user: {
          id: updatedCitizen.id,
          name: updatedCitizen.full_name,
          mobile: result.data.mobile || null,
          email: null,
          designation: "Citizen / Land Owner",
        },
      });
    }
  } catch (error: any) {
    return serverError(error.message);
  }
}

export async function PUT(req: Request) {
  const user = await getCurrentUser();
  if (!user) return ok({ error: "Unauthorized" });

  const isCitizen =
    user.roles?.some((r: string) => r.toLowerCase().includes("citizen")) ||
    user.tenant_id === "public";
  const numericUserId = parseInt(user.id, 10);
  const isValidNumericId = !isNaN(numericUserId);

  if (isCitizen || !isValidNumericId) {
    return badRequest(
      "Citizen accounts authenticate via OTP; password change is not supported.",
    );
  }

  try {
    const body = await readJson(req);
    const result = changePasswordSchema.safeParse(body);
    if (!result.success)
      return badRequest("Validation failed", result.error.format());

    // Verify current password
    const dbUser = await db.user.findUnique({
      where: { id: numericUserId },
      select: { password_hash: true },
    });
    if (!dbUser || !dbUser.password_hash)
      return badRequest("User not found or password not set");

    const isValid = await bcrypt.compare(
      result.data.current_password,
      dbUser.password_hash,
    );
    if (!isValid) {
      return badRequest("Current password is incorrect");
    }

    const newPasswordHash = await hashPassword(result.data.new_password);
    await db.user.update({
      where: { id: numericUserId },
      data: { password_hash: newPasswordHash, updt_ts: new Date() },
    });

    return ok({ success: true });
  } catch (error: any) {
    return serverError(error.message);
  }
}
