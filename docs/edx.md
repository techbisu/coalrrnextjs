# External Data Exchange (EDX) Subsystem & Integration Strategy

## 1. System Overview & Purpose

The **External Data Exchange (EDX)** subsystem models and enforces statutory paper-world and external authority exchanges required throughout Coal India Limited (CIL / ECL) land acquisition and compensation workflows.

Under Indian statutory acts (Coal Bearing Areas (Acquisition & Development) Act 1957, RFCTLARR Act 2013, and State Land Revenue codes), critical milestones occur outside the digital boundaries of the enterprise application:
1. **Ministry of Coal (MoC)**: Gazette notifications published in the Official Gazette of India (Section 4, Section 7, Section 9, Section 11).
2. **State Revenue & District Administration**: State LA applications, statutory cost deposits to treasury, Section 19 notifications, and physical possession handovers.
3. **Board / Executive Sanctions**: CMD administrative approvals, Functional Directors consents, and Board deviation resolutions.

The EDX subsystem acts as the authoritative ledger and verification gatekeeper, preventing premature workflow advancement until statutory outcomes are formally recorded with legal proof.

---

## 2. Core Architecture

The EDX subsystem adheres to Clean Architecture and DDD principles:

```
┌──────────────────────────────────────────────────────────────┐
│                    Workflow Engine / UI                     │
│        (TaskWorkflowEngine / Transition API Route)           │
└──────────────────────────────┬───────────────────────────────┘
                               │
                               ▼
┌──────────────────────────────────────────────────────────────┐
│                      EdxOutcomeGuard                         │
│     (Evaluates phase statutory prerequisites & returns)      │
└──────────────────────────────┬───────────────────────────────┘
                               │
                               ▼
┌──────────────────────────────────────────────────────────────┐
│                       EdxFactsLoader                         │
│           (Loads latest facts from edx.exchange)             │
└──────────────────────────────┬───────────────────────────────┘
                               │
                               ▼
┌──────────────────────────────────────────────────────────────┐
│                    PostgreSQL (edx schema)                   │
│          edx.exchange ──FK──> master.external_exchange_type  │
└──────────────────────────────────────────────────────────────┘
```

### 2.1 Database Entities

- **`master.external_exchange_type`**: Master catalog of statutory exchange types, defining expected lead times, blocking nature, and JSON-schema for expected return outcome payloads.
- **`edx.exchange`**: Transactional ledger recording every dispatched request and returned/recorded outcome:
  - `entity_type`: Target entity (e.g., `acq_land_schedule`, `compensation_payroll`).
  - `entity_id`: UUID or code of the entity.
  - `exchange_type`: Foreign key to `master.external_exchange_type`.
  - `status`: `DISPATCHED` | `RECORDED` | `CANCELLED`.
  - `outcome_code`: Statutory outcome (e.g., `NOTIFIED`, `APPROVED`, `SANCTIONED`, `CONSENTED`, `DEPOSITED`).
  - `outcome_payload`: Structured JSON payload (e.g., Gazette publication number, gazette date, challan number, sanction reference).

---

## 3. Statutory Phase Requirements Matrix

The `EdxOutcomeGuard` enforces the following prerequisites before forward transitions are permitted:

| Workflow Phase | Required Exchange Type | Required Status | Allowed Outcome Codes | Backward / Return Transition Exemption |
| :--- | :--- | :--- | :--- | :--- |
| `GazetteS4Pending` | `MOC_GAZETTE_S4` | `RECORDED` | `APPROVED`, `PUBLISHED`, `NOTIFIED` | Exempt on return to `AdministrativeApproval` |
| `GazetteS7Pending` | `MOC_GAZETTE_S7` | `RECORDED` | `APPROVED`, `PUBLISHED`, `NOTIFIED` | Exempt on return to `Sec7Preparation` |
| `GazetteS9Pending` | `MOC_GAZETTE_S9` | `RECORDED` | `APPROVED`, `PUBLISHED`, `NOTIFIED` | Exempt on return to `CensusInProgress` |
| `GazetteS11Pending` | `MOC_GAZETTE_S11` | `RECORDED` | `APPROVED`, `PUBLISHED`, `NOTIFIED` | Exempt on return to `GazetteS9Published` |
| `DirectorConsentPending` / `DirectorConsent` | `DIRECTOR_CONSENT` | `RECORDED` | `APPROVED`, `CONSENTED` | Exempt on return to `HqVetting` |
| `CmdSanctionPending` / `CmdSanction` | `CMD_SANCTION` | `RECORDED` | `APPROVED`, `SANCTIONED` | Exempt on return to `DirectorConsent` |
| `BoardEscalation` | `BOARD_DEVIATION` | `RECORDED` | `APPROVED`, `REJECTED` | Exempt on return to `AreaVetting` |
| `StateLaApplicationPending` | `STATE_LA_APPLICATION` | `RECORDED` | `APPROVED`, `ACCEPTED`, `SUBMITTED`, `RECORDED` | Exempt on return to `AdministrativeApproval` |
| `CostDepositPending` | `STATE_COST_DEPOSIT` | `RECORDED` | `APPROVED`, `DEPOSITED`, `CONFIRMED`, `RECORDED` | Exempt on return to `StateLaApplicationPending` |
| `Sec19Pending` | `STATE_RFCTLARR_19` | `RECORDED` | `APPROVED`, `PUBLISHED`, `NOTIFIED` | Exempt on return to `CostDepositPending` |

---

## 4. Phase-2 External Bridge Strategy

As formally defined in the PRD Close-Out Order:
- **Phase-1 (Current Implementation)**:
  - **Internal Workflow & Ledger Gate**: The system handles paper-world processes. Officers physically dispatch notices and receive hard-copy gazettes/orders. Officers or clerks log the return details into `edx.exchange` (with dossier file upload or reference numbers).
  - The workflow transitions check `EdxOutcomeGuard` against the internal DB ledger.
- **Phase-2 (External Integration Bridge)**:
  - Direct machine-to-machine API connectors to:
    - Central Government e-Gazette API (automatic ingest of Section 4/7/9/11 notification PDFs).
    - State Land Records Web Services (Banglarbhumi, Jharbhoomi).
    - Public Financial Management System (PFMS) & Core Banking RTGS.
  - The Phase-2 bridge will consume external webhooks and asynchronously dispatch the same `edx.exchange` outcome recordings through `JobDispatcherService`.

---

## 5. Developer & Automated Test Mocking

To enable seamless development, local testing, and automated end-to-end regression without manual SQL scripts:

### 5.1 Use Case: `MockEdxOutcomeUseCase`
Located at `src/application/use-cases/edx/MockEdxOutcomeUseCase.ts`, registered in Container as `Container.mockEdxOutcomeUseCase`:

```ts
import { mockEdxOutcomeUseCase } from '@/infrastructure/di/Container'

// Example 1: Simulate Gazette Section 4 notification approval
const result = await mockEdxOutcomeUseCase.execute({
  entityType: 'acq_land_schedule',
  entityId: 'prop-123',
  phase: 'GazetteS4Pending', // Automatically maps to MOC_GAZETTE_S4 and NOTIFIED
})

// Example 2: Simulate CMD Sanction on a Compensation Payroll
const sanctionResult = await mockEdxOutcomeUseCase.execute({
  entityType: 'compensation_payroll',
  entityId: 'pay-456',
  phase: 'CmdSanction', // Automatically maps to CMD_SANCTION and SANCTIONED
  outcomeCode: 'SANCTIONED',
  recordedBy: 'cmd_officer',
})
```

### 5.2 Developer HTTP Endpoint
An authorized developer API route is provided for Postman, scripts, and frontend dev controls:
- **Route**: `POST /api/dev/edx/mock`
- **Security**: Disabled in production unless `ENABLE_DEV_ENDPOINTS=true`.
- **Payload**:
```json
{
  "entityType": "acq_land_schedule",
  "entityId": "prop-12345",
  "phase": "GazetteS4Pending"
}
```
- **Response** (`200 OK`):
```json
{
  "success": true,
  "message": "EDX outcome successfully recorded for acq_land_schedule:prop-12345",
  "exchange": {
    "exchangeId": "b182cb05-4f40-4dc9-9801-71fa84c2f66e",
    "entityType": "acq_land_schedule",
    "entityId": "prop-12345",
    "exchangeType": "MOC_GAZETTE_S4",
    "status": "RECORDED",
    "outcomeCode": "NOTIFIED",
    "recordedBy": "dev-tester",
    "recordedTs": "1727171400",
    "remarks": "Dev/Test simulated EDX paper exchange"
  }
}
```

### 5.3 Global Test Environment Bypass
For headless CI runs or test suites that do not test EDX specifically, setting:
```bash
EDX_BYPASS_GUARDS=true
```
in the environment allows `EdxOutcomeGuard` to permit all forward transitions unconditionally without querying `edx.exchange`.
