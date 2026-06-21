import { syncRuleRepository } from '../repositories/SyncRuleRepository.js';
import { syncTaskRepository } from '../repositories/SyncTaskRepository.js';
import { configRepository } from '../repositories/ConfigRepository.js';
import { logService } from './LogService.js';
import { encryptionService } from './EncryptionService.js';
import crypto from 'crypto';
import type {
  SyncRule,
  SyncTask,
  SyncLogEntry,
  SyncConflict,
  SyncFilterRule,
  ConfigItem,
  SyncSnapshot,
  SyncDirection,
  ConflictResolution,
  SyncStatus,
} from '../../shared/types.js';

class SyncEngine {
  private taskQueue: Map<string, Promise<void>> = new Map();
  private pendingTasks: Set<string> = new Set();

  matchesFilter(key: string, filter: SyncFilterRule): boolean {
    if (!filter.patterns || filter.patterns.length === 0) {
      return filter.mode === 'exclude';
    }
    const matches = filter.patterns.some((pattern) => {
      const regex = new RegExp('^' + pattern.replace(/\*/g, '.*').replace(/\?/g, '.') + '$');
      return regex.test(key);
    });
    return filter.mode === 'include' ? matches : !matches;
  }

  async decryptConfigItem(item: ConfigItem): Promise<string> {
    if (item.encrypted && item.iv && item.tag) {
      try {
        return await encryptionService.decrypt(item.value, item.iv, item.tag);
      } catch {
        return item.value;
      }
    }
    return item.value;
  }

  async encryptConfigValue(value: string, encrypted: boolean): Promise<{ value: string; iv?: string; tag?: string }> {
    if (encrypted) {
      const result = await encryptionService.encrypt(value);
      return { value: result.encrypted, iv: result.iv, tag: result.tag };
    }
    return { value };
  }

  createSnapshot(projectId: string, envName: string, configs: ConfigItem[]): SyncSnapshot {
    return {
      projectId,
      envName,
      configs: JSON.parse(JSON.stringify(configs)),
      snapshotAt: new Date().toISOString(),
    };
  }

  addLog(
    taskId: string,
    ruleId: string,
    level: SyncLogEntry['level'],
    message: string,
    options?: { key?: string; action?: SyncLogEntry['action']; detail?: string }
  ): SyncLogEntry {
    const log: SyncLogEntry = {
      id: crypto.randomUUID(),
      taskId,
      ruleId,
      timestamp: new Date().toISOString(),
      level,
      message,
      key: options?.key,
      action: options?.action,
      detail: options?.detail,
    };
    syncTaskRepository.addLog(log).catch(() => {});
    return log;
  }

  async createRule(
    name: string,
    description: string,
    projectId: string,
    sourceEnv: string,
    targetEnv: string,
    direction: SyncDirection,
    options?: {
      enabled?: boolean;
      autoSync?: boolean;
      filter?: SyncFilterRule;
      conflictResolution?: ConflictResolution;
      retryCount?: number;
      retryInterval?: number;
    }
  ): Promise<SyncRule> {
    const rule: SyncRule = {
      id: `sync_${crypto.randomUUID().slice(0, 8)}`,
      name,
      description,
      projectId,
      sourceEnv,
      targetEnv,
      direction,
      enabled: options?.enabled ?? true,
      autoSync: options?.autoSync ?? false,
      filter: options?.filter ?? { mode: 'exclude', patterns: [] },
      conflictResolution: options?.conflictResolution ?? 'latest',
      retryCount: options?.retryCount ?? 3,
      retryInterval: options?.retryInterval ?? 5000,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    const result = await syncRuleRepository.createRule(rule);
    await logService.addLog('change', '', 'admin', projectId, sourceEnv, `创建同步规则: ${name} (${sourceEnv} -> ${targetEnv})`);
    return result;
  }

  async updateRule(id: string, updates: Partial<SyncRule>): Promise<SyncRule | null> {
    return syncRuleRepository.updateRule(id, updates);
  }

  async deleteRule(id: string): Promise<boolean> {
    const rule = await syncRuleRepository.getRuleById(id);
    if (rule) {
      await logService.addLog('change', '', 'admin', rule.projectId, rule.sourceEnv, `删除同步规则: ${rule.name}`);
    }
    return syncRuleRepository.deleteRule(id);
  }

  async getAllRules(): Promise<SyncRule[]> {
    return syncRuleRepository.getAllRules();
  }

  async getRulesByProject(projectId: string): Promise<SyncRule[]> {
    return syncRuleRepository.getRulesByProject(projectId);
  }

  async getRuleById(id: string): Promise<SyncRule | undefined> {
    return syncRuleRepository.getRuleById(id);
  }

  async triggerSync(ruleId: string, triggeredBy: 'manual' | 'auto' | 'retry' = 'manual'): Promise<SyncTask> {
    const rule = await syncRuleRepository.getRuleById(ruleId);
    if (!rule) {
      throw new Error('同步规则不存在');
    }

    const existingPendingTasks = await Promise.all(
      Array.from(this.pendingTasks).map(async (tid) => {
        const task = await syncTaskRepository.getTaskById(tid);
        return task && task.ruleId === ruleId;
      })
    );
    const existingPending = existingPendingTasks.some(Boolean);
    if (existingPending) {
      throw new Error('该规则已有同步任务正在执行中');
    }

    const task: SyncTask = {
      id: `task_${crypto.randomUUID().slice(0, 8)}`,
      ruleId,
      triggeredBy,
      status: 'pending',
      direction: rule.direction,
      totalItems: 0,
      syncedItems: 0,
      conflictItems: 0,
      failedItems: 0,
      startAt: new Date().toISOString(),
      retryAttempt: 0,
    };

    await syncTaskRepository.createTask(task);
    this.pendingTasks.add(task.id);

    const taskPromise = this.executeSync(task.id, rule).catch(async (err) => {
      await syncTaskRepository.updateTask(task.id, {
        status: 'failed',
        endAt: new Date().toISOString(),
        errorMessage: err instanceof Error ? err.message : String(err),
      });
      this.addLog(task.id, ruleId, 'error', `同步任务执行失败: ${err instanceof Error ? err.message : String(err)}`);
    }).finally(() => {
      this.pendingTasks.delete(task.id);
      this.taskQueue.delete(task.id);
    });

    this.taskQueue.set(task.id, taskPromise);

    return { ...task };
  }

  private async executeSync(taskId: string, rule: SyncRule): Promise<void> {
    await syncTaskRepository.updateTask(taskId, { status: 'running' });
    this.addLog(taskId, rule.id, 'info', `开始执行同步任务，方向: ${rule.direction === 'one-way' ? '单向' : '双向'}`);

    const sourceConfigs = await configRepository.getEnvironmentConfigs(rule.projectId, rule.sourceEnv);
    const targetConfigs = await configRepository.getEnvironmentConfigs(rule.projectId, rule.targetEnv);

    if (!sourceConfigs || !targetConfigs) {
      throw new Error('源环境或目标环境配置不存在');
    }

    const sourceSnapshot = this.createSnapshot(rule.projectId, rule.sourceEnv, sourceConfigs);
    const targetSnapshot = this.createSnapshot(rule.projectId, rule.targetEnv, targetConfigs);

    await syncTaskRepository.updateTask(taskId, {
      sourceSnapshot,
      targetSnapshot,
      rollbackSnapshot: targetSnapshot,
    });

    try {
      const conflicts: SyncConflict[] = [];
      let synced = 0;
      let failed = 0;
      let conflictCount = 0;

      this.addLog(taskId, rule.id, 'info', `开始同步: ${rule.sourceEnv} -> ${rule.targetEnv}`);
      const result1 = await this.syncConfigs(
        taskId,
        rule,
        sourceConfigs,
        targetConfigs,
        rule.sourceEnv,
        rule.targetEnv,
        conflicts
      );
      synced += result1.synced;
      failed += result1.failed;
      conflictCount += result1.conflicts;

      if (rule.direction === 'two-way') {
        this.addLog(taskId, rule.id, 'info', `开始反向同步: ${rule.targetEnv} -> ${rule.sourceEnv}`);
        const updatedTargetConfigs = await configRepository.getEnvironmentConfigs(rule.projectId, rule.targetEnv) || [];
        const updatedSourceConfigs = await configRepository.getEnvironmentConfigs(rule.projectId, rule.sourceEnv) || [];
        const result2 = await this.syncConfigs(
          taskId,
          rule,
          updatedTargetConfigs,
          updatedSourceConfigs,
          rule.targetEnv,
          rule.sourceEnv,
          conflicts,
          true
        );
        synced += result2.synced;
        failed += result2.failed;
        conflictCount += result2.conflicts;
      }

      if (conflicts.length > 0) {
        await syncTaskRepository.createConflicts(conflicts);
        this.addLog(taskId, rule.id, 'warn', `检测到 ${conflicts.length} 个冲突需要处理`);
      }

      const hasUnresolved = conflicts.some((c) => !c.resolved);
      const finalStatus: SyncStatus = failed > 0 ? 'failed' : hasUnresolved ? 'conflict' : 'success';

      await syncTaskRepository.updateTask(taskId, {
        status: finalStatus,
        endAt: new Date().toISOString(),
        syncedItems: synced,
        conflictItems: conflictCount,
        failedItems: failed,
        totalItems: synced + conflictCount + failed,
      });

      await syncRuleRepository.updateRule(rule.id, {
        lastSyncAt: new Date().toISOString(),
        lastSyncStatus: finalStatus,
      });

      this.addLog(taskId, rule.id, finalStatus === 'success' ? 'success' : finalStatus === 'conflict' ? 'warn' : 'error',
        `同步任务完成: 成功${synced}项, 冲突${conflictCount}项, 失败${failed}项`);

    } catch (error) {
      this.addLog(taskId, rule.id, 'error', `同步过程发生异常，开始回滚: ${error instanceof Error ? error.message : String(error)}`);
      await this.rollbackSync(taskId, rule);
      throw error;
    }
  }

  private async syncConfigs(
    taskId: string,
    rule: SyncRule,
    sourceConfigs: ConfigItem[],
    targetConfigs: ConfigItem[],
    sourceEnv: string,
    targetEnv: string,
    conflicts: SyncConflict[],
    isReverse: boolean = false
  ): Promise<{ synced: number; failed: number; conflicts: number }> {
    let synced = 0;
    let failed = 0;
    let conflictCount = 0;

    const filteredSources = sourceConfigs.filter((c) => c.key !== '_init' && this.matchesFilter(c.key, rule.filter));
    const targetMap = new Map(targetConfigs.filter((c) => c.key !== '_init').map((c) => [c.key, c]));

    for (const sourceItem of filteredSources) {
      try {
        const targetItem = targetMap.get(sourceItem.key);

        if (!targetItem) {
          const sourceValue = await this.decryptConfigItem(sourceItem);
          const encryptedResult = await this.encryptConfigValue(sourceValue, sourceItem.encrypted);
          const newItem: ConfigItem = {
            key: sourceItem.key,
            value: encryptedResult.value,
            description: sourceItem.description,
            encrypted: sourceItem.encrypted,
            iv: encryptedResult.iv,
            tag: encryptedResult.tag,
            updatedAt: new Date().toISOString(),
            updatedBy: 'sync',
          };
          await configRepository.addConfigItem(rule.projectId, targetEnv, newItem);
          this.addLog(taskId, rule.id, 'success', `[${sourceEnv} -> ${targetEnv}] 创建配置项`, {
            key: sourceItem.key,
            action: 'create',
          });
          synced++;
          continue;
        }

        if (targetItem.updatedAt === sourceItem.updatedAt) {
          this.addLog(taskId, rule.id, 'info', `[${sourceEnv} -> ${targetEnv}] 配置项无变化，跳过`, {
            key: sourceItem.key,
            action: 'skip',
          });
          continue;
        }

        const hasConflict = new Date(targetItem.updatedAt) > new Date(sourceItem.updatedAt);
        if (hasConflict && !isReverse) {
          conflictCount++;
          const sourceValue = await this.decryptConfigItem(sourceItem);
          const targetValue = await this.decryptConfigItem(targetItem);
          const conflict: SyncConflict = {
            id: `conf_${crypto.randomUUID().slice(0, 8)}`,
            taskId,
            ruleId: rule.id,
            key: sourceItem.key,
            sourceValue,
            targetValue,
            sourceUpdatedAt: sourceItem.updatedAt,
            targetUpdatedAt: targetItem.updatedAt,
            resolution: rule.conflictResolution,
            resolved: rule.conflictResolution !== 'manual',
          };

          if (rule.conflictResolution === 'latest') {
            const finalItem = new Date(targetItem.updatedAt) >= new Date(sourceItem.updatedAt) ? targetItem : sourceItem;
            const finalValue = await this.decryptConfigItem(finalItem);
            const useSource = finalItem === sourceItem;
            conflict.finalValue = finalValue;
            await this.applyResolvedValue(taskId, rule, sourceItem, targetItem, useSource, targetEnv, conflicts, conflict);
            synced++;
          } else if (rule.conflictResolution === 'source') {
            conflict.finalValue = await this.decryptConfigItem(sourceItem);
            await this.applyResolvedValue(taskId, rule, sourceItem, targetItem, true, targetEnv, conflicts, conflict);
            synced++;
          } else if (rule.conflictResolution === 'target') {
            conflict.finalValue = await this.decryptConfigItem(targetItem);
            await this.applyResolvedValue(taskId, rule, sourceItem, targetItem, false, targetEnv, conflicts, conflict);
            synced++;
          } else {
            conflict.resolved = false;
            this.addLog(taskId, rule.id, 'warn', `检测到冲突，需要手动解决`, {
              key: sourceItem.key,
              action: 'conflict',
              detail: `源更新于 ${sourceItem.updatedAt}，目标更新于 ${targetItem.updatedAt}`,
            });
            conflicts.push(conflict);
          }
          continue;
        }

        const sourceValue = await this.decryptConfigItem(sourceItem);
        const encryptedResult = await this.encryptConfigValue(sourceValue, sourceItem.encrypted);
        await configRepository.updateConfigItem(rule.projectId, targetEnv, sourceItem.key, {
          value: encryptedResult.value,
          description: sourceItem.description,
          encrypted: sourceItem.encrypted,
          iv: encryptedResult.iv,
          tag: encryptedResult.tag,
        });
        this.addLog(taskId, rule.id, 'success', `[${sourceEnv} -> ${targetEnv}] 更新配置项`, {
          key: sourceItem.key,
          action: 'update',
        });
        synced++;

      } catch (err) {
        failed++;
        this.addLog(taskId, rule.id, 'error', `处理配置项失败`, {
          key: sourceItem.key,
          detail: err instanceof Error ? err.message : String(err),
        });
      }
    }

    return { synced, failed, conflicts: conflictCount };
  }

  private async applyResolvedValue(
    taskId: string,
    rule: SyncRule,
    sourceItem: ConfigItem,
    targetItem: ConfigItem,
    useSource: boolean,
    targetEnv: string,
    conflicts: SyncConflict[],
    conflict: SyncConflict
  ): Promise<void> {
    const resolvedItem = useSource ? sourceItem : targetItem;
    const resolvedValue = await this.decryptConfigItem(resolvedItem);
    const encryptedResult = await this.encryptConfigValue(resolvedValue, resolvedItem.encrypted);

    await configRepository.updateConfigItem(rule.projectId, targetEnv, sourceItem.key, {
      value: encryptedResult.value,
      description: resolvedItem.description,
      encrypted: resolvedItem.encrypted,
      iv: encryptedResult.iv,
      tag: encryptedResult.tag,
    });

    conflict.resolved = true;
    conflict.resolvedAt = new Date().toISOString();
    conflict.resolvedBy = 'auto';
    conflict.finalValue = resolvedValue;
    conflicts.push(conflict);

    this.addLog(taskId, rule.id, 'success', `自动解决冲突，采用${useSource ? '源' : '目标'}版本`, {
      key: sourceItem.key,
      action: 'update',
      detail: `策略: ${rule.conflictResolution}`,
    });
  }

  async rollbackSync(taskId: string, rule?: SyncRule): Promise<boolean> {
    const task = await syncTaskRepository.getTaskById(taskId);
    if (!task) {
      throw new Error('同步任务不存在');
    }

    const syncRule = rule || await syncRuleRepository.getRuleById(task.ruleId);
    if (!syncRule) {
      throw new Error('同步规则不存在');
    }

    if (!task.rollbackSnapshot) {
      throw new Error('没有可用的回滚快照');
    }

    this.addLog(taskId, task.ruleId, 'warn', `开始执行回滚操作`);
    await syncTaskRepository.updateTask(taskId, { status: 'rollback' });

    try {
      const snapshot = task.rollbackSnapshot;
      const currentConfigs = await configRepository.getEnvironmentConfigs(snapshot.projectId, snapshot.envName) || [];

      for (const current of currentConfigs) {
        if (current.key === '_init') continue;
        await configRepository.deleteConfigItem(snapshot.projectId, snapshot.envName, current.key);
      }

      for (const item of snapshot.configs) {
        if (item.key === '_init') continue;
        await configRepository.addConfigItem(snapshot.projectId, snapshot.envName, {
          ...item,
          updatedAt: new Date().toISOString(),
          updatedBy: 'rollback',
        });
      }

      await syncTaskRepository.updateTask(taskId, {
        status: 'rollback',
        endAt: new Date().toISOString(),
      });

      this.addLog(taskId, task.ruleId, 'success', `回滚完成，恢复了 ${snapshot.configs.filter(c => c.key !== '_init').length} 个配置项`);
      await logService.addLog('change', '', 'admin', syncRule.projectId, syncRule.targetEnv,
        `同步任务回滚完成: ${task.id}`);

      return true;
    } catch (err) {
      this.addLog(taskId, task.ruleId, 'error', `回滚失败: ${err instanceof Error ? err.message : String(err)}`);
      throw err;
    }
  }

  async resolveConflict(
    conflictId: string,
    resolution: 'source' | 'target' | 'custom',
    customValue?: string,
    resolvedBy: string = 'admin'
  ): Promise<SyncConflict | null> {
    const conflict = await syncTaskRepository.getConflictById(conflictId);
    if (!conflict) {
      throw new Error('冲突不存在');
    }
    if (conflict.resolved) {
      throw new Error('冲突已解决');
    }

    const rule = await syncRuleRepository.getRuleById(conflict.ruleId);
    if (!rule) {
      throw new Error('同步规则不存在');
    }

    let finalValue = '';
    let useSourceEnv = '';
    let useTargetEnv = '';

    const task = await syncTaskRepository.getTaskById(conflict.taskId);
    const direction = task?.direction || rule.direction;

    if (direction === 'one-way') {
      useSourceEnv = rule.sourceEnv;
      useTargetEnv = rule.targetEnv;
    } else {
      useSourceEnv = rule.sourceEnv;
      useTargetEnv = rule.targetEnv;
    }

    if (resolution === 'source') {
      finalValue = conflict.sourceValue;
    } else if (resolution === 'target') {
      finalValue = conflict.targetValue;
    } else if (resolution === 'custom' && customValue !== undefined) {
      finalValue = customValue;
    } else {
      throw new Error('自定义解决方式需要提供值');
    }

    const sourceConfigs = await configRepository.getEnvironmentConfigs(rule.projectId, useSourceEnv);
    const sourceItem = sourceConfigs?.find((c) => c.key === conflict.key);

    const encryptedResult = await this.encryptConfigValue(finalValue, sourceItem?.encrypted || false);
    await configRepository.updateConfigItem(rule.projectId, useTargetEnv, conflict.key, {
      value: encryptedResult.value,
      description: sourceItem?.description || '',
      encrypted: sourceItem?.encrypted || false,
      iv: encryptedResult.iv,
      tag: encryptedResult.tag,
    });

    const updated = await syncTaskRepository.updateConflict(conflictId, {
      resolved: true,
      resolvedAt: new Date().toISOString(),
      resolvedBy,
      resolution: resolution === 'custom' ? 'manual' : resolution,
      finalValue,
    });

    if (task) {
      const remainingConflicts = await syncTaskRepository.getConflictsByTask(conflict.taskId);
      const unresolved = remainingConflicts.filter((c) => !c.resolved).length;
      if (unresolved === 0 && task.status === 'conflict') {
        await syncTaskRepository.updateTask(task.id, { status: 'success' });
      }
    }

    await logService.addLog('change', '', resolvedBy, rule.projectId, useTargetEnv,
      `解决配置冲突: ${conflict.key}，采用${resolution === 'source' ? '源' : resolution === 'target' ? '目标' : '自定义'}版本`);

    return updated;
  }

  async retryTask(taskId: string): Promise<SyncTask> {
    const task = await syncTaskRepository.getTaskById(taskId);
    if (!task) {
      throw new Error('同步任务不存在');
    }

    const rule = await syncRuleRepository.getRuleById(task.ruleId);
    if (!rule) {
      throw new Error('同步规则不存在');
    }

    if (task.retryAttempt >= rule.retryCount) {
      throw new Error(`已达到最大重试次数 (${rule.retryCount})`);
    }

    const newTask: SyncTask = {
      id: `task_${crypto.randomUUID().slice(0, 8)}`,
      ruleId: task.ruleId,
      triggeredBy: 'retry',
      status: 'pending',
      direction: task.direction,
      totalItems: 0,
      syncedItems: 0,
      conflictItems: 0,
      failedItems: 0,
      startAt: new Date().toISOString(),
      retryAttempt: task.retryAttempt + 1,
    };

    await syncTaskRepository.createTask(newTask);
    this.pendingTasks.add(newTask.id);

    const taskPromise = this.executeSync(newTask.id, rule).catch(async (err) => {
      await syncTaskRepository.updateTask(newTask.id, {
        status: 'failed',
        endAt: new Date().toISOString(),
        errorMessage: err instanceof Error ? err.message : String(err),
      });

      if (newTask.retryAttempt < rule.retryCount) {
        setTimeout(() => {
          this.retryTask(newTask.id).catch(() => {});
        }, rule.retryInterval);
      }
    }).finally(() => {
      this.pendingTasks.delete(newTask.id);
      this.taskQueue.delete(newTask.id);
    });

    this.taskQueue.set(newTask.id, taskPromise);
    return { ...newTask };
  }

  async getTaskLogs(taskId: string): Promise<SyncLogEntry[]> {
    return syncTaskRepository.getLogsByTask(taskId);
  }

  async getTaskConflicts(taskId: string): Promise<SyncConflict[]> {
    return syncTaskRepository.getConflictsByTask(taskId);
  }

  async getTasksByRule(ruleId: string, limit?: number): Promise<SyncTask[]> {
    return syncTaskRepository.getTasksByRule(ruleId, limit);
  }

  async getAllTasks(limit?: number): Promise<SyncTask[]> {
    return syncTaskRepository.getAllTasks(limit);
  }

  async getTaskById(taskId: string): Promise<SyncTask | undefined> {
    return syncTaskRepository.getTaskById(taskId);
  }

  async getUnresolvedConflicts(limit?: number): Promise<SyncConflict[]> {
    return syncTaskRepository.getUnresolvedConflicts(limit);
  }

  async getConflictsByRule(ruleId: string, resolved?: boolean): Promise<SyncConflict[]> {
    return syncTaskRepository.getConflictsByRule(ruleId, resolved);
  }

  async waitForTask(taskId: string, timeout: number = 60000): Promise<SyncTask | undefined> {
    const startTime = Date.now();
    while (Date.now() - startTime < timeout) {
      const task = await syncTaskRepository.getTaskById(taskId);
      if (task && ['success', 'failed', 'conflict', 'rollback', 'cancelled'].includes(task.status)) {
        return task;
      }
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    return syncTaskRepository.getTaskById(taskId);
  }
}

export const syncEngine = new SyncEngine();
