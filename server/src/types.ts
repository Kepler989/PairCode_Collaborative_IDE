export type SupportedLanguage = 'python' | 'javascript' | 'cpp';

export interface ExecuteRequest {
  roomId?: string;
  language: SupportedLanguage;
  code: string;
  stdin?: string;
  triggeredBy?: {
    name: string;
    color: string;
  };
}

export interface ExecuteResult {
  id: string;
  language: SupportedLanguage;
  stdout: string;
  stderr: string;
  exitCode: number | null;
  executionTimeMs: number;
  timedOut: boolean;
  truncated: boolean;
  timestamp: number;
  triggeredBy: {
    name: string;
    color: string;
  };
  limits: SandboxLimitsInfo;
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

export interface LanguageSpec {
  id: SupportedLanguage;
  label: string;
  shortLabel: string;
  fileName: string;
  monacoLanguage: string;
  runtimeVersion: string;
  defaultCode: string;
  defaultStdin: string;
}

export interface RoomInfo {
  roomId: string;
  language: SupportedLanguage;
  activeUsers: number;
  hasSnapshot: boolean;
  createdAt: number;
}
