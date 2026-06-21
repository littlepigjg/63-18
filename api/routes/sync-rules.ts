import { Router } from 'express';
import { syncEngine } from '../services/SyncEngine.js';
import type { SyncDirection, ConflictResolution, FilterMode } from '../../shared/types.js';

const router = Router();

router.get('/', async (req, res) => {
  try {
    const { projectId } = req.query;
    const rules = projectId
      ? await syncEngine.getRulesByProject(projectId as string)
      : await syncEngine.getAllRules();
    res.json({ success: true, data: rules });
  } catch (err) {
    res.status(500).json({ success: false, error: err instanceof Error ? err.message : '获取同步规则失败' });
  }
});

router.get('/:ruleId', async (req, res) => {
  try {
    const rule = await syncEngine.getRuleById(req.params.ruleId);
    if (!rule) {
      res.status(404).json({ success: false, error: '同步规则不存在' });
      return;
    }
    res.json({ success: true, data: rule });
  } catch (err) {
    res.status(500).json({ success: false, error: err instanceof Error ? err.message : '获取同步规则失败' });
  }
});

router.post('/', async (req, res) => {
  try {
    const {
      name,
      description,
      projectId,
      sourceEnv,
      targetEnv,
      direction,
      enabled,
      autoSync,
      filter,
      conflictResolution,
      retryCount,
      retryInterval,
    } = req.body;

    if (!name || !projectId || !sourceEnv || !targetEnv || !direction) {
      res.status(400).json({ success: false, error: '缺少必要参数: name, projectId, sourceEnv, targetEnv, direction' });
      return;
    }

    if (sourceEnv === targetEnv) {
      res.status(400).json({ success: false, error: '源环境和目标环境不能相同' });
      return;
    }

    const rule = await syncEngine.createRule(
      name,
      description || '',
      projectId,
      sourceEnv,
      targetEnv,
      direction as SyncDirection,
      {
        enabled,
        autoSync,
        filter: filter ? {
          mode: (filter.mode as FilterMode) || 'exclude',
          patterns: filter.patterns || [],
        } : undefined,
        conflictResolution: conflictResolution as ConflictResolution | undefined,
        retryCount,
        retryInterval,
      }
    );

    res.status(201).json({ success: true, data: rule });
  } catch (err) {
    res.status(500).json({ success: false, error: err instanceof Error ? err.message : '创建同步规则失败' });
  }
});

router.put('/:ruleId', async (req, res) => {
  try {
    const rule = await syncEngine.updateRule(req.params.ruleId, req.body);
    if (!rule) {
      res.status(404).json({ success: false, error: '同步规则不存在' });
      return;
    }
    res.json({ success: true, data: rule });
  } catch (err) {
    res.status(500).json({ success: false, error: err instanceof Error ? err.message : '更新同步规则失败' });
  }
});

router.delete('/:ruleId', async (req, res) => {
  try {
    const deleted = await syncEngine.deleteRule(req.params.ruleId);
    if (!deleted) {
      res.status(404).json({ success: false, error: '同步规则不存在' });
      return;
    }
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ success: false, error: err instanceof Error ? err.message : '删除同步规则失败' });
  }
});

router.post('/:ruleId/sync', async (req, res) => {
  try {
    const task = await syncEngine.triggerSync(req.params.ruleId, 'manual');
    res.status(202).json({ success: true, data: task, message: '同步任务已启动，请稍后查看执行状态' });
  } catch (err) {
    res.status(500).json({ success: false, error: err instanceof Error ? err.message : '启动同步任务失败' });
  }
});

router.get('/:ruleId/tasks', async (req, res) => {
  try {
    const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : undefined;
    const tasks = await syncEngine.getTasksByRule(req.params.ruleId, limit);
    res.json({ success: true, data: tasks });
  } catch (err) {
    res.status(500).json({ success: false, error: err instanceof Error ? err.message : '获取任务列表失败' });
  }
});

router.get('/:ruleId/conflicts', async (req, res) => {
  try {
    const resolved = req.query.resolved === undefined ? undefined : req.query.resolved === 'true';
    const conflicts = await syncEngine.getConflictsByRule(req.params.ruleId, resolved);
    res.json({ success: true, data: conflicts });
  } catch (err) {
    res.status(500).json({ success: false, error: err instanceof Error ? err.message : '获取冲突列表失败' });
  }
});

export default router;
