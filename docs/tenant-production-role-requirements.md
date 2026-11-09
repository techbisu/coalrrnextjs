# Production Tenant/RLS Role Requirements

Status: requirements only; no GRANT/REVOKE or role changes applied.

## Required runtime role

Production application and workers must use a dedicated non-superuser role, for example `coalrr_app` (final name supplied by deployment configuration). The role must not own tenant-protected tables and must not inherit an unrestricted owner role.

## Required capabilities

- `CONNECT` to the application database.
- `USAGE` on required schemas.
- `SELECT` on shared reference data.
- Only approved DML on non-financial operational tables.
- `EXECUTE` on approved financial procedures, including ledger append/reversal procedures.
- Ability to call `set_config` for transaction-local application settings.

## Explicit restrictions

The runtime role must not have:

- `SUPERUSER`;
- `BYPASSRLS`;
- ownership of protected tables;
- unrestricted `TRUNCATE`;
- direct `UPDATE` or `DELETE` on `disbursement.form_d_ledger`;
- direct ledger `INSERT` outside approved procedures;
- membership in a role that grants the above privileges.

## Separate roles

Use separate roles for:

- application runtime;
- background workers if worker privileges differ;
- migrations/DBA operations;
- backup/restore operations;
- controlled administrative access.

Admin and worker access modes must be explicit and audited. Missing `app.access_mode` must not imply admin access.

## Validation checklist

Before enabling RLS in production, verify as the actual runtime role:

```sql
SELECT current_user, session_user;
SELECT rolsuper, rolbypassrls, rolinherit
FROM pg_roles
WHERE rolname = current_user;
```

Also verify table ownership, role memberships, grants, RLS state, and direct ledger write attempts. Do not validate with `postgres` or a table-owner connection because those roles bypass RLS and can invalidate isolation tests.

## Deployment inputs still required

- final runtime role name;
- worker role name, if separate;
- migration/DBA role name;
- production database name and host;
- approved admin access model;
- backup role and restore target.
