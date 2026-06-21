import { useState, useEffect } from 'react';
import {
  RefreshCw,
  Plus,
  Play,
  Trash2,
  Edit2,
  AlertTriangle,
  CheckCircle,
  XCircle,
  Clock,
  RotateCcw,
  ArrowRightLeft,
  ArrowRight,
  Filter,
  ChevronDown,
  History,
  AlertOctagon,
  Eye,
} from 'lucide-react';
import { useAppStore } from '@/stores/appStore';
import { useProjects, useSyncRules, useSyncTasks } from '@/hooks';
import PageHeader from '@/components/PageHeader';
import Badge from '@/components/Badge';
import Modal from '@/components/Modal';
import { envLabel, formatDateTime } from '@/utils/format';
import type {
  SyncRule,
  SyncTask,
  SyncConflict,
  SyncLogEntry,
  SyncDirection,
  ConflictResolution,
  FilterMode,
  SyncStatus,
} from '../../shared/types';

const DEFAULT_ENVS = ['development', 'testing', 'production'];

function getStatusColor(status?: SyncStatus): 'success' | 'warning' | 'danger' | 'info' {
  switch (status) {
    case 'success':
      return 'success';
    case 'running':
    case 'pending':
      return 'info';
    case 'conflict':
    case 'failed':
      return 'danger';
    case 'rollback':
      return 'warning';
    default:
      return 'info';
  }
}

function getStatusLabel(status?: SyncStatus): string {
  switch (status) {
    case 'success':
      return '成功';
    case 'running':
      return '执行中';
    case 'pending':
      return '等待中';
    case 'conflict':
      return '有冲突';
    case 'failed':
      return '失败';
    case 'rollback':
      return '已回滚';
    case 'cancelled':
      return '已取消';
    default:
      return '未知';
  }
}

function getDirectionIcon(direction: SyncDirection) {
  return direction === 'two-way' ? (
    <ArrowRightLeft className="w-4 h-4 text-blue-400" />
  ) : (
    <ArrowRight className="w-4 h-4 text-emerald-400" />
  );
}

export default function Sync() {
  const { selectedProjectId, setSelectedProjectId } = useAppStore();
  const { projects } = useProjects();
  const { rules, loading: rulesLoading, fetchRules, createRule, updateRule, deleteRule, triggerSync } = useSyncRules();
  const {
    tasks,
    logs,
    conflicts,
    fetchTasks,
    fetchTaskLogs,
    fetchTaskConflicts,
    fetchPendingConflicts,
    retryTask,
    rollbackTask,
    resolveConflict,
  } = useSyncTasks();

  const [activeTab, setActiveTab] = useState<'rules' | 'tasks' | 'conflicts'>('rules');
  const [showAddModal, setShowAddModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showTaskDetail, setShowTaskDetail] = useState(false);
  const [showConflictResolve, setShowConflictResolve] = useState(false);
  const [editingRule, setEditingRule] = useState<SyncRule | null>(null);
  const [selectedTask, setSelectedTask] = useState<SyncTask | null>(null);
  const [selectedConflict, setSelectedConflict] = useState<SyncConflict | null>(null);
  const [showProjectDropdown, setShowProjectDropdown] = useState(false);

  const [formName, setFormName] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formSourceEnv, setFormSourceEnv] = useState('development');
  const [formTargetEnv, setFormTargetEnv] = useState('testing');
  const [formDirection, setFormDirection] = useState<SyncDirection>('one-way');
  const [formEnabled, setFormEnabled] = useState(true);
  const [formAutoSync, setFormAutoSync] = useState(false);
  const [formConflictResolution, setFormConflictResolution] = useState<ConflictResolution>('latest');
  const [formFilterMode, setFormFilterMode] = useState<FilterMode>('exclude');
  const [formFilterPatterns, setFormFilterPatterns] = useState('');
  const [formRetryCount, setFormRetryCount] = useState(3);
  const [formRetryInterval, setFormRetryInterval] = useState(5000);

  const [resolveChoice, setResolveChoice] = useState<'source' | 'target' | 'custom'>('source');
  const [resolveCustomValue, setResolveCustomValue] = useState('');

  const currentProject = projects.find((p) => p.id === selectedProjectId);
  const projectEnvs = currentProject?.environments.map((e) => e.name) || [];
  const allEnvs = [...new Set([...DEFAULT_ENVS, ...projectEnvs])];

  useEffect(() => {
    if (projects.length > 0 && !selectedProjectId) {
      setSelectedProjectId(projects[0].id);
    }
  }, [projects, selectedProjectId, setSelectedProjectId]);

  useEffect(() => {
    if (selectedProjectId) {
      fetchRules(selectedProjectId);
      fetchTasks(selectedProjectId);
    }
  }, [selectedProjectId, fetchRules, fetchTasks]);

  useEffect(() => {
    if (activeTab === 'conflicts') {
      fetchPendingConflicts();
    }
  }, [activeTab, fetchPendingConflicts]);

  const resetForm = () => {
    setFormName('');
    setFormDesc('');
    setFormSourceEnv('development');
    setFormTargetEnv('testing');
    setFormDirection('one-way');
    setFormEnabled(true);
    setFormAutoSync(false);
    setFormConflictResolution('latest');
    setFormFilterMode('exclude');
    setFormFilterPatterns('');
    setFormRetryCount(3);
    setFormRetryInterval(5000);
  };

  const openEditModal = (rule: SyncRule) => {
    setEditingRule(rule);
    setFormName(rule.name);
    setFormDesc(rule.description);
    setFormSourceEnv(rule.sourceEnv);
    setFormTargetEnv(rule.targetEnv);
    setFormDirection(rule.direction);
    setFormEnabled(rule.enabled);
    setFormAutoSync(rule.autoSync);
    setFormConflictResolution(rule.conflictResolution);
    setFormFilterMode(rule.filter.mode);
    setFormFilterPatterns(rule.filter.patterns.join('\n'));
    setFormRetryCount(rule.retryCount);
    setFormRetryInterval(rule.retryInterval);
    setShowEditModal(true);
  };

  const handleCreateRule = async () => {
    if (!selectedProjectId || !formName || !formSourceEnv || !formTargetEnv) return;
    if (formSourceEnv === formTargetEnv) {
      alert('源环境和目标环境不能相同');
      return;
    }
    const patterns = formFilterPatterns
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    const result = await createRule({
      name: formName,
      description: formDesc,
      projectId: selectedProjectId,
      sourceEnv: formSourceEnv,
      targetEnv: formTargetEnv,
      direction: formDirection,
      enabled: formEnabled,
      autoSync: formAutoSync,
      conflictResolution: formConflictResolution,
      filter: { mode: formFilterMode, patterns },
      retryCount: formRetryCount,
      retryInterval: formRetryInterval,
    });
    if (result) {
      setShowAddModal(false);
      resetForm();
    }
  };

  const handleUpdateRule = async () => {
    if (!editingRule) return;
    const patterns = formFilterPatterns
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    const result = await updateRule(editingRule.id, {
      name: formName,
      description: formDesc,
      sourceEnv: formSourceEnv,
      targetEnv: formTargetEnv,
      direction: formDirection,
      enabled: formEnabled,
      autoSync: formAutoSync,
      conflictResolution: formConflictResolution,
      filter: { mode: formFilterMode, patterns },
      retryCount: formRetryCount,
      retryInterval: formRetryInterval,
    });
    if (result) {
      setShowEditModal(false);
      setEditingRule(null);
      resetForm();
    }
  };

  const handleDeleteRule = async (rule: SyncRule) => {
    if (!confirm(`确定删除同步规则 "${rule.name}" 吗？`)) return;
    await deleteRule(rule.id);
  };

  const handleTriggerSync = async (rule: SyncRule) => {
    const result = await triggerSync(rule.id);
    if (result) {
      alert('同步任务已启动，请在"任务历史"标签页查看进度');
      fetchTasks(selectedProjectId);
    }
  };

  const openTaskDetail = async (task: SyncTask) => {
    setSelectedTask(task);
    await Promise.all([fetchTaskLogs(task.id), fetchTaskConflicts(task.id)]);
    setShowTaskDetail(true);
  };

  const openConflictResolve = (conflict: SyncConflict) => {
    setSelectedConflict(conflict);
    setResolveChoice('source');
    setResolveCustomValue('');
    setShowConflictResolve(true);
  };

  const handleResolveConflict = async () => {
    if (!selectedConflict) return;
    const customValue = resolveChoice === 'custom' ? resolveCustomValue : undefined;
    const result = await resolveConflict(selectedConflict.id, resolveChoice, customValue, 'admin');
    if (result) {
      setShowConflictResolve(false);
      setSelectedConflict(null);
      fetchPendingConflicts();
      if (selectedTask) {
        fetchTaskConflicts(selectedTask.id);
      }
    }
  };

  const handleRetryTask = async (task: SyncTask) => {
    if (!confirm(`确定重试任务 "${task.id}" 吗？`)) return;
    const result = await retryTask(task.id);
    if (result) {
      alert('重试任务已启动');
      fetchTasks(selectedProjectId);
    }
  };

  const handleRollbackTask = async (task: SyncTask) => {
    if (!confirm(`确定回滚任务 "${task.id}" 的所有变更吗？此操作将恢复同步前的配置状态。`)) return;
    const result = await rollbackTask(task.id);
    if (result) {
      alert('回滚操作已完成');
      fetchTasks(selectedProjectId);
    }
  };

  const rulesOfProject = rules.filter((r) => r.projectId === selectedProjectId);
  const unresolvedCount = conflicts.filter((c) => !c.resolved).length;

  return (
    <div className="animate-slide-in">
      <PageHeader
        title="配置同步"
        subtitle="管理环境间的配置同步规则、任务和冲突"
        actions={
          <div className="flex items-center gap-2">
            {activeTab === 'rules' && (
              <button
                onClick={() => {
                  resetForm();
                  setShowAddModal(true);
                }}
                className="flex items-center gap-1.5 px-3 py-1.5 text-sm bg-emerald-500/15 text-emerald-400 rounded-lg hover:bg-emerald-500/25 transition-colors"
              >
                <Plus className="w-4 h-4" /> 新建同步规则
              </button>
            )}
            <button
              onClick={() => {
                if (selectedProjectId) fetchRules(selectedProjectId);
                if (activeTab === 'tasks' && selectedProjectId) fetchTasks(selectedProjectId);
                if (activeTab === 'conflicts') fetchPendingConflicts();
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 text-sm text-[#94A3B8] border border-[#334155] rounded-lg hover:bg-[#334155] transition-colors"
            >
              <RefreshCw className="w-4 h-4" /> 刷新
            </button>
          </div>
        }
      />

      <div className="flex items-center gap-4 mb-6">
        <div className="relative">
          <button
            onClick={() => setShowProjectDropdown(!showProjectDropdown)}
            className="flex items-center gap-2 px-4 py-2 bg-[#1E293B] border border-[#334155] rounded-lg text-sm text-[#F1F5F9] hover:border-emerald-500/30 transition-colors min-w-[200px] justify-between"
          >
            <span>{currentProject?.name || '选择项目'}</span>
            <ChevronDown className="w-4 h-4 text-[#64748B]" />
          </button>
          {showProjectDropdown && (
            <div className="absolute top-full left-0 mt-1 w-full bg-[#1E293B] border border-[#334155] rounded-lg shadow-xl z-20 overflow-hidden">
              {projects.map((p) => (
                <button
                  key={p.id}
                  onClick={() => {
                    setSelectedProjectId(p.id);
                    setShowProjectDropdown(false);
                  }}
                  className={`w-full text-left px-4 py-2 text-sm hover:bg-[#334155] transition-colors ${
                    p.id === selectedProjectId ? 'text-emerald-400' : 'text-[#94A3B8]'
                  }`}
                >
                  {p.name}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center gap-1 bg-[#1E293B] border border-[#334155] rounded-lg p-1">
          <button
            onClick={() => setActiveTab('rules')}
            className={`px-4 py-1.5 rounded-md text-sm font-medium transition-colors flex items-center gap-1.5 ${
              activeTab === 'rules' ? 'bg-emerald-500/20 text-emerald-400' : 'text-[#64748B] hover:text-[#94A3B8]'
            }`}
          >
            <Filter className="w-4 h-4" /> 同步规则
            {rulesOfProject.length > 0 && (
              <span className="px-1.5 py-0.5 text-xs bg-[#334155] rounded-full">{rulesOfProject.length}</span>
            )}
          </button>
          <button
            onClick={() => setActiveTab('tasks')}
            className={`px-4 py-1.5 rounded-md text-sm font-medium transition-colors flex items-center gap-1.5 ${
              activeTab === 'tasks' ? 'bg-emerald-500/20 text-emerald-400' : 'text-[#64748B] hover:text-[#94A3B8]'
            }`}
          >
            <History className="w-4 h-4" /> 任务历史
            {tasks.length > 0 && (
              <span className="px-1.5 py-0.5 text-xs bg-[#334155] rounded-full">{tasks.length}</span>
            )}
          </button>
          <button
            onClick={() => setActiveTab('conflicts')}
            className={`px-4 py-1.5 rounded-md text-sm font-medium transition-colors flex items-center gap-1.5 ${
              activeTab === 'conflicts' ? 'bg-emerald-500/20 text-emerald-400' : 'text-[#64748B] hover:text-[#94A3B8]'
            }`}
          >
            <AlertOctagon className="w-4 h-4" /> 冲突处理
            {unresolvedCount > 0 && (
              <span className="px-1.5 py-0.5 text-xs bg-amber-500/20 text-amber-400 rounded-full">{unresolvedCount}</span>
            )}
          </button>
        </div>
      </div>

      {activeTab === 'rules' && (
        <div className="space-y-4">
          {rulesLoading && rulesOfProject.length === 0 ? (
            <div className="text-center py-16 text-[#64748B]">
              <RefreshCw className="w-12 h-12 mx-auto mb-3 opacity-50 animate-spin" />
              <p>加载中...</p>
            </div>
          ) : rulesOfProject.length === 0 ? (
            <div className="text-center py-16 text-[#64748B] bg-[#1E293B] border border-[#334155] rounded-xl">
              <ArrowRightLeft className="w-12 h-12 mx-auto mb-3 opacity-50" />
              <p className="mb-4">暂无同步规则</p>
              <button
                onClick={() => {
                  resetForm();
                  setShowAddModal(true);
                }}
                className="px-4 py-2 text-sm bg-emerald-500/15 text-emerald-400 rounded-lg hover:bg-emerald-500/25 transition-colors"
              >
                创建第一条同步规则
              </button>
            </div>
          ) : (
            rulesOfProject.map((rule) => (
              <div
                key={rule.id}
                className="bg-[#1E293B] border border-[#334155] rounded-xl p-5 hover:border-emerald-500/30 transition-colors"
              >
                <div className="flex items-start justify-between mb-4">
                  <div>
                    <div className="flex items-center gap-3 mb-1">
                      <h3 className="text-base font-semibold text-[#F1F5F9]">{rule.name}</h3>
                      {rule.enabled ? (
                        <Badge variant="success">已启用</Badge>
                      ) : (
                        <Badge variant="info">已禁用</Badge>
                      )}
                      {rule.autoSync && <Badge variant="warning">自动同步</Badge>}
                      {rule.lastSyncStatus && (
                        <Badge variant={getStatusColor(rule.lastSyncStatus)}>
                          上次: {getStatusLabel(rule.lastSyncStatus)}
                        </Badge>
                      )}
                    </div>
                    {rule.description && (
                      <p className="text-sm text-[#64748B]">{rule.description}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => handleTriggerSync(rule)}
                      className="p-2 text-[#64748B] hover:text-emerald-400 rounded-lg hover:bg-[#334155] transition-colors"
                      title="立即同步"
                    >
                      <Play className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => openEditModal(rule)}
                      className="p-2 text-[#64748B] hover:text-emerald-400 rounded-lg hover:bg-[#334155] transition-colors"
                      title="编辑规则"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => handleDeleteRule(rule)}
                      className="p-2 text-[#64748B] hover:text-rose-400 rounded-lg hover:bg-[#334155] transition-colors"
                      title="删除规则"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
                  <div className="flex items-center gap-2">
                    <span className="text-[#64748B]">源环境:</span>
                    <span className="text-[#F1F5F9]">{envLabel(rule.sourceEnv)}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    {getDirectionIcon(rule.direction)}
                    <span className="text-[#64748B]">
                      {rule.direction === 'two-way' ? '双向同步' : '单向同步'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[#64748B]">目标环境:</span>
                    <span className="text-[#F1F5F9]">{envLabel(rule.targetEnv)}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[#64748B]">冲突策略:</span>
                    <span className="text-[#F1F5F9]">
                      {rule.conflictResolution === 'latest' && '最新版本'}
                      {rule.conflictResolution === 'source' && '源优先'}
                      {rule.conflictResolution === 'target' && '目标优先'}
                      {rule.conflictResolution === 'manual' && '手动解决'}
                    </span>
                  </div>
                </div>

                {rule.filter.patterns.length > 0 && (
                  <div className="mt-4 pt-4 border-t border-[#334155]">
                    <div className="flex items-center gap-2 mb-2">
                      <Filter className="w-4 h-4 text-[#64748B]" />
                      <span className="text-xs text-[#64748B]">
                        过滤规则（{rule.filter.mode === 'include' ? '仅包含' : '排除'}）:
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {rule.filter.patterns.map((p, i) => (
                        <code key={i} className="px-2 py-1 text-xs bg-[#0F172A] text-[#94A3B8] rounded font-mono">
                          {p}
                        </code>
                      ))}
                    </div>
                  </div>
                )}

                {rule.lastSyncAt && (
                  <div className="mt-4 pt-4 border-t border-[#334155] flex items-center gap-2 text-xs text-[#64748B]">
                    <Clock className="w-3.5 h-3.5" />
                    上次同步: {formatDateTime(rule.lastSyncAt)}
                    <span className="mx-2">|</span>
                    重试配置: {rule.retryCount}次 / {rule.retryInterval / 1000}秒间隔
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {activeTab === 'tasks' && (
        <div className="bg-[#1E293B] border border-[#334155] rounded-xl overflow-hidden">
          {tasks.length === 0 ? (
            <div className="text-center py-16 text-[#64748B]">
              <History className="w-12 h-12 mx-auto mb-3 opacity-50" />
              <p>暂无同步任务记录</p>
            </div>
          ) : (
            <table className="w-full">
              <thead>
                <tr className="border-b border-[#334155]">
                  <th className="text-left text-xs font-medium text-[#64748B] px-4 py-3">任务ID</th>
                  <th className="text-left text-xs font-medium text-[#64748B] px-4 py-3">触发方式</th>
                  <th className="text-left text-xs font-medium text-[#64748B] px-4 py-3">状态</th>
                  <th className="text-left text-xs font-medium text-[#64748B] px-4 py-3">同步进度</th>
                  <th className="text-left text-xs font-medium text-[#64748B] px-4 py-3">开始时间</th>
                  <th className="text-right text-xs font-medium text-[#64748B] px-4 py-3">操作</th>
                </tr>
              </thead>
              <tbody>
                {tasks.map((task) => (
                  <tr key={task.id} className="border-b border-[#334155]/50 hover:bg-[#0F172A]/50 transition-colors">
                    <td className="px-4 py-3">
                      <code className="font-mono text-sm text-emerald-400">{task.id}</code>
                    </td>
                    <td className="px-4 py-3">
                      <Badge
                        variant={
                          task.triggeredBy === 'manual' ? 'success' : task.triggeredBy === 'auto' ? 'info' : 'warning'
                        }
                      >
                        {task.triggeredBy === 'manual' ? '手动' : task.triggeredBy === 'auto' ? '自动' : '重试'}
                      </Badge>
                      {task.retryAttempt > 0 && (
                        <span className="ml-2 text-xs text-[#64748B]">#{task.retryAttempt}</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={getStatusColor(task.status)}>{getStatusLabel(task.status)}</Badge>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3 text-sm">
                        <span className="text-emerald-400 flex items-center gap-1">
                          <CheckCircle className="w-3.5 h-3.5" />
                          {task.syncedItems}
                        </span>
                        {task.conflictItems > 0 && (
                          <span className="text-amber-400 flex items-center gap-1">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            {task.conflictItems}
                          </span>
                        )}
                        {task.failedItems > 0 && (
                          <span className="text-rose-400 flex items-center gap-1">
                            <XCircle className="w-3.5 h-3.5" />
                            {task.failedItems}
                          </span>
                        )}
                        <span className="text-[#64748B]">/ {task.totalItems || '-'}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-sm text-[#94A3B8]">{formatDateTime(task.startAt)}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          onClick={() => openTaskDetail(task)}
                          className="p-1.5 text-[#64748B] hover:text-emerald-400 rounded transition-colors"
                          title="查看详情"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        {(task.status === 'failed' || task.status === 'rollback') && (
                          <button
                            onClick={() => handleRetryTask(task)}
                            className="p-1.5 text-[#64748B] hover:text-emerald-400 rounded transition-colors"
                            title="重试"
                          >
                            <RotateCcw className="w-4 h-4" />
                          </button>
                        )}
                        {(task.status === 'failed' || task.status === 'conflict' || task.status === 'success') && (
                          <button
                            onClick={() => handleRollbackTask(task)}
                            className="p-1.5 text-[#64748B] hover:text-amber-400 rounded transition-colors"
                            title="回滚"
                          >
                            <RefreshCw className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {activeTab === 'conflicts' && (
        <div className="space-y-4">
          {conflicts.length === 0 ? (
            <div className="text-center py-16 text-[#64748B] bg-[#1E293B] border border-[#334155] rounded-xl">
              <CheckCircle className="w-12 h-12 mx-auto mb-3 opacity-50 text-emerald-500" />
              <p>太棒了！没有待解决的冲突</p>
            </div>
          ) : (
            conflicts.map((conflict) => (
              <div
                key={conflict.id}
                className={`bg-[#1E293B] border rounded-xl p-5 ${
                  conflict.resolved ? 'border-[#334155] opacity-70' : 'border-amber-500/40'
                }`}
              >
                <div className="flex items-start justify-between mb-4">
                  <div>
                    <div className="flex items-center gap-3 mb-2">
                      <code className="font-mono text-base font-semibold text-amber-400">{conflict.key}</code>
                      {conflict.resolved ? (
                        <Badge variant="success">已解决</Badge>
                      ) : (
                        <Badge variant="warning">待解决</Badge>
                      )}
                    </div>
                    <div className="text-xs text-[#64748B] flex items-center gap-3">
                      <span>任务: {conflict.taskId}</span>
                      {conflict.resolvedAt && <span>解决于: {formatDateTime(conflict.resolvedAt)}</span>}
                      {conflict.resolvedBy && <span>操作人: {conflict.resolvedBy}</span>}
                    </div>
                  </div>
                  {!conflict.resolved && (
                    <button
                      onClick={() => openConflictResolve(conflict)}
                      className="px-3 py-1.5 text-sm bg-amber-500/15 text-amber-400 rounded-lg hover:bg-amber-500/25 transition-colors"
                    >
                      解决冲突
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="p-4 bg-[#0F172A] rounded-lg border border-[#334155]">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-medium text-emerald-400">源环境值</span>
                      <span className="text-xs text-[#64748B]">{formatDateTime(conflict.sourceUpdatedAt)}</span>
                    </div>
                    <code className="block text-sm text-[#F1F5F9] font-mono break-all whitespace-pre-wrap">
                      {conflict.sourceValue}
                    </code>
                  </div>
                  <div className="p-4 bg-[#0F172A] rounded-lg border border-[#334155]">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-medium text-blue-400">目标环境值</span>
                      <span className="text-xs text-[#64748B]">{formatDateTime(conflict.targetUpdatedAt)}</span>
                    </div>
                    <code className="block text-sm text-[#F1F5F9] font-mono break-all whitespace-pre-wrap">
                      {conflict.targetValue}
                    </code>
                  </div>
                </div>

                {conflict.resolved && conflict.finalValue !== undefined && (
                  <div className="mt-4 p-4 bg-emerald-500/5 rounded-lg border border-emerald-500/20">
                    <div className="text-xs font-medium text-emerald-400 mb-2">最终采用值</div>
                    <code className="block text-sm text-[#F1F5F9] font-mono break-all whitespace-pre-wrap">
                      {conflict.finalValue}
                    </code>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      <Modal open={showAddModal} onClose={() => { setShowAddModal(false); resetForm(); }} title="新建同步规则">
        <div className="space-y-4 max-h-[70vh] overflow-y-auto pr-2">
          <div>
            <label className="block text-xs text-[#64748B] mb-1">规则名称 *</label>
            <input
              value={formName}
              onChange={(e) => setFormName(e.target.value)}
              className="w-full px-3 py-2 bg-[#0F172A] border border-[#334155] rounded-lg text-sm text-[#F1F5F9] focus:outline-none focus:border-emerald-500/50"
              placeholder="例如: 开发->测试 自动同步"
            />
          </div>
          <div>
            <label className="block text-xs text-[#64748B] mb-1">描述</label>
            <input
              value={formDesc}
              onChange={(e) => setFormDesc(e.target.value)}
              className="w-full px-3 py-2 bg-[#0F172A] border border-[#334155] rounded-lg text-sm text-[#F1F5F9] focus:outline-none focus:border-emerald-500/50"
              placeholder="同步规则说明"
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-[#64748B] mb-1">源环境 *</label>
              <select
                value={formSourceEnv}
                onChange={(e) => setFormSourceEnv(e.target.value)}
                className="w-full px-3 py-2 bg-[#0F172A] border border-[#334155] rounded-lg text-sm text-[#F1F5F9] focus:outline-none focus:border-emerald-500/50"
              >
                {allEnvs.map((env) => (
                  <option key={env} value={env}>{envLabel(env)}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-[#64748B] mb-1">目标环境 *</label>
              <select
                value={formTargetEnv}
                onChange={(e) => setFormTargetEnv(e.target.value)}
                className="w-full px-3 py-2 bg-[#0F172A] border border-[#334155] rounded-lg text-sm text-[#F1F5F9] focus:outline-none focus:border-emerald-500/50"
              >
                {allEnvs.map((env) => (
                  <option key={env} value={env}>{envLabel(env)}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-[#64748B] mb-1">同步方向</label>
              <select
                value={formDirection}
                onChange={(e) => setFormDirection(e.target.value as SyncDirection)}
                className="w-full px-3 py-2 bg-[#0F172A] border border-[#334155] rounded-lg text-sm text-[#F1F5F9] focus:outline-none focus:border-emerald-500/50"
              >
                <option value="one-way">单向同步 (源 → 目标)</option>
                <option value="two-way">双向同步</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-[#64748B] mb-1">冲突解决策略</label>
              <select
                value={formConflictResolution}
                onChange={(e) => setFormConflictResolution(e.target.value as ConflictResolution)}
                className="w-full px-3 py-2 bg-[#0F172A] border border-[#334155] rounded-lg text-sm text-[#F1F5F9] focus:outline-none focus:border-emerald-500/50"
              >
                <option value="latest">最新变更为准</option>
                <option value="source">源环境优先</option>
                <option value="target">目标环境优先</option>
                <option value="manual">手动解决</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-[#64748B] mb-1">最大重试次数</label>
              <input
                type="number"
                min={0}
                max={10}
                value={formRetryCount}
                onChange={(e) => setFormRetryCount(parseInt(e.target.value, 10) || 0)}
                className="w-full px-3 py-2 bg-[#0F172A] border border-[#334155] rounded-lg text-sm text-[#F1F5F9] focus:outline-none focus:border-emerald-500/50"
              />
            </div>
            <div>
              <label className="block text-xs text-[#64748B] mb-1">重试间隔 (毫秒)</label>
              <input
                type="number"
                min={1000}
                step={1000}
                value={formRetryInterval}
                onChange={(e) => setFormRetryInterval(parseInt(e.target.value, 10) || 5000)}
                className="w-full px-3 py-2 bg-[#0F172A] border border-[#334155] rounded-lg text-sm text-[#F1F5F9] focus:outline-none focus:border-emerald-500/50"
              />
            </div>
          </div>
          <div className="flex items-center gap-6">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={formEnabled}
                onChange={(e) => setFormEnabled(e.target.checked)}
                className="rounded border-[#334155] bg-[#0F172A] text-emerald-500 focus:ring-emerald-500/50"
              />
              <span className="text-sm text-[#94A3B8]">启用规则</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={formAutoSync}
                onChange={(e) => setFormAutoSync(e.target.checked)}
                className="rounded border-[#334155] bg-[#0F172A] text-emerald-500 focus:ring-emerald-500/50"
              />
              <span className="text-sm text-[#94A3B8]">变更时自动同步</span>
            </label>
          </div>
          <div>
            <label className="block text-xs text-[#64748B] mb-1">过滤模式</label>
            <select
              value={formFilterMode}
              onChange={(e) => setFormFilterMode(e.target.value as FilterMode)}
              className="w-full px-3 py-2 bg-[#0F172A] border border-[#334155] rounded-lg text-sm text-[#F1F5F9] focus:outline-none focus:border-emerald-500/50"
            >
              <option value="exclude">排除以下配置项</option>
              <option value="include">仅同步以下配置项</option>
            </select>
          </div>
          <div>
            <label className="block text-xs text-[#64748B] mb-1">
              过滤模式 (每行一个，支持通配符 * 和 ?)
            </label>
            <textarea
              value={formFilterPatterns}
              onChange={(e) => setFormFilterPatterns(e.target.value)}
              rows={4}
              className="w-full px-3 py-2 bg-[#0F172A] border border-[#334155] rounded-lg text-sm text-[#F1F5F9] font-mono focus:outline-none focus:border-emerald-500/50 resize-none"
              placeholder={'DB_*\nSECRET_KEY\n*_PASSWORD'}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2 sticky bottom-0 bg-[#1E293B] py-2 -mx-6 px-6">
            <button
              onClick={() => { setShowAddModal(false); resetForm(); }}
              className="px-4 py-2 text-sm text-[#64748B] hover:text-[#F1F5F9] transition-colors"
            >
              取消
            </button>
            <button
              onClick={handleCreateRule}
              className="px-4 py-2 text-sm bg-emerald-500/15 text-emerald-400 rounded-lg hover:bg-emerald-500/25 transition-colors"
            >
              创建
            </button>
          </div>
        </div>
      </Modal>

      <Modal
        open={showEditModal}
        onClose={() => { setShowEditModal(false); setEditingRule(null); resetForm(); }}
        title="编辑同步规则"
      >
        <div className="space-y-4 max-h-[70vh] overflow-y-auto pr-2">
          <div>
            <label className="block text-xs text-[#64748B] mb-1">规则名称 *</label>
            <input
              value={formName}
              onChange={(e) => setFormName(e.target.value)}
              className="w-full px-3 py-2 bg-[#0F172A] border border-[#334155] rounded-lg text-sm text-[#F1F5F9] focus:outline-none focus:border-emerald-500/50"
            />
          </div>
          <div>
            <label className="block text-xs text-[#64748B] mb-1">描述</label>
            <input
              value={formDesc}
              onChange={(e) => setFormDesc(e.target.value)}
              className="w-full px-3 py-2 bg-[#0F172A] border border-[#334155] rounded-lg text-sm text-[#F1F5F9] focus:outline-none focus:border-emerald-500/50"
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-[#64748B] mb-1">源环境 *</label>
              <select
                value={formSourceEnv}
                onChange={(e) => setFormSourceEnv(e.target.value)}
                className="w-full px-3 py-2 bg-[#0F172A] border border-[#334155] rounded-lg text-sm text-[#F1F5F9] focus:outline-none focus:border-emerald-500/50"
              >
                {allEnvs.map((env) => (
                  <option key={env} value={env}>{envLabel(env)}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-[#64748B] mb-1">目标环境 *</label>
              <select
                value={formTargetEnv}
                onChange={(e) => setFormTargetEnv(e.target.value)}
                className="w-full px-3 py-2 bg-[#0F172A] border border-[#334155] rounded-lg text-sm text-[#F1F5F9] focus:outline-none focus:border-emerald-500/50"
              >
                {allEnvs.map((env) => (
                  <option key={env} value={env}>{envLabel(env)}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-[#64748B] mb-1">同步方向</label>
              <select
                value={formDirection}
                onChange={(e) => setFormDirection(e.target.value as SyncDirection)}
                className="w-full px-3 py-2 bg-[#0F172A] border border-[#334155] rounded-lg text-sm text-[#F1F5F9] focus:outline-none focus:border-emerald-500/50"
              >
                <option value="one-way">单向同步 (源 → 目标)</option>
                <option value="two-way">双向同步</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-[#64748B] mb-1">冲突解决策略</label>
              <select
                value={formConflictResolution}
                onChange={(e) => setFormConflictResolution(e.target.value as ConflictResolution)}
                className="w-full px-3 py-2 bg-[#0F172A] border border-[#334155] rounded-lg text-sm text-[#F1F5F9] focus:outline-none focus:border-emerald-500/50"
              >
                <option value="latest">最新变更为准</option>
                <option value="source">源环境优先</option>
                <option value="target">目标环境优先</option>
                <option value="manual">手动解决</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-[#64748B] mb-1">最大重试次数</label>
              <input
                type="number"
                min={0}
                max={10}
                value={formRetryCount}
                onChange={(e) => setFormRetryCount(parseInt(e.target.value, 10) || 0)}
                className="w-full px-3 py-2 bg-[#0F172A] border border-[#334155] rounded-lg text-sm text-[#F1F5F9] focus:outline-none focus:border-emerald-500/50"
              />
            </div>
            <div>
              <label className="block text-xs text-[#64748B] mb-1">重试间隔 (毫秒)</label>
              <input
                type="number"
                min={1000}
                step={1000}
                value={formRetryInterval}
                onChange={(e) => setFormRetryInterval(parseInt(e.target.value, 10) || 5000)}
                className="w-full px-3 py-2 bg-[#0F172A] border border-[#334155] rounded-lg text-sm text-[#F1F5F9] focus:outline-none focus:border-emerald-500/50"
              />
            </div>
          </div>
          <div className="flex items-center gap-6">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={formEnabled}
                onChange={(e) => setFormEnabled(e.target.checked)}
                className="rounded border-[#334155] bg-[#0F172A] text-emerald-500 focus:ring-emerald-500/50"
              />
              <span className="text-sm text-[#94A3B8]">启用规则</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={formAutoSync}
                onChange={(e) => setFormAutoSync(e.target.checked)}
                className="rounded border-[#334155] bg-[#0F172A] text-emerald-500 focus:ring-emerald-500/50"
              />
              <span className="text-sm text-[#94A3B8]">变更时自动同步</span>
            </label>
          </div>
          <div>
            <label className="block text-xs text-[#64748B] mb-1">过滤模式</label>
            <select
              value={formFilterMode}
              onChange={(e) => setFormFilterMode(e.target.value as FilterMode)}
              className="w-full px-3 py-2 bg-[#0F172A] border border-[#334155] rounded-lg text-sm text-[#F1F5F9] focus:outline-none focus:border-emerald-500/50"
            >
              <option value="exclude">排除以下配置项</option>
              <option value="include">仅同步以下配置项</option>
            </select>
          </div>
          <div>
            <label className="block text-xs text-[#64748B] mb-1">
              过滤模式 (每行一个，支持通配符 * 和 ?)
            </label>
            <textarea
              value={formFilterPatterns}
              onChange={(e) => setFormFilterPatterns(e.target.value)}
              rows={4}
              className="w-full px-3 py-2 bg-[#0F172A] border border-[#334155] rounded-lg text-sm text-[#F1F5F9] font-mono focus:outline-none focus:border-emerald-500/50 resize-none"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2 sticky bottom-0 bg-[#1E293B] py-2 -mx-6 px-6">
            <button
              onClick={() => { setShowEditModal(false); setEditingRule(null); resetForm(); }}
              className="px-4 py-2 text-sm text-[#64748B] hover:text-[#F1F5F9] transition-colors"
            >
              取消
            </button>
            <button
              onClick={handleUpdateRule}
              className="px-4 py-2 text-sm bg-emerald-500/15 text-emerald-400 rounded-lg hover:bg-emerald-500/25 transition-colors"
            >
              保存
            </button>
          </div>
        </div>
      </Modal>

      <Modal
        open={showTaskDetail}
        onClose={() => { setShowTaskDetail(false); setSelectedTask(null); }}
        title={`任务详情: ${selectedTask?.id}`}
        maxWidth="max-w-4xl"
      >
        {selectedTask && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 p-4 bg-[#0F172A] rounded-lg">
              <div>
                <div className="text-xs text-[#64748B] mb-1">状态</div>
                <Badge variant={getStatusColor(selectedTask.status)}>{getStatusLabel(selectedTask.status)}</Badge>
              </div>
              <div>
                <div className="text-xs text-[#64748B] mb-1">触发方式</div>
                <div className="text-sm text-[#F1F5F9]">
                  {selectedTask.triggeredBy === 'manual' ? '手动' : selectedTask.triggeredBy === 'auto' ? '自动' : '重试'}
                </div>
              </div>
              <div>
                <div className="text-xs text-[#64748B] mb-1">开始时间</div>
                <div className="text-sm text-[#F1F5F9]">{formatDateTime(selectedTask.startAt)}</div>
              </div>
              <div>
                <div className="text-xs text-[#64748B] mb-1">结束时间</div>
                <div className="text-sm text-[#F1F5F9]">
                  {selectedTask.endAt ? formatDateTime(selectedTask.endAt) : '-'}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="p-4 bg-[#0F172A] rounded-lg text-center">
                <div className="text-2xl font-bold text-emerald-400">{selectedTask.totalItems || 0}</div>
                <div className="text-xs text-[#64748B]">总项目数</div>
              </div>
              <div className="p-4 bg-[#0F172A] rounded-lg text-center">
                <div className="text-2xl font-bold text-emerald-400">{selectedTask.syncedItems}</div>
                <div className="text-xs text-[#64748B]">已同步</div>
              </div>
              <div className="p-4 bg-[#0F172A] rounded-lg text-center">
                <div className="text-2xl font-bold text-amber-400">{selectedTask.conflictItems}</div>
                <div className="text-xs text-[#64748B]">冲突数</div>
              </div>
              <div className="p-4 bg-[#0F172A] rounded-lg text-center">
                <div className="text-2xl font-bold text-rose-400">{selectedTask.failedItems}</div>
                <div className="text-xs text-[#64748B]">失败数</div>
              </div>
            </div>

            <div>
              <h4 className="text-sm font-medium text-[#F1F5F9] mb-3">执行日志</h4>
              <div className="bg-[#0F172A] rounded-lg p-4 max-h-64 overflow-y-auto font-mono text-xs space-y-1">
                {logs.length === 0 ? (
                  <div className="text-[#64748B] text-center py-4">暂无日志记录</div>
                ) : (
                  logs.map((log: SyncLogEntry) => (
                    <div key={log.id} className="flex items-start gap-2 py-1 border-b border-[#334155]/50 last:border-0">
                      <span className="text-[#64748B] shrink-0 w-24">{log.timestamp.slice(11, 19)}</span>
                      <span
                        className={`shrink-0 w-12 ${
                          log.level === 'success'
                            ? 'text-emerald-400'
                            : log.level === 'error'
                            ? 'text-rose-400'
                            : log.level === 'warn'
                            ? 'text-amber-400'
                            : 'text-blue-400'
                        }`}
                      >
                        [{log.level.toUpperCase()}]
                      </span>
                      {log.key && (
                        <span className="text-amber-400 shrink-0 max-w-[120px] truncate">{log.key}</span>
                      )}
                      <span className="text-[#94A3B8] break-all">{log.message}</span>
                    </div>
                  ))
                )}
              </div>
            </div>

            {conflicts.length > 0 && (
              <div>
                <h4 className="text-sm font-medium text-[#F1F5F9] mb-3">冲突列表</h4>
                <div className="space-y-2">
                  {conflicts.map((c) => (
                    <div key={c.id} className="p-4 bg-[#0F172A] rounded-lg border border-amber-500/20">
                      <div className="flex items-center justify-between mb-2">
                        <code className="font-mono text-amber-400">{c.key}</code>
                        {c.resolved ? (
                          <Badge variant="success">已解决</Badge>
                        ) : (
                          <button
                            onClick={() => {
                              setShowTaskDetail(false);
                              openConflictResolve(c);
                            }}
                            className="px-3 py-1 text-xs bg-amber-500/15 text-amber-400 rounded hover:bg-amber-500/25 transition-colors"
                          >
                            解决
                          </button>
                        )}
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-xs">
                        <div className="text-emerald-400">源: {c.sourceValue}</div>
                        <div className="text-blue-400">目标: {c.targetValue}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {selectedTask.errorMessage && (
              <div className="p-4 bg-rose-500/10 rounded-lg border border-rose-500/20">
                <div className="text-xs font-medium text-rose-400 mb-1">错误信息</div>
                <div className="text-sm text-rose-300">{selectedTask.errorMessage}</div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-4 border-t border-[#334155]">
              <button
                onClick={() => { setShowTaskDetail(false); setSelectedTask(null); }}
                className="px-4 py-2 text-sm text-[#64748B] hover:text-[#F1F5F9] transition-colors"
              >
                关闭
              </button>
              {(selectedTask.status === 'failed' || selectedTask.status === 'rollback') && (
                <button
                  onClick={() => handleRetryTask(selectedTask)}
                  className="px-4 py-2 text-sm bg-emerald-500/15 text-emerald-400 rounded-lg hover:bg-emerald-500/25 transition-colors flex items-center gap-1.5"
                >
                  <RotateCcw className="w-4 h-4" /> 重试
                </button>
              )}
              {(selectedTask.status === 'failed' || selectedTask.status === 'conflict' || selectedTask.status === 'success') && (
                <button
                  onClick={() => handleRollbackTask(selectedTask)}
                  className="px-4 py-2 text-sm bg-amber-500/15 text-amber-400 rounded-lg hover:bg-amber-500/25 transition-colors flex items-center gap-1.5"
                >
                  <RefreshCw className="w-4 h-4" /> 回滚
                </button>
              )}
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={showConflictResolve}
        onClose={() => { setShowConflictResolve(false); setSelectedConflict(null); }}
        title="解决配置冲突"
      >
        {selectedConflict && (
          <div className="space-y-5">
            <div className="p-4 bg-amber-500/5 rounded-lg border border-amber-500/20">
              <div className="text-xs text-[#64748B] mb-1">配置项</div>
              <code className="text-lg font-mono text-amber-400">{selectedConflict.key}</code>
            </div>

            <div className="space-y-3">
              <div className="flex items-center gap-3 p-4 bg-[#0F172A] rounded-lg border border-[#334155] cursor-pointer hover:border-emerald-500/40 transition-colors"
                onClick={() => setResolveChoice('source')}>
                <input
                  type="radio"
                  checked={resolveChoice === 'source'}
                  onChange={() => setResolveChoice('source')}
                  className="text-emerald-500 focus:ring-emerald-500/50"
                />
                <div className="flex-1">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-sm font-medium text-emerald-400">采用源环境值</span>
                    <span className="text-xs text-[#64748B]">{formatDateTime(selectedConflict.sourceUpdatedAt)}</span>
                  </div>
                  <code className="text-xs text-[#94A3B8] font-mono break-all">{selectedConflict.sourceValue}</code>
                </div>
              </div>

              <div className="flex items-center gap-3 p-4 bg-[#0F172A] rounded-lg border border-[#334155] cursor-pointer hover:border-blue-500/40 transition-colors"
                onClick={() => setResolveChoice('target')}>
                <input
                  type="radio"
                  checked={resolveChoice === 'target'}
                  onChange={() => setResolveChoice('target')}
                  className="text-blue-500 focus:ring-blue-500/50"
                />
                <div className="flex-1">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-sm font-medium text-blue-400">采用目标环境值</span>
                    <span className="text-xs text-[#64748B]">{formatDateTime(selectedConflict.targetUpdatedAt)}</span>
                  </div>
                  <code className="text-xs text-[#94A3B8] font-mono break-all">{selectedConflict.targetValue}</code>
                </div>
              </div>

              <div className="p-4 bg-[#0F172A] rounded-lg border border-[#334155]">
                <div className="flex items-center gap-3 mb-3 cursor-pointer" onClick={() => setResolveChoice('custom')}>
                  <input
                    type="radio"
                    checked={resolveChoice === 'custom'}
                    onChange={() => setResolveChoice('custom')}
                    className="text-purple-500 focus:ring-purple-500/50"
                  />
                  <span className="text-sm font-medium text-purple-400">自定义值</span>
                </div>
                {resolveChoice === 'custom' && (
                  <textarea
                    value={resolveCustomValue}
                    onChange={(e) => setResolveCustomValue(e.target.value)}
                    rows={3}
                    placeholder="输入自定义配置值..."
                    className="w-full px-3 py-2 bg-[#0F172A] border border-[#334155] rounded-lg text-sm text-[#F1F5F9] font-mono focus:outline-none focus:border-purple-500/50 resize-none"
                  />
                )}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => { setShowConflictResolve(false); setSelectedConflict(null); }}
                className="px-4 py-2 text-sm text-[#64748B] hover:text-[#F1F5F9] transition-colors"
              >
                取消
              </button>
              <button
                onClick={handleResolveConflict}
                className="px-4 py-2 text-sm bg-emerald-500/15 text-emerald-400 rounded-lg hover:bg-emerald-500/25 transition-colors"
              >
                确认解决
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
