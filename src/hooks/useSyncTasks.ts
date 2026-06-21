import { useState, useCallback } from 'react';
import { api } from '@/utils/api';
import type { SyncTask, SyncLogEntry, SyncConflict } from '../../shared/types';

export function useSyncTasks() {
  const [tasks, setTasks] = useState<SyncTask[]>([]);
  const [logs, setLogs] = useState<SyncLogEntry[]>([]);
  const [conflicts, setConflicts] = useState<SyncConflict[]>([]);
  const [loading, setLoading] = useState(false);

  const fetchTasks = useCallback(async (ruleId?: string, limit?: number) => {
    setLoading(true);
    let url = '/sync/tasks';
    if (ruleId) {
      url = `/sync/rules/${ruleId}/tasks`;
      if (limit) url += `?limit=${limit}`;
    } else if (limit) {
      url += `?limit=${limit}`;
    }
    const res = await api.get<SyncTask[]>(url);
    if (res.success && res.data) {
      setTasks(res.data);
    }
    setLoading(false);
  }, []);

  const fetchTask = useCallback(async (taskId: string) => {
    const res = await api.get<SyncTask>(`/sync/tasks/${taskId}`);
    return res.success && res.data ? res.data : null;
  }, []);

  const fetchTaskLogs = useCallback(async (taskId: string) => {
    const res = await api.get<SyncLogEntry[]>(`/sync/tasks/${taskId}/logs`);
    if (res.success && res.data) {
      setLogs(res.data);
      return res.data;
    }
    return [];
  }, []);

  const fetchTaskConflicts = useCallback(async (taskId: string) => {
    const res = await api.get<SyncConflict[]>(`/sync/tasks/${taskId}/conflicts`);
    if (res.success && res.data) {
      setConflicts(res.data);
      return res.data;
    }
    return [];
  }, []);

  const fetchPendingConflicts = useCallback(async (limit?: number) => {
    const url = limit ? `/sync/tasks/conflicts/pending?limit=${limit}` : '/sync/tasks/conflicts/pending';
    const res = await api.get<SyncConflict[]>(url);
    if (res.success && res.data) {
      setConflicts(res.data);
      return res.data;
    }
    return [];
  }, []);

  const retryTask = useCallback(async (taskId: string) => {
    const res = await api.post<SyncTask>(`/sync/tasks/${taskId}/retry`);
    return res.success ? res.data : null;
  }, []);

  const rollbackTask = useCallback(async (taskId: string) => {
    const res = await api.post<boolean>(`/sync/tasks/${taskId}/rollback`);
    return res.success;
  }, []);

  const resolveConflict = useCallback(async (
    conflictId: string,
    resolution: 'source' | 'target' | 'custom',
    customValue?: string,
    resolvedBy?: string
  ) => {
    const res = await api.post<SyncConflict>(`/sync/tasks/conflicts/${conflictId}/resolve`, {
      resolution,
      customValue,
      resolvedBy,
    });
    if (res.success && res.data) {
      setConflicts((prev) => prev.map((c) => (c.id === conflictId ? res.data! : c)));
      return res.data;
    }
    return null;
  }, []);

  return {
    tasks,
    logs,
    conflicts,
    loading,
    fetchTasks,
    fetchTask,
    fetchTaskLogs,
    fetchTaskConflicts,
    fetchPendingConflicts,
    retryTask,
    rollbackTask,
    resolveConflict,
  };
}
