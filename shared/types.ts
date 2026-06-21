export interface ConfigItem {
  key: string;
  value: string;
  description: string;
  encrypted: boolean;
  iv?: string;
  tag?: string;
  updatedAt: string;
  updatedBy: string;
}

export interface Environment {
  name: string;
  configs: ConfigItem[];
}

export interface Project {
  id: string;
  name: string;
  description: string;
  createdAt: string;
  updatedAt: string;
  environments: Environment[];
}

export interface LogEntry {
  id: string;
  timestamp: string;
  type: 'pull' | 'change' | 'encrypt' | 'decrypt' | 'client_register' | 'notify';
  clientIp: string;
  clientName: string;
  project: string;
  environment: string;
  detail: string;
}

export interface ClientInfo {
  id: string;
  name: string;
  ip: string;
  token: string;
  lastHeartbeat: string;
  online: boolean;
}

export interface ConfigData {
  encryptionKey: string;
  projects: Project[];
}

export interface LogsData {
  logs: LogEntry[];
}

export interface ClientsData {
  clients: ClientInfo[];
}

export interface PullResponse {
  configs: Record<string, string>;
  version: string;
  pulledAt: string;
}

export type LogType = LogEntry['type'];

export type SyncDirection = 'one-way' | 'two-way';
export type ConflictResolution = 'latest' | 'source' | 'target' | 'manual';
export type SyncStatus = 'pending' | 'running' | 'success' | 'failed' | 'conflict' | 'rollback' | 'cancelled';
export type FilterMode = 'include' | 'exclude';

export interface SyncFilterRule {
  mode: FilterMode;
  patterns: string[];
}

export interface SyncRule {
  id: string;
  name: string;
  description: string;
  projectId: string;
  sourceEnv: string;
  targetEnv: string;
  direction: SyncDirection;
  enabled: boolean;
  autoSync: boolean;
  filter: SyncFilterRule;
  conflictResolution: ConflictResolution;
  retryCount: number;
  retryInterval: number;
  createdAt: string;
  updatedAt: string;
  lastSyncAt?: string;
  lastSyncStatus?: SyncStatus;
}

export interface SyncConflict {
  id: string;
  taskId: string;
  ruleId: string;
  key: string;
  sourceValue: string;
  targetValue: string;
  sourceUpdatedAt: string;
  targetUpdatedAt: string;
  resolution: ConflictResolution;
  resolved: boolean;
  resolvedAt?: string;
  resolvedBy?: string;
  finalValue?: string;
}

export interface SyncSnapshot {
  projectId: string;
  envName: string;
  configs: ConfigItem[];
  snapshotAt: string;
}

export interface SyncTask {
  id: string;
  ruleId: string;
  triggeredBy: 'manual' | 'auto' | 'retry';
  status: SyncStatus;
  direction: SyncDirection;
  totalItems: number;
  syncedItems: number;
  conflictItems: number;
  failedItems: number;
  startAt: string;
  endAt?: string;
  sourceSnapshot?: SyncSnapshot;
  targetSnapshot?: SyncSnapshot;
  rollbackSnapshot?: SyncSnapshot;
  errorMessage?: string;
  retryAttempt: number;
}

export interface SyncLogEntry {
  id: string;
  taskId: string;
  ruleId: string;
  timestamp: string;
  level: 'info' | 'warn' | 'error' | 'success';
  key?: string;
  action?: 'create' | 'update' | 'delete' | 'skip' | 'conflict' | 'rollback';
  message: string;
  detail?: string;
}

export interface SyncRulesData {
  rules: SyncRule[];
}

export interface SyncTasksData {
  tasks: SyncTask[];
  logs: SyncLogEntry[];
  conflicts: SyncConflict[];
}
