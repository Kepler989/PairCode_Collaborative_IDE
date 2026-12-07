import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import * as Y from 'yjs';
import * as syncProtocol from 'y-protocols/sync';
import * as encoding from 'lib0/encoding';
import * as decoding from 'lib0/decoding';
import { buildApp, type AppInstance } from './server.js';
import { loadConfig } from './config.js';
import { buildDockerRunSpec, SandboxRunner } from './sandboxRunner.js';
import type { ExecuteRequest, ExecuteResult } from './types.js';

function createTempDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'paircode-test-'));
}

class MockSandboxRunner extends SandboxRunner {
  async execute(req: ExecuteRequest): Promise<ExecuteResult> {
    return {
      id: 'exec-test-1',
      language: req.language,
      stdout: `echo:${req.stdin ?? ''}|len:${req.code.length}\n`,
      stderr: '',
      exitCode: 0,
      executionTimeMs: 12,
      timedOut: false,
      truncated: false,
      timestamp: Date.now(),
      triggeredBy: req.triggeredBy ?? { name: 'Tester', color: '#4EC9B0' },
      limits: {
        network: 'none',
        memory: '128m',
        cpus: '0.5',
        pidsLimit: 64,
        readOnlyRootfs: true,
        tmpfs: '/tmp:rw,noexec,nosuid,nodev,size=16m',
        timeoutMs: 5000,
      },
    };
  }
}

function connectYjsClient(wsUrl: string): Promise<{ doc: Y.Doc; ws: WebSocket; waitSynced: () => Promise<void> }> {
  return new Promise((resolve, reject) => {
    const doc = new Y.Doc();
    const ws = new WebSocket(wsUrl);
    ws.binaryType = 'arraybuffer';

    let syncedResolve: (() => void) | null = null;
    const syncedPromise = new Promise<void>((r) => {
      syncedResolve = r;
    });

    doc.on('update', (update: Uint8Array, origin: unknown) => {
      if (origin === 'remote') return;
      if (ws.readyState === WebSocket.OPEN) {
        const encoder = encoding.createEncoder();
        encoding.writeVarUint(encoder, 0);
        syncProtocol.writeUpdate(encoder, update);
        ws.send(encoding.toUint8Array(encoder));
      }
    });

    ws.on('message', (raw: ArrayBuffer) => {
      const decoder = decoding.createDecoder(new Uint8Array(raw));
      const msgType = decoding.readVarUint(decoder);
      if (msgType === 0) {
        const encoder = encoding.createEncoder();
        encoding.writeVarUint(encoder, 0);
        const syncType = syncProtocol.readSyncMessage(decoder, encoder, doc, 'remote');
        if (encoding.length(encoder) > 1) {
          ws.send(encoding.toUint8Array(encoder));
        }
        if (syncType === syncProtocol.messageYjsSyncStep2 && syncedResolve) {
          syncedResolve();
          syncedResolve = null;
        }
      }
    });

    ws.on('open', () => {
      const encoder = encoding.createEncoder();
      encoding.writeVarUint(encoder, 0);
      syncProtocol.writeSyncStep1(encoder, doc);
      ws.send(encoding.toUint8Array(encoder));
      resolve({ doc, ws, waitSynced: () => syncedPromise });
    });

    ws.on('error', reject);
  });
}

describe('PairCode Server', () => {
  const apps: AppInstance[] = [];
  const tempDirs: string[] = [];

  afterEach(async () => {
    while (apps.length > 0) {
      const app = apps.pop()!;
      await app.close();
    }
    while (tempDirs.length > 0) {
      fs.rmSync(tempDirs.pop()!, { recursive: true, force: true });
    }
  });

  it('builds strict hardened Docker CLI arguments for Python, Node.js, and C++', () => {
    const config = loadConfig();

    for (const lang of ['python', 'javascript', 'cpp'] as const) {
      const spec = buildDockerRunSpec(lang, 'print(1)', config, 'paircode-test-ctr');
      expect(spec.args).toContain('--rm');
      expect(spec.args).toContain('--network');
      expect(spec.args[spec.args.indexOf('--network') + 1]).toBe('none');
      expect(spec.args[spec.args.indexOf('--memory') + 1]).toBe('128m');
      expect(spec.args[spec.args.indexOf('--memory-swap') + 1]).toBe('128m');
      expect(spec.args[spec.args.indexOf('--cpus') + 1]).toBe('0.5');
      expect(spec.args[spec.args.indexOf('--pids-limit') + 1]).toBe('64');
      expect(spec.args).toContain('--read-only');
      expect(spec.args).toContain('--tmpfs');
      expect(spec.args).toContain('--cap-drop');
      expect(spec.args).toContain('ALL');
      expect(spec.args).toContain('no-new-privileges:true');

      const tmpfsVal = spec.args[spec.args.indexOf('--tmpfs') + 1];
      if (lang === 'cpp') {
        expect(tmpfsVal).toContain('exec');
      } else {
        expect(tmpfsVal).toContain('noexec');
      }
    }
  });

  it('syncs CRDT edits between two peers, persists snapshots, and broadcasts execution output', async () => {
    const snapshotDir = createTempDir();
    tempDirs.push(snapshotDir);
    const config = { ...loadConfig(), snapshotDir, port: 0 };

    const app = await buildApp(config, {
      sandboxRunner: new MockSandboxRunner(config),
    });
    apps.push(app);

    const address = await app.fastify.listen({ port: 0, host: '127.0.0.1' });
    const port = new URL(address).port;

    // 1. Create room
    const createRes = await app.fastify.inject({
      method: 'POST',
      url: '/api/rooms',
      payload: { language: 'python' },
    });
    expect(createRes.statusCode).toBe(201);
    const created = createRes.json() as { roomId: string; language: string };
    expect(created.language).toBe('python');

    // 2. Connect two Yjs clients over WebSocket
    const wsUrl = `ws://127.0.0.1:${port}/ws/${created.roomId}`;
    const c1 = await connectYjsClient(wsUrl);
    const c2 = await connectYjsClient(wsUrl);
    await Promise.all([c1.waitSynced(), c2.waitSynced()]);

    expect(c1.doc.getText('monaco').toString()).toContain('fibonacci_sequence');
    expect(c2.doc.getText('monaco').toString()).toContain('fibonacci_sequence');

    // 3. Edit from client 1 -> verify client 2 converges
    c1.doc.getText('monaco').insert(0, '# paired edit\n');
    await new Promise((r) => setTimeout(r, 80));
    expect(c2.doc.getText('monaco').toString().startsWith('# paired edit\n')).toBe(true);

    // 4. Execute code -> verify HTTP response AND CRDT broadcast to both clients
    const execRes = await app.fastify.inject({
      method: 'POST',
      url: '/api/execute',
      payload: {
        roomId: created.roomId,
        language: 'python',
        code: c1.doc.getText('monaco').toString(),
        stdin: '42',
        triggeredBy: { name: 'Ada', color: '#4EC9B0' },
      },
    });
    expect(execRes.statusCode).toBe(200);
    const execBody = execRes.json() as ExecuteResult;
    expect(execBody.exitCode).toBe(0);
    expect(execBody.timedOut).toBe(false);
    expect(execBody.stdout).toContain('echo:42');

    await new Promise((r) => setTimeout(r, 80));
    const broadcastsOnC2 = c2.doc.getArray<ExecuteResult>('executions').toArray();
    expect(broadcastsOnC2.length).toBe(1);
    expect(broadcastsOnC2[0].stdout).toContain('echo:42');
    expect(broadcastsOnC2[0].triggeredBy.name).toBe('Ada');

    c1.ws.close();
    c2.ws.close();
  });

  it('serves root status probe and validates wildcard/trailing-slash CORS origins', async () => {
    const snapshotDir = createTempDir();
    tempDirs.push(snapshotDir);
    const config = {
      ...loadConfig(),
      snapshotDir,
      corsOrigin: 'https://paircode.vercel.app/, https://*.vercel.app',
    };

    const app = await buildApp(config, {
      sandboxRunner: new MockSandboxRunner(config),
    });
    apps.push(app);

    const rootRes = await app.fastify.inject({ method: 'GET', url: '/' });
    expect(rootRes.statusCode).toBe(200);
    expect(rootRes.json()).toMatchObject({ service: 'paircode-server', status: 'ok' });

    const allowedRes = await app.fastify.inject({
      method: 'GET',
      url: '/api/languages',
      headers: { origin: 'https://paircode-git-main.vercel.app' },
    });
    expect(allowedRes.statusCode).toBe(200);
    expect(allowedRes.headers['access-control-allow-origin']).toBe(
      'https://paircode-git-main.vercel.app'
    );

    const blockedRes = await app.fastify.inject({
      method: 'GET',
      url: '/api/languages',
      headers: { origin: 'https://evil.example.com' },
    });
    expect(blockedRes.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('executes code with stdin and enforces hard timeout in local fallback mode', async () => {
    const config = { ...loadConfig(), executionMode: 'local' as const, executionTimeoutMs: 600 };
    const runner = new SandboxRunner(config);

    const jsRes = await runner.execute({
      language: 'javascript',
      code: "const fs = require('node:fs'); const x = fs.readFileSync(0, 'utf8').trim(); console.log('hi ' + x);",
      stdin: 'PairCode',
    });
    expect(jsRes.exitCode).toBe(0);
    expect(jsRes.timedOut).toBe(false);
    expect(jsRes.stdout.trim()).toBe('hi PairCode');

    const timeoutRes = await runner.execute({
      language: 'javascript',
      code: 'while (true) {}',
      stdin: '',
    });
    expect(timeoutRes.timedOut).toBe(true);
    expect(timeoutRes.exitCode).toBe(124);
  });
});
