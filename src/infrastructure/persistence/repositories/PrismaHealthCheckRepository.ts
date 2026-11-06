import { db } from '@/lib/db'
import {
  IHealthCheckRepository,
  DatabaseHealthResult,
} from '@/domain/repositories/IHealthCheckRepository'

export class PrismaHealthCheckRepository implements IHealthCheckRepository {
  async checkDatabase(): Promise<DatabaseHealthResult> {
    const dbStart = Date.now()
    try {
      await db.$queryRaw`SELECT 1`
      const dbTime = Date.now() - dbStart
      return {
        status: 'up',
        responseTime: dbTime,
      }
    } catch (error: any) {
      return {
        status: 'down',
        error: error?.message || 'Database connection error',
      }
    }
  }
}
