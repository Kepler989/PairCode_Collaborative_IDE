export type SupportedLanguage = 'python' | 'javascript' | 'cpp';

export type ConnectionStatus = 'connected' | 'reconnecting' | 'offline';

export type SplitDirection = 'horizontal' | 'vertical';

export type SidebarView = 'explorer' | 'collaborators' | 'sandbox' | null;

export interface UserProfile {
  name: string;
  color: string;
}

export interface Collaborator {
  clientId: number;
  name: string;
  color: string;
  isLocal: boolean;
  cursor?: {
    lineNumber: number;
    column: number;
  };
}

export interface RunningState {
  name: string;
  color: string;
  startedAt: number;
}

export interface SandboxLimitsInfo {
  network: string;
  memory: string;
  cpus: string;
  pidsLimit: number;
  readOnlyRootfs: boolean;
  tmpfs: string;
  timeoutMs: number;
}

export interface ExecutionResult {
  id: string;
  language: SupportedLanguage;
  stdout: string;
  stderr: string;
  exitCode: number | null;
  executionTimeMs: number;
  timedOut: boolean;
  truncated: boolean;
  timestamp: number;
  triggeredBy: UserProfile;
  limits: SandboxLimitsInfo;
}

export interface LanguageOption {
  id: SupportedLanguage;
  label: string;
  shortLabel: string;
  badgeColor: string;
  fileName: string;
  monacoLanguage: string;
  runtimeVersion: string;
  defaultCode: string;
  defaultStdin: string;
}

export interface SnippetPreset {
  id: string;
  title: string;
  description: string;
  stdin: string;
  code: Record<SupportedLanguage, string>;
}

export interface HealthSnapshot {
  status: string;
  persistence: 'sqlite' | 'file';
  activeRooms: number;
  activeConnections: number;
  activeExecutions: number;
  docker: {
    dockerReachable: boolean;
    executionBackend?: 'docker' | 'local';
    images: Record<SupportedLanguage, boolean>;
    error?: string;
  };
}
