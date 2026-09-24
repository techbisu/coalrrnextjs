# Admin Module (Users & RBAC)

## What it does
The Admin module handles user management, role management, and granular permissions for the system. It enables assigning roles to users, managing the permissions bound to each role, and enforcing authorization rules via middleware and UI barriers.

## Architecture & Data Flow
The module is designed using Clean Architecture principles, completely decoupling the business logic from the database implementation (Prisma).

**Data Flow Sequence:**
1. **Domain Entity:** Core models encapsulating business invariants (`AdminUser`, `AdminRole`, `AdminPermission`).
2. **Repository Interface:** Defined in the domain layer (`IAdminUserRepository`, `IAdminRoleRepository`).
3. **Repository Implementation:** The Prisma adapters (`PrismaAdminUserRepository`, `PrismaAdminRoleRepository`) map raw database rows into Domain Entities via the Reconstitution pattern (`Entity.reconstitute()`).
4. **Use Case:** Application layer orchestrates business flows. Extracts required data from domain entities and maps to generic DTOs.
5. **Presentation (Server Actions):** Calls Use Cases and handles UI state revalidation (e.g., `createRoleAction`).
6. **UI:** Client-side React components (e.g., `RolesPermissionsView.tsx`, `UsersTableView.tsx`).

## Key Files Touched
- [`src/modules/admin/users/domain/entities/AdminUser.ts`](file:///d:/coalrrnextjs/src/modules/admin/users/domain/entities/AdminUser.ts): Domain entity for Users.
- [`src/modules/admin/roles/domain/entities/AdminRole.ts`](file:///d:/coalrrnextjs/src/modules/admin/roles/domain/entities/AdminRole.ts): Domain entity for Roles.
- [`src/modules/admin/roles/domain/entities/AdminPermission.ts`](file:///d:/coalrrnextjs/src/modules/admin/roles/domain/entities/AdminPermission.ts): Domain entity for Permissions.
- [`src/modules/admin/users/infrastructure/persistence/PrismaAdminUserRepository.ts`](file:///d:/coalrrnextjs/src/modules/admin/users/infrastructure/persistence/PrismaAdminUserRepository.ts): User repository implementation.
- [`src/modules/admin/roles/infrastructure/persistence/PrismaAdminRoleRepository.ts`](file:///d:/coalrrnextjs/src/modules/admin/roles/infrastructure/persistence/PrismaAdminRoleRepository.ts): Role repository implementation.
- `src/modules/admin/users/application/use-cases/*`: All use cases for User lifecycle.
- `src/modules/admin/roles/application/use-cases/*`: All use cases for Roles/Permissions lifecycle.
- `src/modules/admin/roles/presentation/actions.ts`: Presentation layer server actions for roles.
- `src/modules/admin/users/presentation/actions.ts`: Presentation layer server actions for users.
- [`src/app/api/users/[id]/route.ts`](file:///d:/coalrrnextjs/src/app/api/users/[id]/route.ts): API route for retrieving user details with roles and organizational scopes.
- [`src/infrastructure/di/modules/admin.di.ts`](file:///d:/coalrrnextjs/src/infrastructure/di/modules/admin.di.ts): Dependency Injection container registration for the Admin module.
- [`tests/unit/users/user-route.test.ts`](file:///d:/coalrrnextjs/tests/unit/users/user-route.test.ts): Unit test suite verifying `/api/users/[id]` route resolution.

## API Endpoints

| Method | Route | Permission | Description |
|---|---|---|---|
| `GET` | `/api/users/[id]` | `user.view` | Retrieves user profile, assigned roles, and organizational scopes (area/mine) |

### User Lookup Resolution (`/api/users/[id]`)
- **Primary Key Alignment**: The underlying Prisma model and Postgres table define `user_id` (`Int`) as the primary key of `public.user`.
- **Numeric vs String Parameter Resolution**:
  - If `id` is numeric, the route queries `where: { user_id: numId }`. (Fix: avoids invalid Prisma queries attempting to filter by `id`).
  - If `id` is a string, it falls back to matching by email or name: `where: { OR: [{ email: id }, { name: id }] }`.
- **Relational Scope Hydration**: The endpoint hydrates active roles from `public.model_has_role` and organizational assignments from `public.user_org_scope` (joining `area.area_en` and `mine.mine_en`).
- **Response Format**: Formats output with normalized `id: user.user_id`, `role_name`, `area_name`, and `mine_name`.
- **Security**: Strictly guarded by `authorizeApi('user.view')`.

## Packages Used
- `@prisma/client`: Only inside the infrastructure/persistence layer for executing DB queries.
- `zod`: For input validation inside Server Actions.
