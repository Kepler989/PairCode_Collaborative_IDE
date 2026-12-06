import * as Y from 'yjs';
import * as syncProtocol from 'y-protocols/sync';
import * as awarenessProtocol from 'y-protocols/awareness';
import * as encoding from 'lib0/encoding';
import * as decoding from 'lib0/decoding';
import type { WebSocket } from 'ws';
import type { SnapshotStore } from './persistence.js';
import { LANGUAGE_SPECS, isSupportedLanguage } from './templates.js';
import type { ExecuteResult, RoomInfo, SupportedLanguage } from './types.js';

const MESSAGE_SYNC = 0;
const MESSAGE_AWARENESS = 1;
const MAX_EXECUTION_HISTORY = 25;
const PERSIST_DEBOUNCE_MS = 1200;
const PING_INTERVAL_MS = 30_000;

interface ManagedSocket extends WebSocket {
  isAlive?: boolean;
}

class RoomSession {
  readonly roomId: string;
  readonly doc: Y.Doc;
  readonly awareness: awarenessProtocol.Awareness;
  readonly conns = new Map<ManagedSocket, Set<number>>();
  private persistTimer: NodeJS.Timeout | null = null;
  private idleTimer: NodeJS.Timeout | null = null;
  private dirty = false;

  constructor(
    roomId: string,
    private readonly store: SnapshotStore,
    private readonly onIdleUnload: (roomId: string) => void,
    private readonly idleUnloadMs: number,
    initialLanguage: SupportedLanguage = 'python'
  ) {
    this.roomId = roomId;
    this.doc = new Y.Doc();
    this.awareness = new awarenessProtocol.Awareness(this.doc);
    this.awareness.setLocalState(null);

    const existing = this.store.load(roomId);
    if (existing && existing.byteLength > 0) {
      Y.applyUpdate(this.doc, existing, 'snapshot-load');
    } else {
      const spec = LANGUAGE_SPECS[initialLanguage];
      this.doc.transact(() => {
        const yText = this.doc.getText('monaco');
        if (yText.length === 0) {
          yText.insert(0, spec.defaultCode);
        }
        const meta = this.doc.getMap<unknown>('meta');
        meta.set('language', spec.id);
        meta.set('stdin', spec.defaultStdin);
        meta.set('createdAt', Date.now());
        meta.set('runningBy', null);
      }, 'server-init');
      this.flushSnapshot();
    }

    this.doc.on('update', (update: Uint8Array, origin: unknown) => {
      this.broadcastDocUpdate(update, origin);
      if (origin !== 'snapshot-load') {
        this.schedulePersist();
      }
    });

    this.awareness.on(
      'update',
      (
        { added, updated, removed }: { added: number[]; updated: number[]; removed: number[] },
        origin: unknown
      ) => {
        const changedClients = added.concat(updated, removed);
        if (origin && this.conns.has(origin as ManagedSocket)) {
          const controlled = this.conns.get(origin as ManagedSocket)!;
          for (const clientId of added) controlled.add(clientId);
          for (const clientId of removed) controlled.delete(clientId);
        }
        const encoder = encoding.createEncoder();
        encoding.writeVarUint(encoder, MESSAGE_AWARENESS);
        encoding.writeVarUint8Array(
          encoder,
          awarenessProtocol.encodeAwarenessUpdate(this.awareness, changedClients)
        );
        this.broadcastRaw(encoding.toUint8Array(encoder));
      }
    );
  }

  private schedulePersist(): void {
    this.dirty = true;
    if (this.persistTimer) return;
    this.persistTimer = setTimeout(() => {
      this.persistTimer = null;
      this.flushSnapshot();
    }, PERSIST_DEBOUNCE_MS);
  }

  flushSnapshot(): void {
    if (this.persistTimer) {
      clearTimeout(this.persistTimer);
      this.persistTimer = null;
    }
    const encoded = Y.encodeStateAsUpdate(this.doc);
    this.store.save(this.roomId, encoded);
    this.dirty = false;
  }

  private broadcastDocUpdate(update: Uint8Array, origin: unknown): void {
    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, MESSAGE_SYNC);
    syncProtocol.writeUpdate(encoder, update);
    const payload = encoding.toUint8Array(encoder);
    this.broadcastRaw(payload, origin);
  }

  private broadcastRaw(message: Uint8Array, excludeOrigin?: unknown): void {
    for (const conn of this.conns.keys()) {
      if (conn === excludeOrigin) continue;
      this.sendSafe(conn, message);
    }
  }

  private sendSafe(conn: ManagedSocket, message: Uint8Array): void {
    if (conn.readyState !== 1) {
      this.removeConnection(conn);
      return;
    }
    conn.send(message, (err) => {
      if (err) {
        this.removeConnection(conn);
      }
    });
  }

  addConnection(conn: ManagedSocket): void {
    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }

    conn.binaryType = 'arraybuffer';
    conn.isAlive = true;
    this.conns.set(conn, new Set<number>());

    conn.on('pong', () => {
      conn.isAlive = true;
    });

    conn.on('message', (raw: ArrayBuffer | Buffer | Buffer[]) => {
      const bytes = Array.isArray(raw)
        ? new Uint8Array(Buffer.concat(raw))
        : raw instanceof ArrayBuffer
          ? new Uint8Array(raw)
          : new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);

      this.handleMessage(conn, bytes);
    });

    conn.on('close', () => {
      this.removeConnection(conn);
    });

    conn.on('error', () => {
      this.removeConnection(conn);
    });

    // Send SyncStep1 so the joining client sends us missing updates and receives our state
    const syncEncoder = encoding.createEncoder();
    encoding.writeVarUint(syncEncoder, MESSAGE_SYNC);
    syncProtocol.writeSyncStep1(syncEncoder, this.doc);
    this.sendSafe(conn, encoding.toUint8Array(syncEncoder));

    // Send current awareness states to the joining client
    const awarenessStates = this.awareness.getStates();
    if (awarenessStates.size > 0) {
      const awarenessEncoder = encoding.createEncoder();
      encoding.writeVarUint(awarenessEncoder, MESSAGE_AWARENESS);
      encoding.writeVarUint8Array(
        awarenessEncoder,
        awarenessProtocol.encodeAwarenessUpdate(
          this.awareness,
          Array.from(awarenessStates.keys())
        )
      );
      this.sendSafe(conn, encoding.toUint8Array(awarenessEncoder));
    }
  }

  private handleMessage(conn: ManagedSocket, message: Uint8Array): void {
    try {
      const decoder = decoding.createDecoder(message);
      const messageType = decoding.readVarUint(decoder);

      if (messageType === MESSAGE_SYNC) {
        const encoder = encoding.createEncoder();
        encoding.writeVarUint(encoder, MESSAGE_SYNC);
        syncProtocol.readSyncMessage(decoder, encoder, this.doc, conn);
        if (encoding.length(encoder) > 1) {
          this.sendSafe(conn, encoding.toUint8Array(encoder));
        }
      } else if (messageType === MESSAGE_AWARENESS) {
        awarenessProtocol.applyAwarenessUpdate(
          this.awareness,
          decoding.readVarUint8Array(decoder),
          conn
        );
      }
    } catch {
      // Ignore malformed frames without tearing down room state
    }
  }

  removeConnection(conn: ManagedSocket): void {
    const controlledIds = this.conns.get(conn);
    if (!controlledIds) return;
    this.conns.delete(conn);

    if (controlledIds.size > 0) {
      awarenessProtocol.removeAwarenessStates(
        this.awareness,
        Array.from(controlledIds),
        null
      );
    }

    try {
      if (conn.readyState === 1 || conn.readyState === 0) {
        conn.close();
      }
    } catch {
      // Ignore close errors
    }

    if (this.conns.size === 0) {
      if (this.dirty) {
        this.flushSnapshot();
      }
      this.idleTimer = setTimeout(() => {
        if (this.conns.size === 0) {
          this.destroy();
          this.onIdleUnload(this.roomId);
        }
      }, this.idleUnloadMs);
    }
  }

  setRunningState(runningBy: { name: string; color: string; startedAt: number } | null): void {
    this.doc.transact(() => {
      this.doc.getMap<unknown>('meta').set('runningBy', runningBy);
    }, 'server-execution');
  }

  recordExecution(result: ExecuteResult): void {
    this.doc.transact(() => {
      const executions = this.doc.getArray<ExecuteResult>('executions');
      executions.push([result]);
      if (executions.length > MAX_EXECUTION_HISTORY) {
        executions.delete(0, executions.length - MAX_EXECUTION_HISTORY);
      }
      this.doc.getMap<unknown>('meta').set('runningBy', null);
    }, 'server-execution');
  }

  getInfo(): RoomInfo {
    const meta = this.doc.getMap<unknown>('meta');
    const rawLang = meta.get('language');
    const language: SupportedLanguage = isSupportedLanguage(rawLang) ? rawLang : 'python';
    const createdAt =
      typeof meta.get('createdAt') === 'number'
        ? (meta.get('createdAt') as number)
        : Date.now();

    return {
      roomId: this.roomId,
      language,
      activeUsers: this.conns.size,
      hasSnapshot: this.store.has(this.roomId),
      createdAt,
    };
  }

  heartbeat(): void {
    for (const conn of Array.from(this.conns.keys())) {
      if (conn.isAlive === false) {
        this.removeConnection(conn);
        conn.terminate();
        continue;
      }
      conn.isAlive = false;
      try {
        conn.ping();
      } catch {
        this.removeConnection(conn);
      }
    }
  }

  destroy(): void {
    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
    this.flushSnapshot();
    for (const conn of Array.from(this.conns.keys())) {
      try {
        conn.close(1001, 'Server shutting down');
      } catch {
        // Ignore
      }
    }
    this.conns.clear();
    this.awareness.destroy();
    this.doc.destroy();
  }
}

export class YjsRoomManager {
  private readonly rooms = new Map<string, RoomSession>();
  private readonly heartbeatInterval: NodeJS.Timeout;

  constructor(
    private readonly store: SnapshotStore,
    private readonly idleUnloadMs: number
  ) {
    this.heartbeatInterval = setInterval(() => {
      for (const room of this.rooms.values()) {
        room.heartbeat();
      }
    }, PING_INTERVAL_MS);
    this.heartbeatInterval.unref();
  }

  getOrCreateRoom(roomId: string, initialLanguage: SupportedLanguage = 'python'): RoomSession {
    let room = this.rooms.get(roomId);
    if (!room) {
      room = new RoomSession(
        roomId,
        this.store,
        (id) => this.rooms.delete(id),
        this.idleUnloadMs,
        initialLanguage
      );
      this.rooms.set(roomId, room);
    }
    return room;
  }

  getRoomIfLoaded(roomId: string): RoomSession | undefined {
    return this.rooms.get(roomId);
  }

  getRoomInfo(roomId: string): RoomInfo | null {
    const loaded = this.rooms.get(roomId);
    if (loaded) return loaded.getInfo();
    if (!this.store.has(roomId)) return null;
    const room = this.getOrCreateRoom(roomId);
    return room.getInfo();
  }

  handleConnection(conn: WebSocket, roomId: string): void {
    const room = this.getOrCreateRoom(roomId);
    room.addConnection(conn as ManagedSocket);
  }

  setRoomRunning(
    roomId: string,
    runningBy: { name: string; color: string; startedAt: number } | null
  ): void {
    const room = this.rooms.get(roomId);
    if (room) {
      room.setRunningState(runningBy);
    }
  }

  broadcastExecution(roomId: string, result: ExecuteResult): void {
    const room = this.rooms.get(roomId);
    if (room) {
      room.recordExecution(result);
    }
  }

  getStats(): { activeRooms: number; activeConnections: number } {
    let activeConnections = 0;
    for (const room of this.rooms.values()) {
      activeConnections += room.conns.size;
    }
    return {
      activeRooms: this.rooms.size,
      activeConnections,
    };
  }

  shutdown(): void {
    clearInterval(this.heartbeatInterval);
    for (const room of this.rooms.values()) {
      room.destroy();
    }
    this.rooms.clear();
    this.store.close();
  }
}
