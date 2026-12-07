import type { ExecutionResult, HealthSnapshot, SupportedLanguage, UserProfile } from './types';

function resolveApiBase(): string {
  const envUrl = import.meta.env.VITE_API_URL as string | undefined;
  if (envUrl && envUrl.trim().length > 0) {
    return envUrl.trim().replace(/\/+$/, '');
  }
  return '';
}

function toWsUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  const normalized = trimmed
    .replace(/^https:\/\//i, 'wss://')
    .replace(/^http:\/\//i, 'ws://');
  return normalized.endsWith('/ws') ? normalized : `${normalized}/ws`;
}

export function resolveWsBase(): string {
  const envWs = import.meta.env.VITE_WS_URL as string | undefined;
  if (envWs && envWs.trim().length > 0) {
    return toWsUrl(envWs);
  }
  const apiBase = resolveApiBase();
  if (apiBase) {
    return toWsUrl(apiBase);
  }
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws`;
}

export async function createRoom(language: SupportedLanguage = 'python'): Promise<{
  roomId: string;
  language: SupportedLanguage;
}> {
  let res: Response;
  try {
    res = await fetch(`${resolveApiBase()}/api/rooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ language }),
    });
  } catch {
    throw new Error(
      'Cannot reach the PairCode backend. Check VITE_API_URL and CORS_ORIGIN configuration.'
    );
  }

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error ?? `Failed to create room (HTTP ${res.status})`);
  }

  return res.json();
}

export async function executeCode(params: {
  roomId: string;
  language: SupportedLanguage;
  code: string;
  stdin: string;
  triggeredBy: UserProfile;
}): Promise<ExecutionResult> {
  let res: Response;
  try {
    res = await fetch(`${resolveApiBase()}/api/execute`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
  } catch {
    throw new Error(
      'Cannot reach the execution server. Verify the backend is online and CORS allows this origin.'
    );
  }

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error ?? `Execution request failed (HTTP ${res.status})`);
  }

  return res.json();
}

export async function fetchHealth(): Promise<HealthSnapshot | null> {
  try {
    const res = await fetch(`${resolveApiBase()}/api/health`);
    if (!res.ok) return null;
    return res.json();
  } catch {
    return null;
  }
}
