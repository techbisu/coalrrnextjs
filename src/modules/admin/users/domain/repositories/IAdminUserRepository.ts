import { AdminUser } from '../entities/AdminUser'

export interface IAdminUserRepository {
  findAll(): Promise<AdminUser[]>
  findPaginated(params: { page: number, limit: number, search?: string, status?: 'verified' | 'unverified' }): Promise<{ data: AdminUser[], total: number, unverifiedCount: number }>
  findById(id: string | number): Promise<AdminUser | null>
  findByEmail(email: string): Promise<AdminUser | null>
  updatePasswordHash(userId: number, passwordHash: string): Promise<void>
  create(user: AdminUser): Promise<AdminUser>
  update(user: AdminUser): Promise<AdminUser>
  delete(id: string | number): Promise<void>
  getUserDetails(idOrIdentifier: string): Promise<any | null>
  getUserProfile(userId: number): Promise<{ user: any; scope: any; roles: any[] } | null>
  updateProfile(userId: number, data: { name: string; designation?: string | null; mobile?: string | null; email?: string | null }): Promise<any>
  changePassword(userId: number, currentPassword: string, newPassword: string): Promise<{ success: boolean; error?: string }>
}
