# Employment Nomination - Land Owner Login Guide

> **Purpose**: Reference for manual Form-A nomination testing using the 4 demo proposals seeded via `seed_demo_employment_4_proposals_ready_for_nomination.sql`

---

## Overview

The seed data creates **4 proposals** with **9 land owners** across **2 mouzas** (KOTALSHOLE & KOTALSHOLE_ADJ). Each land owner has a citizen portal account for submitting Form-A nominations.

| Proposal | Pattern | Land Owners Involved |
|----------|---------|---------------------|
| **Prop 1** | Single Owner | Ramesh Kumar Sahoo |
| **Prop 2** | Multi-Owner Family | Ramesh Kumar Sahoo + Savitri Sahoo (Spouse) |
| **Prop 3** | Multiple Plots → Same Nominee | Bikram Das |
| **Prop 4** | Cross-Mouza | Nirmal Chandra Mondal + Goutam Roy |

---

## Land Owner Accounts & Login Credentials

All accounts use **PAN-based authentication**. The system uses `pan_hash` for identity; `pan_last4` is the visible identifier.

| # | Land Owner | PAN Last 4 | PAN Hash (64-char) | Owner ID | Role in Proposals |
|---|------------|------------|---------------------|----------|-------------------|
| 1 | **Ramesh Kumar Sahoo** | `970K` | `f77aefb7e3454c1d9b26ed8491b9239b133ecc66d0d69d7b107cad82d87dabef` | `b1000001-0000-4000-8000-000000000001` | Owner: Prop 1 (Plot 301), Prop 2 (Plots 302, 303) |
| 2 | **Savitri Sahoo** | `8821` | `a2b3c4d5e6f708192a3b4c5d6e7f8091a2b3c4d5e6f708192a3b4c5d6e7f8821` | `b1000002-0000-4000-8000-000000000002` | Owner: Prop 2 (Plot 304, Spouse) |
| 3 | **Rajesh Sahoo** | `1122` | `c2b3d4e5f60718293a4b5c6d7e8f901a2b3c4d5e6f708192a3b4c5d6e7f11122` | `b1000003-0000-4000-8000-000000000003` | **Nominee** for Prop 1/2 (Son, age 26) |
| 4 | **Priya Sahoo** | `1133` | `d3c4e5f60718293a4b5c6d7e8f901a2b3c4d5e6f708192a3b4c5d6e7f11133` | `b1000004-0000-4000-8000-000000000004` | **Nominee** for Prop 1/2 (Daughter, age 22) |
| 5 | **Bikram Das** | `1144` | `e4d5f60718293a4b5c6d7e8f901a2b3c4d5e6f708192a3b4c5d6e7f11144` | `b1000005-0000-4000-8000-000000000005` | Owner: Prop 3 (Plots 305, 306) |
| 6 | **Manoranjan Das** | `1155` | `f5e60718293a4b5c6d7e8f901a2b3c4d5e6f708192a3b4c5d6e7f11155` | `b1000006-0000-4000-8000-000000000006` | **Nominee** for Prop 3 (Nephew) |
| 7 | **Nirmal Chandra Mondal** | `1166` | `06f708192a3b4c5d6e7f8091a2b3c4d5e6f708192a3b4c5d6e7f11166` | `b1000007-0000-4000-8000-000000000007` | Owner: Prop 4 (Plot 307, Mouza 30501108) |
| 8 | **Goutam Roy** | `1177` | `1708192a3b4c5d6e7f8091a2b3c4d5e6f708192a3b4c5d6e7f11177` | `b1000008-0000-4000-8000-000000000008` | Owner: Prop 4 (Plot 308, Mouza 30501109) |
| 9 | **Tapas Sen** | `1188` | `28192a3b4c5d6e7f8091a2b3c4d5e6f708192a3b4c5d6e7f11188` | `b1000009-0000-4000-8000-000000000009` | **Nominee** for Prop 4 |

---

## How to Login (Citizen Portal)

### Method 1: PAN + OTP (Standard)

1. Navigate to **Citizen Portal** → **Login**
2. Enter **PAN Number** (full PAN not stored; use `pan_last4` as reference)
3. Request OTP → Enter OTP sent to registered mobile
4. Access dashboard → **My Claims** → **Form-A Nomination**

> **Note**: In demo, PAN hashes are deterministic. The actual PAN numbers used for hashing:
> - `970K` → e.g., `ABCPD970K`
> - `8821` → e.g., `ABCPD8821`
> - `1122` → e.g., `ABCPD1122`
> - etc. (Pattern: `ABCPD` + `pan_last4`)

### Method 2: Direct Session Token (Dev/Testing)

For automated testing, use pre-created session tokens:

```sql
-- Query active sessions for a land owner
SELECT id, token, expires_at 
FROM citizen.session 
WHERE citizen_id = (SELECT id FROM citizen.account WHERE pan_hash = '<PAN_HASH>');
```

---

## Nomination Flow by Proposal

### Proposal 1: Single Owner (Ramesh Kumar Sahoo)
| Step | Actor | Action |
|------|-------|--------|
| 1 | **Ramesh (970K)** | Login → View Plot 301 (2.5000 ac) → Click "Nominate Family Member" |
| 2 | **Ramesh (970K)** | Select Nominee: **Rajesh Sahoo (1122, Son)** OR **Priya Sahoo (1133, Daughter)** |
| 3 | **Ramesh (970K)** | Submit Form-A → Pool created with 2.5000 ac (≥ 2.0 threshold met) |
| 4 | **Nominee (1122/1133)** | Login → View Pool → Submit Form-V Application |

### Proposal 2: Multi-Owner Family (Ramesh + Savitri)
| Step | Actor | Action |
|------|-------|--------|
| 1 | **Ramesh (970K)** | Login → View Plots 302 (1.20) + 303 (0.80) = 2.00 ac |
| 2 | **Savitri (8821)** | Login → View Plot 304 (1.50 ac) |
| 3 | **Either Owner** | Initiate **Joint Nomination** → Select Nominee: **Rajesh (1122)** OR **Priya (1133)** |
| 4 | **Both Owners** | Must **both consent** (Form-C consensus) → Pooled = 3.5000 ac |
| 5 | **Nominee** | Login → Submit Form-V → Form-VI → Form-C (pre-filled with both consents) |

### Proposal 3: Multiple Plots → Same Nominee (Bikram Das → Manoranjan Das)
| Step | Actor | Action |
|------|-------|--------|
| 1 | **Bikram (1144)** | Login → View Plot 305 (2.00 ac) → Nominate **Manoranjan (1155, Nephew)** |
| 2 | **Bikram (1144)** | Login → View Plot 306 (1.00 ac) → Nominate **SAME Nominee: Manoranjan (1155)** |
| 3 | **System** | Auto-pools both contributions → **Single Pool for Manoranjan = 3.0000 ac** |
| 4 | **Manoranjan (1155)** | Login → View single pool with 2 contributions → Submit Form-V |

> **Key Test**: Verify `nominee_pool_contribution` has 2 rows with same `pool_id` and `nominee_pan_hash = 1155`

### Proposal 4: Cross-Mouza (Nirmal + Goutam → Tapas Sen)
| Step | Actor | Action |
|------|-------|--------|
| 1 | **Nirmal (1166)** | Login → View Plot 307 (Mouza 30501108, KOTALSHOLE, 1.50 ac) |
| 2 | **Goutam (1177)** | Login → View Plot 308 (Mouza 30501109, KOTALSHOLE_ADJ, 1.00 ac) |
| 3 | **Either Owner** | Nominate **Tapas Sen (1188)** → System pools across mouzas |
| 4 | **Both Owners** | Form-C consensus required (different owners) |
| 5 | **Tapas (1188)** | Login → View cross-mouza pool (2.5000 ac) → Submit Form-V |

---

## Verification Checklist (Post-Nomination)

After Form-A submission, verify in database:

```sql
-- 1. Nominee Pool Created
SELECT pool_id, nominee_pan_hash, nominee_name, pooled_acreage, status, threshold_met
FROM employment.nominee_pool
WHERE proj_cd = '19410141030001';

-- 2. Contributions Linked Correctly
SELECT npc.pool_id, npc.share_acres, npc.share_reg_id, sr.proposal_id, ps.plot_no, ps.mouza_lgd
FROM employment.nominee_pool_contribution npc
JOIN claims.share_register sr ON sr.share_reg_id = npc.share_reg_id
JOIN acquisition.plot_schedule ps ON ps.schedule_id = sr.schedule_id
WHERE npc.pool_id IN (SELECT pool_id FROM employment.nominee_pool WHERE proj_cd = '19410141030001');

-- 3. Form-A Document Generated
SELECT di.document_instance_id, di.template_code, di.status, di.form_data
FROM public.document_instance di
WHERE di.template_code = 'FORM_A'
  AND di.form_data->>'pool_id' IN (SELECT pool_id::text FROM employment.nominee_pool WHERE proj_cd = '19410141030001');
```

---

## Expected Pool States After Nomination

| Proposal | Expected Pool Count | Pooled Acreage | Threshold Met | Nominee(s) |
|----------|---------------------|----------------|---------------|------------|
| Prop 1 | 1 | 2.5000 ac | ✅ Yes | Rajesh (1122) OR Priya (1133) |
| Prop 2 | 1 | 3.5000 ac | ✅ Yes | Rajesh (1122) OR Priya (1133) |
| Prop 3 | 1 | 3.0000 ac | ✅ Yes | Manoranjan (1155) — **2 contributions** |
| Prop 4 | 1 | 2.5000 ac | ✅ Yes | Tapas (1188) — **2 mouzas** |

---

## Troubleshooting

| Issue | Cause | Resolution |
|-------|-------|------------|
| "Threshold not met" | Pooled acreage < 2.0 | Verify all plots have `poss_status = 'TAKEN'` and Form-I `opted_monetary = false` |
| "Nominee already employed" | BR-1 violation | Check `disbursement.entitlement_ledger` for `JOB_CONSUMED` with nominee PAN |
| "Duplicate contribution" | Same share_reg_id used twice | Each plot/share can only contribute once per nominee |
| "Cross-mouza not pooling" | Mouza LGD mismatch | Verify `master.mouza` has both 30501108 and 30501109 with correct hierarchy |

---

## Quick Reference: PAN Hash → Owner Mapping

```text
970K  → Ramesh Kumar Sahoo (Primary Owner, Prop 1 & 2)
8821  → Savitri Sahoo (Spouse, Prop 2)
1122  → Rajesh Sahoo (Son, Nominee for Prop 1/2)
1133  → Priya Sahoo (Daughter, Nominee for Prop 1/2)
1144  → Bikram Das (Owner, Prop 3)
1155  → Manoranjan Das (Nephew, Nominee for Prop 3)
1166  → Nirmal Chandra Mondal (Owner, Prop 4 Mouza 1)
1177  → Goutam Roy (Owner, Prop 4 Mouza 2)
1188  → Tapas Sen (Nominee for Prop 4)
```

---

## File Locations

| Artifact | Path |
|----------|------|
| Seed SQL | `db/seed_demo_employment_4_proposals_ready_for_nomination.sql` |
| This Guide | `docs/employment_nomination_login_guide.md` |
| Form-A Template | `src/lib/engines/docx/templates/Form-A-Template.docx` |
| Form-V Template | `src/lib/engines/docx/templates/FORM-V-Template.docx` |
| Form-VI Template | `src/lib/engines/docx/templates/FORM-VI-Template.docx` |

---

> **Last Updated**: 2026-12-17  
> **Seed Version**: Compatible with `seed_demo_employment_4_proposals_ready_for_nomination.sql`  
> **Project**: `19410141030001` (Bankola CoalMine OCP Phase-I)