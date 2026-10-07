import {
  IHealthCheckRepository,
  DatabaseHealthResult,
} from '@/domain/repositories/IHealthCheckRepository'

export class HealthService {
  constructor(private readonly healthRepo: IHealthCheckRepository) {}

  async checkDatabase(): Promise<DatabaseHealthResult> {
    return this.healthRepo.checkDatabase()
  }
}
