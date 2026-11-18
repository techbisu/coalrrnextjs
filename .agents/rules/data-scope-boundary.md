# Data Scope Boundaries & User Scope Enforcement

## Core Requirements
1. **Active Scope Single Source of Truth**: User organizational scope is resolved dynamically from `user_org_scope` where `effective_to IS NULL`.
2. **Scope Hierarchy Levels**:
   - **`HQ`**: Full company-wide access across all Areas and Mines.
   - **`AREA`**: Restricted to all mines under `area_cd`.
   - **`UNIT`**: Restricted to `mine_cd` or proposals explicitly forwarded to that mine as a target recipient (`pr_scheme_ref_no` / `adjacent_mine_ids`).
3. **Mandatory Repository Usage**:
   - ALL database queries returning projects, land proposals, plot schedules, or compliance records MUST apply `UserScopeService.scopeToWhere(scope, 'area_cd', 'mine_cd')`.
   - Passes organizational filters + creator fallback (`entry_by = userId`) automatically.
4. **No Manual Filter Construction**:
   - NEVER construct raw inline `where: { area_cd: ... }` checks inside UseCases or API routes.
   - ALWAYS delegate to `UserScopeService`.
5. **Bidirectional Mine Adjacency**:
   - Adjacency is stored in `master.mine.adjacent_mine_ids`. Modifying an adjacent mine relationship syncs the array bidirectionally across both colliery master records.
6. **HQ Tier Scope & Apex Authority Exclusion (Offline Boundary)**:
   - At the Corporate Headquarters (**`HQ`**) level, **ONLY officers of the Land & Revenue / Land & Estate (L&RE) Department and the General Manager (GM L&RE)** operate within the software.
   - All other corporate apex entities (Director Personnel, Director Technical, Director Finance, CMD, Corporate Board, Ministry of Coal) are strictly **OFFLINE**; no user logs in under CMD, Board, or functional Director accounts.
   - Real-world reviews, committee clearances, board resolutions, and executive sanctions by Directors, CMD, or the Corporate Board are physical/offline governance proceedings.
   - Operating officers (HQ L&RE officers, GM L&RE, and Area officers) record these sanctions in the application exclusively via the **Milestones** system (`manual_milestone` linked to `master.milestone_definition`) with order numbers, dates, and scanned PDF attachments.
   - In-app workflow routing and stage advancements at HQ occur exclusively through HQ L&RE officers and the GM (L&RE). Never configure workflows to route to or wait on interactive CMD, Board, or Director login accounts.
