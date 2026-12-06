import { spawn } from 'node:child_process';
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

export interface DockerHealthStatus {
  dockerReachable: boolean;
  images: Record<SupportedLanguage, boolean>;
  error?: string;
}

export async function checkDockerHealth(config: ServerConfig): Promise<DockerHealthStatus> {
  const runCheck = (args: string[]): Promise<{ ok: boolean; stderr: string }> =>
    new Promise((resolve) => {
      const proc = spawn('docker', args, { stdio: ['ignore', 'ignore', 'pipe'] });
      let stderr = '';
      proc.stderr.on('data', (chunk: Buffer) => {
        stderr += chunk.toString('utf8');
      });
      const timer = setTimeout(() => {
        proc.kill('SIGKILL');
        resolve({ ok: false, stderr: 'Docker check timed out' });
      }, 3000);
      proc.on('close', (code) => {
        clearTimeout(timer);
        resolve({ ok: code === 0, stderr: stderr.trim() });
      });
      proc.on('error', (err) => {
        clearTimeout(timer);
        resolve({ ok: false, stderr: err.message });
      });
    });

  const info = await runCheck(['info', '--format', '{{.ServerVersion}}']);
  if (!info.ok) {
    return {
      dockerReachable: false,
      images: { python: false, javascript: false, cpp: false },
      error: info.stderr || 'Docker daemon is not reachable',
    };
  }

  const [py, js, cpp] = await Promise.all([
    runCheck(['image', 'inspect', config.sandboxImages.python]),
    runCheck(['image', 'inspect', config.sandboxImages.javascript]),
    runCheck(['image', 'inspect', config.sandboxImages.cpp]),
  ]);

  return {
    dockerReachable: true,
    images: {
      python: py.ok,
      javascript: js.ok,
      cpp: cpp.ok,
    },
  };
}

export class SandboxConcurrencyError extends Error {
  constructor() {
    super('Execution queue is at capacity. Please wait a moment and try again.');
    this.name = 'SandboxConcurrencyError';
  }
}

export class SandboxRunner {
  private activeExecutions = 0;

  constructor(private readonly config: ServerConfig) {}

  getActiveCount(): number {
    return this.activeExecutions;
  }

  async execute(req: ExecuteRequest): Promise<ExecuteResult> {
    if (this.activeExecutions >= this.config.maxConcurrentExecutions) {
      throw new SandboxConcurrencyError();
    }

    this.activeExecutions += 1;
    const spec = buildDockerRunSpec(req.language, req.code, this.config);
    const startHr = process.hrtime.bigint();
    const triggeredBy = req.triggeredBy ?? { name: 'Anonymous', color: '#0078D4' };

    try {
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

          // Helpful hint if local sandbox image has not been built yet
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

        // Prevent unhandled EPIPE if container exits before reading stdin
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
