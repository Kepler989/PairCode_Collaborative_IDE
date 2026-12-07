import path from 'node:path';

export type ExecutionMode = 'auto' | 'docker' | 'local';

export interface ServerConfig {
  port: number;
  host: string;
  corsOrigin: string;
  snapshotDir: string;
  executionMode: ExecutionMode;
  executionTimeoutMs: number;
  maxConcurrentExecutions: number;
  maxCodeBytes: number;
  maxStdinBytes: number;
  maxOutputBytes: number;
  roomIdleUnloadMs: number;
  sandboxImages: {
    python: string;
    javascript: string;
    cpp: string;
  };
}

function parseIntEnv(value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function parseExecutionMode(value: string | undefined): ExecutionMode {
  if (value === 'docker' || value === 'local' || value === 'auto') {
    return value;
  }
  return 'auto';
}

export function loadConfig(): ServerConfig {
  return {
    port: parseIntEnv(process.env.PORT, 4000),
    host: process.env.HOST ?? '0.0.0.0',
    corsOrigin: process.env.CORS_ORIGIN ?? '*',
    snapshotDir: path.resolve(process.env.SNAPSHOT_DIR ?? path.join(process.cwd(), 'data')),
    executionMode: parseExecutionMode(process.env.EXECUTION_MODE),
    executionTimeoutMs: parseIntEnv(process.env.EXECUTION_TIMEOUT_MS, 5000),
    maxConcurrentExecutions: parseIntEnv(process.env.MAX_CONCURRENT_EXECUTIONS, 8),
    maxCodeBytes: parseIntEnv(process.env.MAX_CODE_BYTES, 64 * 1024),
    maxStdinBytes: parseIntEnv(process.env.MAX_STDIN_BYTES, 64 * 1024),
    maxOutputBytes: parseIntEnv(process.env.MAX_OUTPUT_BYTES, 64 * 1024),
    roomIdleUnloadMs: parseIntEnv(process.env.ROOM_IDLE_UNLOAD_MS, 5 * 60 * 1000),
    sandboxImages: {
      python: process.env.SANDBOX_PYTHON_IMAGE ?? 'paircode-sandbox-python:latest',
      javascript: process.env.SANDBOX_NODE_IMAGE ?? 'paircode-sandbox-node:latest',
      cpp: process.env.SANDBOX_CPP_IMAGE ?? 'paircode-sandbox-cpp:latest',
    },
  };
}
