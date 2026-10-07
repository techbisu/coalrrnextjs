export interface DatabaseHealthResult {
  status: 'up' | 'down'
  responseTime?: number
  error?: string
}

export interface IHealthCheckRepository {
  checkDatabase(): Promise<DatabaseHealthResult>
}
