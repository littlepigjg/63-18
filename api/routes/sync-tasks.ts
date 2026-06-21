import { Router } from 'express';
import { syncEngine } from '../services/SyncEngine.js';

const router = Router();

router.get('/', async (req, res) => {
  try {
    const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : undefined;
    const tasks = await syncEngine.getAllTasks(limit);
    res.json({ success: true, data: tasks });
  } catch (err) {
    res.status(500).json({ success: false, error: err instanceof Error ? err.message : '获取任务列表失败' });
  }
});

router.get('/:taskId', async (req, res) => {
  try {
    const task = await syncEngine.getTaskById(req.params.taskId);
    if (!task) {
      res.status(404).json({ success: false, error: '任务不存在' });
      return;
    }
    res.json({ success: true, data: task });
  } catch (err) {
    res.status(500).json({ success: false, error: err instanceof Error ? err.message : '获取任务详情失败' });
  }
});

router.get('/:taskId/logs', async (req, res) => {
  try {
    const logs = await syncEngine.getTaskLogs(req.params.taskId);
    res.json({ success: true, data: logs });
  } catch (err) {
    res.status(500).json({ success: false, error: err instanceof Error ? err.message : '获取任务日志失败' });
  }
});

router.get('/:taskId/conflicts', async (req, res) => {
  try {
    const conflicts = await syncEngine.getTaskConflicts(req.params.taskId);
    res.json({ success: true, data: conflicts });
  } catch (err) {
    res.status(500).json({ success: false, error: err instanceof Error ? err.message : '获取任务冲突失败' });
  }
});

router.post('/:taskId/retry', async (req, res) => {
  try {
    const task = await syncEngine.retryTask(req.params.taskId);
    res.status(202).json({ success: true, data: task, message: '重试任务已启动' });
  } catch (err) {
    res.status(500).json({ success: false, error: err instanceof Error ? err.message : '启动重试任务失败' });
  }
});

router.post('/:taskId/rollback', async (req, res) => {
  try {
    const result = await syncEngine.rollbackSync(req.params.taskId);
    res.json({ success: true, data: result, message: '回滚操作完成' });
  } catch (err) {
    res.status(500).json({ success: false, error: err instanceof Error ? err.message : '回滚操作失败' });
  }
});

router.get('/conflicts/pending', async (req, res) => {
  try {
    const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : undefined;
    const conflicts = await syncEngine.getUnresolvedConflicts(limit);
    res.json({ success: true, data: conflicts });
  } catch (err) {
    res.status(500).json({ success: false, error: err instanceof Error ? err.message : '获取待解决冲突失败' });
  }
});

router.post('/conflicts/:conflictId/resolve', async (req, res) => {
  try {
    const { resolution, customValue, resolvedBy } = req.body;
    if (!resolution || !['source', 'target', 'custom'].includes(resolution)) {
      res.status(400).json({ success: false, error: 'resolution 参数必须是 source, target 或 custom' });
      return;
    }
    const conflict = await syncEngine.resolveConflict(
      req.params.conflictId,
      resolution as 'source' | 'target' | 'custom',
      customValue,
      resolvedBy || 'admin'
    );
    if (!conflict) {
      res.status(404).json({ success: false, error: '冲突不存在' });
      return;
    }
    res.json({ success: true, data: conflict });
  } catch (err) {
    res.status(500).json({ success: false, error: err instanceof Error ? err.message : '解决冲突失败' });
  }
});

export default router;
