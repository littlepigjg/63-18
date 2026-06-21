import { JsonRepository } from './JsonRepository.js';
import type { SyncRule, SyncRulesData } from '../../shared/types.js';

export class SyncRuleRepository {
  private repo: JsonRepository<SyncRulesData>;

  constructor() {
    this.repo = new JsonRepository<SyncRulesData>('sync-rules.json', {
      rules: [],
    });
  }

  async getData(): Promise<SyncRulesData> {
    return this.repo.read();
  }

  async saveData(data: SyncRulesData): Promise<void> {
    await this.repo.write(data);
  }

  async getAllRules(): Promise<SyncRule[]> {
    const data = await this.getData();
    return data.rules;
  }

  async getRulesByProject(projectId: string): Promise<SyncRule[]> {
    const data = await this.getData();
    return data.rules.filter((r) => r.projectId === projectId);
  }

  async getRuleById(id: string): Promise<SyncRule | undefined> {
    const data = await this.getData();
    return data.rules.find((r) => r.id === id);
  }

  async createRule(rule: SyncRule): Promise<SyncRule> {
    const data = await this.getData();
    data.rules.push(rule);
    await this.saveData(data);
    return rule;
  }

  async updateRule(id: string, updates: Partial<SyncRule>): Promise<SyncRule | null> {
    const data = await this.getData();
    const idx = data.rules.findIndex((r) => r.id === id);
    if (idx === -1) return null;
    data.rules[idx] = { ...data.rules[idx], ...updates, updatedAt: new Date().toISOString() };
    await this.saveData(data);
    return data.rules[idx];
  }

  async deleteRule(id: string): Promise<boolean> {
    const data = await this.getData();
    const idx = data.rules.findIndex((r) => r.id === id);
    if (idx === -1) return false;
    data.rules.splice(idx, 1);
    await this.saveData(data);
    return true;
  }

  async getEnabledAutoSyncRules(): Promise<SyncRule[]> {
    const data = await this.getData();
    return data.rules.filter((r) => r.enabled && r.autoSync);
  }
}

export const syncRuleRepository = new SyncRuleRepository();
