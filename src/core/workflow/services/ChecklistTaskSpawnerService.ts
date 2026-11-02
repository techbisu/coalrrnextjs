export class ChecklistTaskSpawnerService {
  /**
   * Spawns checklist tasks for a specific process phase.
   * Decommissioned: workflow_task table dropped in M81.
   */
  async spawnChecklistTasks(_params: any): Promise<{ spawned: number; tasks: any[] }> {
    return { spawned: 0, tasks: [] };
  }
}

export const checklistTaskSpawnerService = new ChecklistTaskSpawnerService();
