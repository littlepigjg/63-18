import { JsonRepository } from './JsonRepository.js';
import type { SyncTask, SyncLogEntry, SyncConflict, SyncTasksData } from '../../shared/types.js';

export class SyncTaskRepository {
  private repo: JsonRepository<SyncTasksData>;

  constructor() {
    this.repo = new JsonRepository<SyncTasksData>('sync-tasks.json', {
      tasks: [],
      logs: [],
      conflicts: [],
    });
  }

  async getData(): Promise<SyncTasksData> {
    return this.repo.read();
  }

  async saveData(data: SyncTasksData): Promise<void> {
    await this.repo.write(data);
  }

  async createTask(task: SyncTask): Promise<SyncTask> {
    const data = await this.getData();
    data.tasks.push(task);
    await this.saveData(data);
    return task;
  }

  async updateTask(id: string, updates: Partial<SyncTask>): Promise<SyncTask | null> {
    const data = await this.getData();
    const idx = data.tasks.findIndex((t) => t.id === id);
    if (idx === -1) return null;
    data.tasks[idx] = { ...data.tasks[idx], ...updates };
    await this.saveData(data);
    return data.tasks[idx];
  }

  async getTaskById(id: string): Promise<SyncTask | undefined> {
    const data = await this.getData();
    return data.tasks.find((t) => t.id === id);
  }

  async getTasksByRule(ruleId: string, limit: number = 100): Promise<SyncTask[]> {
    const data = await this.getData();
    return data.tasks
      .filter((t) => t.ruleId === ruleId)
      .sort((a, b) => new Date(b.startAt).getTime() - new Date(a.startAt).getTime())
      .slice(0, limit);
  }

  async getAllTasks(limit: number = 200): Promise<SyncTask[]> {
    const data = await this.getData();
    return data.tasks
      .sort((a, b) => new Date(b.startAt).getTime() - new Date(a.startAt).getTime())
      .slice(0, limit);
  }

  async addLog(log: SyncLogEntry): Promise<SyncLogEntry> {
    const data = await this.getData();
    data.logs.push(log);
    await this.saveData(data);
    return log;
  }

  async addLogs(logs: SyncLogEntry[]): Promise<void> {
    const data = await this.getData();
    data.logs.push(...logs);
    await this.saveData(data);
  }

  async getLogsByTask(taskId: string): Promise<SyncLogEntry[]> {
    const data = await this.getData();
    return data.logs
      .filter((l) => l.taskId === taskId)
      .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
  }

  async createConflict(conflict: SyncConflict): Promise<SyncConflict> {
    const data = await this.getData();
    data.conflicts.push(conflict);
    await this.saveData(data);
    return conflict;
  }

  async createConflicts(conflicts: SyncConflict[]): Promise<void> {
    const data = await this.getData();
    data.conflicts.push(...conflicts);
    await this.saveData(data);
  }

  async updateConflict(id: string, updates: Partial<SyncConflict>): Promise<SyncConflict | null> {
    const data = await this.getData();
    const idx = data.conflicts.findIndex((c) => c.id === id);
    if (idx === -1) return null;
    data.conflicts[idx] = { ...data.conflicts[idx], ...updates };
    await this.saveData(data);
    return data.conflicts[idx];
  }

  async getConflictById(id: string): Promise<SyncConflict | undefined> {
    const data = await this.getData();
    return data.conflicts.find((c) => c.id === id);
  }

  async getConflictsByTask(taskId: string): Promise<SyncConflict[]> {
    const data = await this.getData();
    return data.conflicts.filter((c) => c.taskId === taskId);
  }

  async getConflictsByRule(ruleId: string, resolved?: boolean): Promise<SyncConflict[]> {
    const data = await this.getData();
    return data.conflicts.filter((c) => {
      if (c.ruleId !== ruleId) return false;
      if (resolved !== undefined && c.resolved !== resolved) return false;
      return true;
    });
  }

  async getUnresolvedConflicts(limit: number = 100): Promise<SyncConflict[]> {
    const data = await this.getData();
    return data.conflicts
      .filter((c) => !c.resolved)
      .sort((a, b) => new Date(b.sourceUpdatedAt).getTime() - new Date(a.sourceUpdatedAt).getTime())
      .slice(0, limit);
  }
}

export const syncTaskRepository = new SyncTaskRepository();
