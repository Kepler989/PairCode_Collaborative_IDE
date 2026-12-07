import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { nanoid } from 'nanoid';
import type { ServerConfig } from './config.js';
import type { ExecuteRequest, ExecuteResult, SandboxLimitsInfo, SupportedLanguage } from './types.js';

export interface DockerRunSpec {
  containerName: string;
  image: string;
  args: string[];
  limits: SandboxLimitsInfo;
}

const MAX_STDIO_TRUNCATION_NOTICE = '\n... [output truncated at 64 KB limit]\n';

export function buildDockerRunSpec(
  language: SupportedLanguage,
  code: string,
  config: ServerConfig,
  containerName = `paircode-exec-${nanoid(10).toLowerCase().replace(/[^a-z0-9]/g, 'x')}`
): DockerRunSpec {
  const codeBase64 = Buffer.from(code, 'utf8').toString('base64');
  const image = config.sandboxImages[language];

  // C++ compiles into /tmp/main and executes it, requiring exec on the /tmp tmpfs.
  // Python and Node.js do not need exec permission on /tmp.
  const tmpfsSpec =
    language === 'cpp'
      ? '/tmp:rw,exec,nosuid,nodev,size=16m'
      : '/tmp:rw,noexec,nosuid,nodev,size=16m';

  let shellCommand: string;
  switch (language) {
    case 'python':
      shellCommand =
        'printf %s "$CODE_B64" | base64 -d > /tmp/main.py && exec python3 -I -u /tmp/main.py';
      break;
    case 'javascript':
      shellCommand =
        'printf %s "$CODE_B64" | base64 -d > /tmp/main.js && exec node --max-old-space-size=96 /tmp/main.js';
      break;
    case 'cpp':
      shellCommand =
        'printf %s "$CODE_B64" | base64 -d > /tmp/main.cpp && g++ -O1 -std=c++20 -Wall -Wextra /tmp/main.cpp -o /tmp/main && exec /tmp/main';
      break;
  }

  const limits: SandboxLimitsInfo = {
    network: 'none',
    memory: '128m',
    cpus: '0.5',
    pidsLimit: 64,
    readOnlyRootfs: true,
    tmpfs: tmpfsSpec,
    timeoutMs: config.executionTimeoutMs,
  };

  const args: string[] = [
    'run',
    '--rm',
    '-i',
    '--name',
    containerName,
    '--network',
    'none',
    '--memory',
    '128m',
    '--memory-swap',
    '128m',
    '--cpus',
    '0.5',
    '--pids-limit',
    '64',
    '--read-only',
    '--tmpfs',
    tmpfsSpec,
    '--cap-drop',
    'ALL',
    '--security-opt',
    'no-new-privileges:true',
    '--entrypoint',
    '/bin/sh',
    '-e',
    `CODE_B64=${codeBase64}`,
    image,
    '-c',
    shellCommand,
  ];

  return { containerName, image, args, limits };
}

function forceRemoveContainer(containerName: string): Promise<void> {
  return new Promise((resolve) => {
    const killer = spawn('docker', ['rm', '-f', containerName], {
      stdio: 'ignore',
    });
    const guard = setTimeout(() => {
      killer.kill('SIGKILL');
      resolve();
    }, 3000);
    killer.on('close', () => {
      clearTimeout(guard);
      resolve();
    });
    killer.on('error', () => {
      clearTimeout(guard);
      resolve();
    });
  });
}

function killProcessTree(pid: number | undefined): void {
  if (!pid) return;
  try {
    // Negative PID kills the entire detached process group on POSIX systems
    process.kill(-pid, 'SIGKILL');
  } catch {
    try {
      process.kill(pid, 'SIGKILL');
    } catch {
      // Process already exited
    }
  }
}

function checkBinaryAvailable(command: string, args: string[]): Promise<{ ok: boolean; stderr: string }> {
  return new Promise((resolve) => {
    const proc = spawn(command, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    proc.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8');
    });
    const timer = setTimeout(() => {
      proc.kill('SIGKILL');
      resolve({ ok: false, stderr: `${command} check timed out` });
    }, 2500);
    proc.on('close', (code) => {
      clearTimeout(timer);
      resolve({ ok: code === 0, stderr: stderr.trim() });
    });
    proc.on('error', (err) => {
      clearTimeout(timer);
      resolve({ ok: false, stderr: err.message });
    });
  });
}

export interface DockerHealthStatus {
  dockerReachable: boolean;
  executionBackend: 'docker' | 'local';
  images: Record<SupportedLanguage, boolean>;
  error?: string;
}

export async function checkDockerHealth(config: ServerConfig): Promise<DockerHealthStatus> {
  const checkLocalRuntimes = async (): Promise<Record<SupportedLanguage, boolean>> => {
    const [py, js, cpp] = await Promise.all([
      checkBinaryAvailable('python3', ['--version']),
      checkBinaryAvailable(process.execPath, ['--version']),
      checkBinaryAvailable('g++', ['--version']),
    ]);
    return { python: py.ok, javascript: js.ok, cpp: cpp.ok };
  };

  if (config.executionMode === 'local') {
    return {
      dockerReachable: false,
      executionBackend: 'local',
      images: await checkLocalRuntimes(),
    };
  }

  const info = await checkBinaryAvailable('docker', ['info', '--format', '{{.ServerVersion}}']);
  if (!info.ok) {
    if (config.executionMode === 'auto') {
      return {
        dockerReachable: false,
        executionBackend: 'local',
        images: await checkLocalRuntimes(),
        error: info.stderr || 'Docker daemon is not reachable; using isolated local runner',
      };
    }
    return {
      dockerReachable: false,
      executionBackend: 'docker',
      images: { python: false, javascript: false, cpp: false },
      error: info.stderr || 'Docker daemon is not reachable',
    };
  }

  const [py, js, cpp] = await Promise.all([
    checkBinaryAvailable('docker', ['image', 'inspect', config.sandboxImages.python]),
    checkBinaryAvailable('docker', ['image', 'inspect', config.sandboxImages.javascript]),
    checkBinaryAvailable('docker', ['image', 'inspect', config.sandboxImages.cpp]),
  ]);

  return {
    dockerReachable: true,
    executionBackend: 'docker',
    images: {
      python: py.ok,
      javascript: js.ok,
      cpp: cpp.ok,
    },
  };
}

interface ProcessRunOutput {
  stdout: string;
  stderr: string;
  exitCode: number | null;
  timedOut: boolean;
  truncated: boolean;
}

function runBoundedProcess(options: {
  command: string;
  args: string[];
  cwd: string;
  env: NodeJS.ProcessEnv;
  stdin?: string;
  timeoutMs: number;
  maxOutputBytes: number;
}): Promise<ProcessRunOutput> {
  return new Promise((resolve) => {
    const child = spawn(options.command, options.args, {
      cwd: options.cwd,
      env: options.env,
      detached: true,
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    const stdoutChunks: Buffer[] = [];
    const stderrChunks: Buffer[] = [];
    let stdoutBytes = 0;
    let stderrBytes = 0;
    let stdoutTruncated = false;
    let stderrTruncated = false;
    let timedOut = false;
    let settled = false;

    const finish = (exitCode: number | null, extraStderr?: string) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeoutHandle);

      let stdout = Buffer.concat(stdoutChunks).toString('utf8');
      let stderr = Buffer.concat(stderrChunks).toString('utf8');

      if (stdoutTruncated) stdout += MAX_STDIO_TRUNCATION_NOTICE;
      if (stderrTruncated) stderr += MAX_STDIO_TRUNCATION_NOTICE;
      if (extraStderr) {
        stderr = stderr ? `${stderr}\n${extraStderr}` : extraStderr;
      }

      resolve({
        stdout,
        stderr,
        exitCode: timedOut ? 124 : exitCode,
        timedOut,
        truncated: stdoutTruncated || stderrTruncated,
      });
    };

    const timeoutHandle = setTimeout(() => {
      timedOut = true;
      killProcessTree(child.pid);
      finish(
        124,
        `Execution exceeded the ${(options.timeoutMs / 1000).toFixed(1)}s time limit and the process was terminated.`
      );
    }, Math.max(100, options.timeoutMs));

    child.stdout.on('data', (chunk: Buffer) => {
      if (stdoutBytes >= options.maxOutputBytes) {
        stdoutTruncated = true;
        return;
      }
      const remaining = options.maxOutputBytes - stdoutBytes;
      if (chunk.length > remaining) {
        stdoutChunks.push(chunk.subarray(0, remaining));
        stdoutBytes += remaining;
        stdoutTruncated = true;
      } else {
        stdoutChunks.push(chunk);
        stdoutBytes += chunk.length;
      }
    });

    child.stderr.on('data', (chunk: Buffer) => {
      if (stderrBytes >= options.maxOutputBytes) {
        stderrTruncated = true;
        return;
      }
      const remaining = options.maxOutputBytes - stderrBytes;
      if (chunk.length > remaining) {
        stderrChunks.push(chunk.subarray(0, remaining));
        stderrBytes += remaining;
        stderrTruncated = true;
      } else {
        stderrChunks.push(chunk);
        stderrBytes += chunk.length;
      }
    });

    child.on('error', (err) => {
      finish(
        1,
        `Runtime "${options.command}" is not installed on this server (${err.message}).`
      );
    });

    child.on('close', (code) => {
      if (timedOut) return;
      finish(code);
    });

    child.stdin.on('error', () => {
      // Ignore EPIPE on early exit
    });
    child.stdin.end(options.stdin ?? '');
  });
}

export class SandboxConcurrencyError extends Error {
  constructor() {
    super('Execution queue is at capacity. Please wait a moment and try again.');
    this.name = 'SandboxConcurrencyError';
  }
}

export class SandboxRunner {
  private activeExecutions = 0;
  private cachedDockerReachable: { value: boolean; expiresAt: number } | null = null;

  constructor(private readonly config: ServerConfig) {}

  getActiveCount(): number {
    return this.activeExecutions;
  }

  private async isDockerAvailable(): Promise<boolean> {
    if (this.config.executionMode === 'docker') return true;
    if (this.config.executionMode === 'local') return false;

    const now = Date.now();
    if (this.cachedDockerReachable && this.cachedDockerReachable.expiresAt > now) {
      return this.cachedDockerReachable.value;
    }

    const check = await checkBinaryAvailable('docker', ['info', '--format', '{{.ServerVersion}}']);
    this.cachedDockerReachable = { value: check.ok, expiresAt: now + 30_000 };
    return check.ok;
  }

  private async executeLocally(
    req: ExecuteRequest,
    triggeredBy: { name: string; color: string }
  ): Promise<ExecuteResult> {
    const startHr = process.hrtime.bigint();
    const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'paircode-run-'));
    const limits: SandboxLimitsInfo = {
      network: 'host-container',
      memory: '128m',
      cpus: '0.5',
      pidsLimit: 64,
      readOnlyRootfs: false,
      tmpfs: 'ephemeral-tmpdir',
      timeoutMs: this.config.executionTimeoutMs,
    };

    // Strip all server environment variables so secrets/tokens are never exposed to user code
    const safeEnv: NodeJS.ProcessEnv = {
      PATH: process.env.PATH ?? '/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin',
      HOME: workDir,
      TMPDIR: workDir,
      LANG: 'C.UTF-8',
    };

    try {
      let runOutput: ProcessRunOutput;

      if (req.language === 'python') {
        const srcPath = path.join(workDir, 'main.py');
        fs.writeFileSync(srcPath, req.code, 'utf8');
        runOutput = await runBoundedProcess({
          command: 'python3',
          args: ['-I', '-u', srcPath],
          cwd: workDir,
          env: safeEnv,
          stdin: req.stdin,
          timeoutMs: this.config.executionTimeoutMs,
          maxOutputBytes: this.config.maxOutputBytes,
        });
      } else if (req.language === 'javascript') {
        const srcPath = path.join(workDir, 'main.js');
        fs.writeFileSync(srcPath, req.code, 'utf8');
        runOutput = await runBoundedProcess({
          command: process.execPath,
          args: ['--max-old-space-size=96', srcPath],
          cwd: workDir,
          env: safeEnv,
          stdin: req.stdin,
          timeoutMs: this.config.executionTimeoutMs,
          maxOutputBytes: this.config.maxOutputBytes,
        });
      } else {
        const srcPath = path.join(workDir, 'main.cpp');
        const binPath = path.join(workDir, 'main');
        fs.writeFileSync(srcPath, req.code, 'utf8');

        const compileRes = await runBoundedProcess({
          command: 'g++',
          args: ['-O0', '-std=c++20', '-Wall', '-Wextra', srcPath, '-o', binPath],
          cwd: workDir,
          env: safeEnv,
          timeoutMs: Math.max(this.config.executionTimeoutMs, 15_000),
          maxOutputBytes: this.config.maxOutputBytes,
        });

        if (compileRes.timedOut || compileRes.exitCode !== 0) {
          runOutput = compileRes;
        } else {
          const execRes = await runBoundedProcess({
            command: binPath,
            args: [],
            cwd: workDir,
            env: safeEnv,
            stdin: req.stdin,
            timeoutMs: this.config.executionTimeoutMs,
            maxOutputBytes: this.config.maxOutputBytes,
          });
          // Preserve compiler warnings alongside runtime stderr if present
          const combinedStderr = [compileRes.stderr, execRes.stderr].filter(Boolean).join('\n');
          runOutput = {
            ...execRes,
            stderr: combinedStderr,
            truncated: compileRes.truncated || execRes.truncated,
          };
        }
      }

      const elapsedMs = Number((process.hrtime.bigint() - startHr) / 1_000_000n);
      return {
        id: nanoid(12),
        language: req.language,
        stdout: runOutput.stdout,
        stderr: runOutput.stderr,
        exitCode: runOutput.exitCode,
        executionTimeMs: elapsedMs,
        timedOut: runOutput.timedOut,
        truncated: runOutput.truncated,
        timestamp: Date.now(),
        triggeredBy,
        limits,
      };
    } finally {
      try {
        fs.rmSync(workDir, { recursive: true, force: true });
      } catch {
        // Ignore cleanup race
      }
    }
  }

  async execute(req: ExecuteRequest): Promise<ExecuteResult> {
    if (this.activeExecutions >= this.config.maxConcurrentExecutions) {
      throw new SandboxConcurrencyError();
    }

    this.activeExecutions += 1;
    const triggeredBy = req.triggeredBy ?? { name: 'Anonymous', color: '#0078D4' };

    try {
      const useDocker = await this.isDockerAvailable();
      if (!useDocker) {
        return await this.executeLocally(req, triggeredBy);
      }

      const spec = buildDockerRunSpec(req.language, req.code, this.config);
      const startHr = process.hrtime.bigint();

      return await new Promise<ExecuteResult>((resolve) => {
        const child = spawn('docker', spec.args, {
          stdio: ['pipe', 'pipe', 'pipe'],
        });

        const stdoutChunks: Buffer[] = [];
        const stderrChunks: Buffer[] = [];
        let stdoutBytes = 0;
        let stderrBytes = 0;
        let stdoutTruncated = false;
        let stderrTruncated = false;
        let timedOut = false;
        let settled = false;

        const finish = (exitCode: number | null, extraStderr?: string) => {
          if (settled) return;
          settled = true;
          clearTimeout(timeoutHandle);

          const elapsedMs = Number((process.hrtime.bigint() - startHr) / 1_000_000n);
          let stdout = Buffer.concat(stdoutChunks).toString('utf8');
          let stderr = Buffer.concat(stderrChunks).toString('utf8');

          if (stdoutTruncated) {
            stdout += MAX_STDIO_TRUNCATION_NOTICE;
          }
          if (stderrTruncated) {
            stderr += MAX_STDIO_TRUNCATION_NOTICE;
          }
          if (extraStderr) {
            stderr = stderr ? `${stderr}\n${extraStderr}` : extraStderr;
          }

          if (
            !timedOut &&
            exitCode === 125 &&
            stderr.includes('Unable to find image')
          ) {
            stderr +=
              '\nHint: Sandbox image is not built locally yet. Run `./sandboxes/build.sh` from the repository root.';
          }

          resolve({
            id: nanoid(12),
            language: req.language,
            stdout,
            stderr,
            exitCode: timedOut ? 124 : exitCode,
            executionTimeMs: elapsedMs,
            timedOut,
            truncated: stdoutTruncated || stderrTruncated,
            timestamp: Date.now(),
            triggeredBy,
            limits: spec.limits,
          });
        };

        const timeoutHandle = setTimeout(() => {
          timedOut = true;
          child.kill('SIGKILL');
          void forceRemoveContainer(spec.containerName).finally(() => {
            finish(
              124,
              `Execution exceeded the ${this.config.executionTimeoutMs / 1000}s time limit and the container was terminated.`
            );
          });
        }, this.config.executionTimeoutMs);

        child.stdout.on('data', (chunk: Buffer) => {
          if (stdoutBytes >= this.config.maxOutputBytes) {
            stdoutTruncated = true;
            return;
          }
          const remaining = this.config.maxOutputBytes - stdoutBytes;
          if (chunk.length > remaining) {
            stdoutChunks.push(chunk.subarray(0, remaining));
            stdoutBytes += remaining;
            stdoutTruncated = true;
          } else {
            stdoutChunks.push(chunk);
            stdoutBytes += chunk.length;
          }
        });

        child.stderr.on('data', (chunk: Buffer) => {
          if (stderrBytes >= this.config.maxOutputBytes) {
            stderrTruncated = true;
            return;
          }
          const remaining = this.config.maxOutputBytes - stderrBytes;
          if (chunk.length > remaining) {
            stderrChunks.push(chunk.subarray(0, remaining));
            stderrBytes += remaining;
            stderrTruncated = true;
          } else {
            stderrChunks.push(chunk);
            stderrBytes += chunk.length;
          }
        });

        child.on('error', (err) => {
          finish(1, `Failed to start Docker sandbox: ${err.message}`);
        });

        child.on('close', (code) => {
          if (timedOut) return;
          finish(code);
        });

        child.stdin.on('error', () => {
          // Ignore EPIPE on early container exit
        });
        child.stdin.end(req.stdin ?? '');
      });
    } finally {
      this.activeExecutions -= 1;
    }
  }
}
