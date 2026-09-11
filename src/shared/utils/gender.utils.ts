/**
 * Gender normalization for DB CHAR(1) columns (master.land_owner.gender and the
 * upcoming employment.nominee_* CHAR(1) columns — see M33 `gender CHAR(1)`).
 *
 * DB contract (M33 SQL): 'M' | 'F' | 'T' — single character.
 * UI contract (Form-I wizard / EditClaimModal): full words "Male"/"Female"/"Transgender".
 *
 * Normalize to the DB code at EVERY write boundary (use cases / repositories),
 * and expand back to the full word at read boundaries (repository projections,
 * lookup responses) so the UI keeps showing full words without change.
 */
export function toGenderCode(value: string | null | undefined): string | null {
  if (!value) return null;
  const v = String(value).trim().toUpperCase();
  if (!v) return null;
  if (v === "M" || v === "MALE") return "M";
  if (v === "F" || v === "FEMALE") return "F";
  if (v === "T" || v === "TRANSGENDER" || v === "OTHER") return "T";
  return v.charAt(0); // unknown value: first char keeps the CHAR(1) contract
}

export function fromGenderCode(value: string | null | undefined): string {
  switch (String(value || "").trim().toUpperCase()) {
    case "M":
      return "Male";
    case "F":
      return "Female";
    case "T":
      return "Transgender";
    default:
      return value || ""; // unknown/legacy values pass through unchanged
  }
}
