import Fastify, { type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import { WebSocketServer } from 'ws';
import { customAlphabet } from 'nanoid';
import { z } from 'zod';
import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import type { ServerConfig } from './config.js';
import { createSnapshotStore, type SnapshotStore } from './persistence.js';
import { YjsRoomManager } from './yjsServer.js';
import {
  SandboxConcurrencyError,
  SandboxRunner,
  checkDockerHealth,
} from './sandboxRunner.js';
import { LANGUAGE_SPECS, SUPPORTED_LANGUAGES } from './templates.js';

const generateRoomSegment = customAlphabet('abcdefghjkmnpqrstuvwxyz23456789', 4);

function createRoomId(): string {
  return `${generateRoomSegment()}-${generateRoomSegment()}`;
}

const roomIdPattern = /^[a-zA-Z0-9_-]{3,48}$/;

const createRoomSchema = z.object({
  language: z.enum(['python', 'javascript', 'cpp']).optional().default('python'),
});

const executeSchema = z.object({
  roomId: z.string().regex(roomIdPattern).optional(),
  language: z.enum(['python', 'javascript', 'cpp']),
  code: z.string(),
  stdin: z.string().optional().default(''),
  triggeredBy: z
    .object({
      name: z.string().min(1).max(40),
      color: z.string().min(4).max(20),
    })
    .optional(),
});

export interface AppInstance {
  fastify: FastifyInstance;
  roomManager: YjsRoomManager;
  sandboxRunner: SandboxRunner;
  snapshotStore: SnapshotStore;
  close(): Promise<void>;
}

function buildCorsOriginValidator(corsOrigin: string) {
  if (corsOrigin.trim() === '*') {
    return true;
  }

  const patterns = corsOrigin
    .split(',')
    .map((entry) => entry.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  return (origin: string | undefined, cb: (err: Error | null, allow: boolean) => void) => {
    if (!origin) {
      cb(null, true);
      return;
    }
    const normalized = origin.replace(/\/+$/, '');
    const allowed = patterns.some((pattern) => {
      if (pattern === '*') return true;
      if (pattern.includes('*')) {
        const escaped = pattern
          .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
          .replace(/\*/g, '[^/]+');
        return new RegExp(`^${escaped}$`, 'i').test(normalized);
      }
      return normalized.toLowerCase() === pattern.toLowerCase();
    });
    cb(null, allowed);
  };
}

export async function buildApp(
  config: ServerConfig,
  overrides?: {
    sandboxRunner?: SandboxRunner;
    snapshotStore?: SnapshotStore;
  }
): Promise<AppInstance> {
  const fastify = Fastify({
    logger: process.env.NODE_ENV !== 'test',
    bodyLimit: Math.max(256 * 1024, config.maxCodeBytes + config.maxStdinBytes + 32 * 1024),
  });

  await fastify.register(cors, {
    origin: buildCorsOriginValidator(config.corsOrigin),
    methods: ['GET', 'POST', 'OPTIONS'],
  });

  const snapshotStore = overrides?.snapshotStore ?? (await createSnapshotStore(config.snapshotDir));
  const roomManager = new YjsRoomManager(snapshotStore, config.roomIdleUnloadMs);
  const sandboxRunner = overrides?.sandboxRunner ?? new SandboxRunner(config);

  // Root status endpoint (useful for hosting platform health probes)
  fastify.get('/', async () => ({
    service: 'paircode-server',
    status: 'ok',
    health: '/api/health',
    websocket: '/ws/:roomId',
  }));

  // REST API routes
  fastify.get('/api/health', async () => {
    const docker = await checkDockerHealth(config);
    return {
      status: 'ok',
      persistence: snapshotStore.backend,
      ...roomManager.getStats(),
      activeExecutions: sandboxRunner.getActiveCount(),
      docker,
      timestamp: Date.now(),
    };
  });

  fastify.get('/api/languages', async () => {
    return {
      languages: SUPPORTED_LANGUAGES.map((id) => LANGUAGE_SPECS[id]),
      limits: {
        network: 'none',
        memory: '128m',
        memorySwap: '128m',
        cpus: '0.5',
        pidsLimit: 64,
        readOnlyRootfs: true,
        timeoutMs: config.executionTimeoutMs,
      },
    };
  });

  fastify.post('/api/rooms', async (request, reply) => {
    const parsed = createRoomSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.status(400).send({
        error: 'Invalid room configuration',
        details: parsed.error.flatten(),
      });
    }

    const roomId = createRoomId();
    const room = roomManager.getOrCreateRoom(roomId, parsed.data.language);
    return reply.status(201).send(room.getInfo());
  });

  fastify.get<{ Params: { roomId: string } }>('/api/rooms/:roomId', async (request, reply) => {
    const { roomId } = request.params;
    if (!roomIdPattern.test(roomId)) {
      return reply.status(400).send({ error: 'Invalid room ID format' });
    }
    const info = roomManager.getRoomInfo(roomId);
    if (!info) {
      return reply.status(404).send({ error: 'Room not found', roomId });
    }
    return reply.send(info);
  });

  fastify.post('/api/execute', async (request, reply) => {
    const parsed = executeSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({
        error: 'Invalid execution payload',
        details: parsed.error.flatten(),
      });
    }

    const payload = parsed.data;
    if (Buffer.byteLength(payload.code, 'utf8') > config.maxCodeBytes) {
      return reply.status(413).send({
        error: `Code exceeds maximum allowed size (${config.maxCodeBytes} bytes).`,
      });
    }
    if (Buffer.byteLength(payload.stdin, 'utf8') > config.maxStdinBytes) {
      return reply.status(413).send({
        error: `Standard input exceeds maximum allowed size (${config.maxStdinBytes} bytes).`,
      });
    }

    const actor = payload.triggeredBy ?? { name: 'Collaborator', color: '#0078D4' };
    if (payload.roomId) {
      roomManager.setRoomRunning(payload.roomId, {
        name: actor.name,
        color: actor.color,
        startedAt: Date.now(),
      });
    }

    try {
      const result = await sandboxRunner.execute({
        roomId: payload.roomId,
        language: payload.language,
        code: payload.code,
        stdin: payload.stdin,
        triggeredBy: actor,
      });

      if (payload.roomId) {
        roomManager.broadcastExecution(payload.roomId, result);
      }

      return reply.send(result);
    } catch (err) {
      if (payload.roomId) {
        roomManager.setRoomRunning(payload.roomId, null);
      }
      if (err instanceof SandboxConcurrencyError) {
        return reply.status(429).send({ error: err.message });
      }
      fastify.log.error(err, 'Sandbox execution failed');
      return reply.status(500).send({
        error: 'Sandbox execution encountered an unexpected internal error.',
      });
    }
  });

  // WebSocket server for Yjs CRDT synchronization and Awareness
  const wss = new WebSocketServer({ noServer: true });

  fastify.server.on('upgrade', (request: IncomingMessage, socket: Duplex, head: Buffer) => {
    const rawUrl = request.url ?? '/';
    const url = new URL(rawUrl, 'http://localhost');
    const pathname = url.pathname.replace(/^\/+|\/+$/g, '');

    // Supports both /ws/<roomId> (recommended) and /<roomId> (default y-websocket client)
    let roomId: string | null = null;
    if (pathname.startsWith('ws/')) {
      roomId = decodeURIComponent(pathname.slice(3));
    } else if (pathname.length > 0 && !pathname.startsWith('api/')) {
      roomId = decodeURIComponent(pathname);
    }

    if (!roomId || !roomIdPattern.test(roomId)) {
      socket.write('HTTP/1.1 400 Bad Request\r\n\r\n');
      socket.destroy();
      return;
    }

    wss.handleUpgrade(request, socket, head, (ws) => {
      roomManager.handleConnection(ws, roomId!);
    });
  });

  const close = async () => {
    roomManager.shutdown();
    wss.close();
    await fastify.close();
  };

  return { fastify, roomManager, sandboxRunner, snapshotStore, close };
}
