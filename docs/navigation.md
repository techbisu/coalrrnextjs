# Navigation Documentation

## Sidebar Layout Architecture

The main application shell (`EnterpriseShell.tsx`) uses a fixed sidebar layout constructed with custom Tailwind classes combined with Shadcn UI's standard `SidebarHeader`, `SidebarContent`, and `SidebarFooter`.

### Key Features
- **Fixed Positioning:** The sidebar (`<aside>`) uses `lg:sticky lg:top-14 lg:h-[calc(100vh-3.5rem)]` layout to remain pinned to the left edge of the screen, underneath the global navigation header. It never scrolls with the main page body.
- **Internal Scroll (Scrollbar Hidden):** 
  - The menu list is rendered inside a `SidebarContent` wrapper with `overflow-y-auto`. 
  - To maintain a clean UI, the visible scrollbar is hidden using custom CSS in `globals.css` (`.sidebar-scroll` class), but the container remains fully scrollable via mouse wheel, trackpad, and keyboard accessibility.
- **Application Versioning:** The sidebar footer (`SidebarFooter`) displays the current application version, which is read directly from the root `package.json` (`version` property) to ensure a single source of truth without hardcoding. The translation key `shell.version` handles localization for the label.

## Module-Wise Menu Serialization Architecture

The sidebar navigation strictly implements the sequential statutory lifecycle of coal mining land acquisition, rehabilitation, and resettlement (COALRR spec), driven by a single source of truth (`src/lib/constants/navigation.ts`).

### 1. Overview Section (`section: 'overview'`)
Cross-cutting overview and queue items:
- **Dashboard** (`/`): Cross-module KPIs, SLA countdowns, and pending approvals.
- **Workflow Inbox** (`/workflows`): Pending approvals and state machine transitions across all modules.

### 2. Lifecycle Modules (`section: 'modules'`)
Ordered strictly in numerical sequence from `M01` to `M10` with sequential badges:
- `M01`: **Project Master & GIS** (`/projects`)
- `M02`: **Land Acquisition** (`/proposals`)
- `M03`: **Form-I Claim Wizard** (`/claims`)
- `M04`: **Compensation Payroll** (`/payrolls`)
- `M05`: **Physical Possession** (`/possession`)
- `M06`: **PAF Census Register** (`/paf-census`)
- `M07`: **R&R Asset Proposal** (`/rnr-asset`)
- `M08`: **Disbursement & Ledger** (`/disbursement` — includes deep-link to `/payment-ledger` for SHA-256 audit verification)
- `M09`: **Nominee Package Deal** (`/nomination`)
- `M10`: **Employment Verification** (`/employment` — internal ECL verification console; per DEC-3 realm separation, candidate application intake is exclusively handled via the Citizen Portal `/citizen`)

### 3. Administration Section (`section: 'admin'`)
Dedicated system governance and platform configuration:
- **System Settings** (`/admin/settings`)
- **Audit Logs** (`/admin/audit-logs`)
- **User Directory** (`/admin/users`)
- **Roles & Permissions** (`/admin/roles`)
- **Master Data** (`/admin/master-data`)
- **Localization Engine** (`/admin/localization`)

## URL State & Authentication Routing

The `EnterpriseShell.tsx` relies on the centralized `AuthProvider` to determine if a user is logged in. 

- **State Sync via Redirect:** When the `AuthProvider` detects that a session is cleared (e.g., after the user clicks Logout), `EnterpriseShell.tsx` uses a `useEffect` hook to explicitly trigger `router.replace('/')`. 
- **Preventing Stale URLs:** Without this redirect, swapping the UI to `<AuthView />` would leave the browser's URL and title stuck on the previous page (e.g. `/profile`). The strict redirection ensures the browser natively updates the address bar and page title, maintaining a polished Enterprise UX.

