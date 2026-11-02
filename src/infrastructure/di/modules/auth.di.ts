import { PrismaMineRepository } from '@/infrastructure/persistence/repositories/PrismaMineRepository'
import { PrismaUserOrgScopeRepository } from '@/infrastructure/persistence/repositories/PrismaUserOrgScopeRepository'
import { PrismaRoleRepository } from '@/infrastructure/persistence/repositories/PrismaRoleRepository'
import { PrismaPermissionRepository } from '@/infrastructure/persistence/repositories/PrismaPermissionRepository'
import { PrismaCitizenRepository } from '@/infrastructure/persistence/repositories/PrismaCitizenRepository'

import { AssignUserScopeUseCase } from '@/application/use-cases/org/AssignUserScopeUseCase'
import { TransferUserUseCase } from '@/application/use-cases/org/TransferUserUseCase'
import { UpdateMineAdjacencyUseCase } from '@/application/use-cases/org/UpdateMineAdjacencyUseCase'
import { OrgQueryService } from '@/application/services/OrgQueryService'

import { AuthorizationService } from '@/core/authorization/services/AuthorizationService'
import { RoleService } from '@/core/authorization/services/RoleService'
import { PermissionService } from '@/core/authorization/services/PermissionService'

const globalForAuthDI = globalThis as unknown as {
  assignUserScopeUseCase: AssignUserScopeUseCase | undefined
  transferUserUseCase: TransferUserUseCase | undefined
  updateMineAdjacencyUseCase: UpdateMineAdjacencyUseCase | undefined
  orgQueryService: OrgQueryService | undefined
  userOrgScopeRepository: PrismaUserOrgScopeRepository | undefined
  citizenRepository: PrismaCitizenRepository | undefined
  authService: AuthorizationService | undefined
  roleService: RoleService | undefined
  permissionService: PermissionService | undefined
}

const mineRepository = new PrismaMineRepository()
const userOrgScopeRepository = new PrismaUserOrgScopeRepository()
const roleRepository = new PrismaRoleRepository()
const permissionRepository = new PrismaPermissionRepository()
const citizenRepository = new PrismaCitizenRepository()

export const assignUserScopeUseCase = globalForAuthDI.assignUserScopeUseCase ?? new AssignUserScopeUseCase(userOrgScopeRepository)
export const transferUserUseCase = globalForAuthDI.transferUserUseCase ?? new TransferUserUseCase(userOrgScopeRepository)
export const updateMineAdjacencyUseCase = globalForAuthDI.updateMineAdjacencyUseCase ?? new UpdateMineAdjacencyUseCase(mineRepository)
export const orgQueryService = globalForAuthDI.orgQueryService ?? new OrgQueryService(mineRepository, userOrgScopeRepository)
export const userOrgScopeRepositoryExport =
  globalForAuthDI.userOrgScopeRepository && typeof globalForAuthDI.userOrgScopeRepository.getActiveScopesByUserId === 'function'
    ? globalForAuthDI.userOrgScopeRepository
    : userOrgScopeRepository

export const roleRepositoryExport = roleRepository
export const permissionRepositoryExport = permissionRepository
export const citizenRepositoryExport = globalForAuthDI.citizenRepository ?? citizenRepository
export { roleRepository, permissionRepository, citizenRepository }

export const authService = globalForAuthDI.authService ?? new AuthorizationService(roleRepository, permissionRepository)
export const roleService = globalForAuthDI.roleService ?? new RoleService(roleRepository, permissionRepository)
export const permissionService = globalForAuthDI.permissionService ?? new PermissionService(permissionRepository)

if (process.env.NODE_ENV !== 'production') {
  globalForAuthDI.assignUserScopeUseCase = assignUserScopeUseCase
  globalForAuthDI.transferUserUseCase = transferUserUseCase
  globalForAuthDI.updateMineAdjacencyUseCase = updateMineAdjacencyUseCase
  globalForAuthDI.orgQueryService = orgQueryService
  globalForAuthDI.userOrgScopeRepository = userOrgScopeRepositoryExport
  globalForAuthDI.citizenRepository = citizenRepositoryExport
  globalForAuthDI.authService = authService
  globalForAuthDI.roleService = roleService
  globalForAuthDI.permissionService = permissionService
}
