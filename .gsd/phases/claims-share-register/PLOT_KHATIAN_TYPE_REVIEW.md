# Architecture & Implementation Review: Plot & Khatian Types and Generation Logic

## 1. Executive Summary

This review analyzes the implementation of **Plot Number Types (`LR`, `RS`, `CS`)**, **Khatian Types (`LR`, `RS`, `CS`)**, **Plot Number Generation Logic**, and **Khatian ID Generation Logic** across the COALRR system, specifically focusing on the **Register Land Share Entry** panel (`ShareRegisterPanel.tsx`) and the underlying persistence layer (`PrismaKhatianRepository.ts`, `PrismaShareRegisterRepository.ts`, `plot.utils.ts`).

---

## 2. Current State vs Required Specifications

### Specification 1: Show Plot Number Type (`LR`, `RS`, `CS`) in Register Land Share Entry
- **Requirement**: The Register Land Share Entry form must display the plot number type tag (`LR`, `RS`, `CS`) using the canonical plot utility functions (`getDisplayPlotNo` / `getPlotTypeLabel`).
- **Current Gap**:
  - In `PrismaShareRegisterRepository.ts:229-241` (`getShareRegisterView`), `allProposalPlots` selects only `schedule_id`, `plot_id`, `plot_no`, `to_be_acquired_area`, `total_ror_area`, `mouza`. It **omits** `plot_ty`, `state_lgd`, and `mouza_lgd`.
  - In `ShareRegisterPanel.tsx:428-433`, the plot dropdown displays raw `Plot No: {p.plot_no}` rather than calling `getDisplayPlotNo(p.plot_no, p.state_lgd, p.mouza_lgd, p.plot_ty)`.
  - In `ShareRegisterPanel.tsx:438-448`, the Plot Number input field does not display a plot type badge or indicator (`LR`/`RS`/`CS`).
- **Solution**:
  1. Add `plot_ty: true`, `state_lgd: true`, `mouza_lgd: true` to `allProposalPlots` in `PrismaShareRegisterRepository.ts`.
  2. In `ShareRegisterPanel.tsx`, format dropdown entries using `getDisplayPlotNo(p.plot_no, p.state_lgd, p.mouza_lgd, p.plot_ty)` (e.g. `LR 104 • Mouza: Haripur • Total Area: 0.5000 Acres`).
  3. When a plot is selected from the dropdown, auto-populate the plot type and display a visual badge (`LR`, `RS`, `CS`).

---

### Specification 2: Khatian Type Dropdown (`LR`, `RS`, `CS`)
- **Requirement**: The form must include a Khatian Type dropdown (`LR`, `RS`, `CS`) aligned with the single-digit database integer codes (`1`, `2`, `3`).
- **Current Gap**:
  - `ShareRegisterPanel.tsx:451-460` only has a text input for `newKhatianNo`. There is no `khatian_type` state or selector.
  - When submitting (`handleAddSubmit`), `khatian_type` is not passed in the mutation payload.
  - `POST /api/claims/share-register` (`route.ts`) does not read `khatian_type` from `body`.
- **Solution**:
  1. Add `const [newKhatianType, setNewKhatianType] = React.useState("1")` in `ShareRegisterPanel.tsx`.
  2. Add a `Select` dropdown for Khatian Type next to Khatian Number with options:
     - `LR (Land Reforms / Hal)` $\rightarrow$ code `'1'`
     - `RS (Revisional Settlement / Sabik)` $\rightarrow$ code `'2'`
     - `CS (Cadastral Survey)` $\rightarrow$ code `'3'`
  3. Auto-sync `newKhatianType` when a plot schedule is chosen.
  4. Include `khatian_type: newKhatianType` in payload to `POST /api/claims/share-register`.

---

### Specification 3 & 4: Khatian ID Generation & Special Character Sanitization (`/` $\rightarrow$ `_`)
- **Requirement**:
  $$\text{khatian\_id} = \text{mouza\_lgd} + \text{khatian\_type (single digit int)} + \text{sanitized\_khatian\_no}$$
  Where any special character `/` (e.g. `345/2`) in `khatian_no` **must be replaced with `_`** in `khatian_id` (e.g. `28190521345_2`).
  In the database table `master.khatian`:
  - `khatian_id` (PK, `VarChar(64)`): `28190521345_2`
  - `khatian_no` (`VarChar(50)`): `345/2` (preserves original human notation)
  - `mouza_lgd` (`BigInt`): `2819052`
  - `khatian_type` (`VarChar(10)`): `'1'`
- **Current Gap**:
  - In `PrismaKhatianRepository.ts:48`:
    ```ts
    const cleanNo = params.khatianNo.trim()
    const khatianType = getPlotTypeCode(params.khatianType) || '1'
    const khatianId = `${params.mouzaLgd}${khatianType}${cleanNo}`
    ```
    If `params.khatianNo` is `345/2`, `khatianId` becomes `28190521345/2` containing an unescaped `/`.
  - In `PrismaShareRegisterRepository.ts:444` (`addEntry`), `khatian_id` is **never linked or populated**—`share_register.create` ignores `khatian_no` completely, leaving `khatian_id: null`.
- **Solution**:
  1. Add canonical `generateKhatianId` helper to `src/shared/utils/plot.utils.ts`.
  2. Update `PrismaKhatianRepository.getOrCreate()` to sanitize `/` to `_`.
  3. Update `PrismaShareRegisterRepository.addEntry()` to get-or-create the khatian record and store `khatian_id: khatian.khatian_id` in `claims.share_register`.

---

## 3. Canonical Logic Implementations

### 3.1 New Canonical Helper in `src/shared/utils/plot.utils.ts`

```typescript
/**
 * Canonical Land Record Type Definitions
 */
export const LAND_RECORD_TYPES = [
  { code: '1', label: 'LR', description: 'Land Reforms (Hal / Current)' },
  { code: '2', label: 'RS', description: 'Revisional Settlement (Sabik)' },
  { code: '3', label: 'CS', description: 'Cadastral Survey' },
] as const;

/**
 * Generates canonical khatian_id: mouza_lgd + khatian_type (int: '1'|'2'|'3') + sanitized khatian_number
 * Replaces any special character '/' in khatian_no with '_' (e.g., '345/2' -> '345_2')
 */
export function generateKhatianId({
  mouzaLgd,
  khatianType,
  khatianNo,
}: {
  mouzaLgd: string | number | bigint;
  khatianType: string | number | null | undefined;
  khatianNo: string;
}): string {
  const safeMouzaLgd = mouzaLgd ? String(mouzaLgd).trim() : '';
  const typeCode = getPlotTypeCode(khatianType); // '1' = LR, '2' = RS, '3' = CS
  const cleanNo = String(khatianNo || '').trim().replace(/\//g, '_');
  return `${safeMouzaLgd}${typeCode}${cleanNo}`.trim();
}
```

### 3.2 Update `PrismaKhatianRepository.ts`

```typescript
// src/infrastructure/persistence/repositories/PrismaKhatianRepository.ts
async getOrCreate(params: {
  mouzaLgd: bigint
  khatianNo: string
  khatianType?: string
  actor?: string
}, tx?: TxClient): Promise<any> {
  const client = this.getDb(tx)
  const cleanNo = params.khatianNo.trim()
  const khatianType = getPlotTypeCode(params.khatianType) || '1'
  
  // Canonical generation replacing '/' with '_'
  const sanitizedNo = cleanNo.replace(/\//g, '_')
  const khatianId = `${params.mouzaLgd}${khatianType}${sanitizedNo}`
  const epoch = nowEpoch()
  const actor = params.actor || 'system'

  const existing = await client.khatian.findFirst({
    where: {
      OR: [
        { khatian_id: khatianId },
        {
          mouza_lgd: params.mouzaLgd,
          khatian_no: cleanNo,
          khatian_type: khatianType,
        },
      ],
    },
  })

  if (existing) {
    return existing
  }

  return client.khatian.create({
    data: {
      khatian_id: khatianId,
      khatian_no: cleanNo, // Preserves human readable '345/2'
      mouza_lgd: params.mouzaLgd,
      khatian_type: khatianType,
      total_area: 0,
      entry_by: actor,
      entry_ts: epoch,
    },
  })
}
```

### 3.3 Update `PrismaShareRegisterRepository.ts`

```typescript
// 1. in getShareRegisterView:
const allProposalPlots = targetProposalId
  ? await db.plot_schedule.findMany({
      where: { proposal_id: targetProposalId },
      select: {
        schedule_id: true,
        plot_id: true,
        plot_no: true,
        plot_ty: true,
        state_lgd: true,
        mouza_lgd: true,
        to_be_acquired_area: true,
        total_ror_area: true,
        mouza: { select: { mouza_en: true, mouza_loc_vern: true } },
      },
      orderBy: { plot_no: 'asc' },
    })
  : []

// 2. in addEntry:
async addEntry(data: {
  proposal_id: string
  schedule_id?: string
  owner_name: string
  pan_no?: string
  owner_type?: string
  khatian_no?: string
  khatian_type?: string
  dept_code?: string
  actor: string
}): Promise<any> {
  // ... resolve proposal, schedId, plotId ...

  let khatianId: string | null = null
  if (data.khatian_no?.trim()) {
    const sched = await db.plot_schedule.findUnique({
      where: { schedule_id: schedId },
      select: { mouza_lgd: true },
    })
    const mouzaLgd = sched?.mouza_lgd ? BigInt(sched.mouza_lgd) : BigInt(1)
    const khatianType = getPlotTypeCode(data.khatian_type) || '1'
    const sanitizedNo = data.khatian_no.trim().replace(/\//g, '_')
    khatianId = `${mouzaLgd}${khatianType}${sanitizedNo}`

    // Upsert master.khatian record
    await db.khatian.upsert({
      where: { khatian_id: khatianId },
      update: { khatian_no: data.khatian_no.trim() },
      create: {
        khatian_id: khatianId,
        khatian_no: data.khatian_no.trim(),
        mouza_lgd: mouzaLgd,
        khatian_type: khatianType,
        total_area: 0,
        entry_by: data.actor,
      },
    })
  }

  return db.share_register.create({
    data: {
      share_reg_id: `SRG-${randomUUID().slice(0, 8).toUpperCase()}`,
      proposal_id: data.proposal_id,
      schedule_id: schedId,
      acq_mode_id: proposal.acq_mode_id,
      plot_id: plotId,
      khatian_id: khatianId, // Now properly linked!
      owner_id: ownerId,
      owner_type: data.owner_type || 'CITIZEN',
      dept_code: data.dept_code || null,
      dept_name: data.owner_type === 'GOVT_DEPARTMENT' ? data.owner_name : null,
      share_status: data.owner_type === 'GOVT_DEPARTMENT' ? 'AUTO_CLAIMED' : 'UNCLAIMED',
      entry_by: data.actor,
    },
  })
}
```

### 3.4 Update `ShareRegisterPanel.tsx` UI Form

```tsx
// 1. Plot Selector Dropdown
<SelectContent>
  {data.plot_schedules.map((p) => {
    const displayPlot = getDisplayPlotNo(p.plot_no, p.state_lgd, p.mouza_lgd, p.plot_ty);
    return (
      <SelectItem key={p.schedule_id} value={p.schedule_id} className="text-xs">
        {displayPlot} {p.mouza_name ? `• Mouza: ${p.mouza_name}` : ""} {p.area ? `• Total Area: ${p.area} Acres` : ""}
      </SelectItem>
    );
  })}
</SelectContent>

// 2. Khatian Type and Number Inputs
<div className="space-y-1.5">
  <Label className="text-xs font-semibold">Khatian Type *</Label>
  <Select value={newKhatianType} onValueChange={setNewKhatianType}>
    <SelectTrigger className="h-9 text-xs bg-background">
      <SelectValue />
    </SelectTrigger>
    <SelectContent>
      <SelectItem value="1" className="text-xs">LR (Land Reforms / Hal)</SelectItem>
      <SelectItem value="2" className="text-xs">RS (Revisional / Sabik)</SelectItem>
      <SelectItem value="3" className="text-xs">CS (Cadastral Survey)</SelectItem>
    </SelectContent>
  </Select>
</div>

<div className="space-y-1.5">
  <Label className="text-xs font-semibold">Khatian Number</Label>
  <Input
    type="text"
    placeholder="e.g. 345/2"
    value={newKhatianNo}
    onChange={(e) => setNewKhatianNo(e.target.value)}
    className="h-9 text-xs font-mono bg-background"
  />
  <p className="text-[11px] text-muted-foreground">Special character / is converted to _ for DB ID</p>
</div>
```

---

## 4. Verification & Testing Matrix

| Component / Layer | Test Case | Expected Result |
|---|---|---|
| `plot.utils.ts` | `generateKhatianId({ mouzaLgd: '2819052', khatianType: '1', khatianNo: '345/2' })` | `'28190521345_2'` |
| `plot.utils.ts` | `generateKhatianId({ mouzaLgd: '2819052', khatianType: 'RS', khatianNo: '12' })` | `'2819052212'` |
| `PrismaKhatianRepository` | `getOrCreate` with `khatianNo: '501/A'` | Creates `khatian_id: '...501_A'`, `khatian_no: '501/A'` |
| `ShareRegisterPanel.tsx` | Plot selection from Land Schedule | Dropdown labels show `LR 104`, `RS 12` |
| `ShareRegisterPanel.tsx` | Khatian input with `/` | Saves `khatian_id` in `claims.share_register` with `_` |

