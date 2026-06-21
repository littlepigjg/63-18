import { useState, useCallback } from 'react';
import { api } from '@/utils/api';
import type { SyncRule, SyncDirection, ConflictResolution, SyncFilterRule } from '../../shared/types';

export function useSyncRules() {
  const [rules, setRules] = useState<SyncRule[]>([]);
  const [loading, setLoading] = useState(false);

  const fetchRules = useCallback(async (projectId?: string) => {
    setLoading(true);
    const url = projectId ? `/sync/rules?projectId=${encodeURIComponent(projectId)}` : '/sync/rules';
    const res = await api.get<SyncRule[]>(url);
    if (res.success && res.data) {
      setRules(res.data);
    }
    setLoading(false);
  }, []);

  const createRule = useCallback(async (params: {
    name: string;
    description?: string;
    projectId: string;
    sourceEnv: string;
    targetEnv: string;
    direction: SyncDirection;
    enabled?: boolean;
    autoSync?: boolean;
    filter?: SyncFilterRule;
    conflictResolution?: ConflictResolution;
    retryCount?: number;
    retryInterval?: number;
  }) => {
    const res = await api.post<SyncRule>('/sync/rules', params);
    if (res.success && res.data) {
      setRules((prev) => [...prev, res.data!]);
      return res.data;
    }
    return null;
  }, []);

  const updateRule = useCallback(async (ruleId: string, updates: Partial<SyncRule>) => {
    const res = await api.put<SyncRule>(`/sync/rules/${ruleId}`, updates);
    if (res.success && res.data) {
      setRules((prev) => prev.map((r) => (r.id === ruleId ? res.data! : r)));
      return res.data;
    }
    return null;
  }, []);

  const deleteRule = useCallback(async (ruleId: string) => {
    const res = await api.delete<void>(`/sync/rules/${ruleId}`);
    if (res.success) {
      setRules((prev) => prev.filter((r) => r.id !== ruleId));
      return true;
    }
    return false;
  }, []);

  const triggerSync = useCallback(async (ruleId: string) => {
    const res = await api.post<SyncRule>(`/sync/rules/${ruleId}/sync`);
    return res.success ? res.data : null;
  }, []);

  return {
    rules,
    loading,
    fetchRules,
    createRule,
    updateRule,
    deleteRule,
    triggerSync,
  };
}
