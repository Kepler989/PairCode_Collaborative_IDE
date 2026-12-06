import fs from 'node:fs';
import path from 'node:path';

export interface SnapshotStore {
  readonly backend: 'sqlite' | 'file';
  load(roomId: string): Uint8Array | null;
  save(roomId: string, state: Uint8Array): void;
  has(roomId: string): boolean;
  close(): void;
}

interface SqliteStatement {
  get(...params: unknown[]): Record<string, unknown> | undefined;
  run(...params: unknown[]): unknown;
}

interface SqliteDatabase {
  exec(sql: string): void;
  prepare(sql: string): SqliteStatement;
  close(): void;
}

function sanitizeRoomKey(roomId: string): string {
  return roomId.replace(/[^a-zA-Z0-9_-]/g, '_');
}

class SqliteSnapshotStore implements SnapshotStore {
  readonly backend = 'sqlite' as const;
  private db: SqliteDatabase;
  private selectStmt: SqliteStatement;
  private existsStmt: SqliteStatement;
  private upsertStmt: SqliteStatement;

  constructor(db: SqliteDatabase) {
    this.db = db;
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = NORMAL;
      CREATE TABLE IF NOT EXISTS room_snapshots (
        room_id TEXT PRIMARY KEY,
        state BLOB NOT NULL,
        updated_at INTEGER NOT NULL
      );
    `);
    this.selectStmt = this.db.prepare('SELECT state FROM room_snapshots WHERE room_id = ?');
    this.existsStmt = this.db.prepare('SELECT 1 AS found FROM room_snapshots WHERE room_id = ?');
    this.upsertStmt = this.db.prepare(`
      INSERT INTO room_snapshots (room_id, state, updated_at)
      VALUES (?, ?, ?)
      ON CONFLICT(room_id) DO UPDATE SET
        state = excluded.state,
        updated_at = excluded.updated_at
    `);
  }

  load(roomId: string): Uint8Array | null {
    const row = this.selectStmt.get(roomId);
    if (!row || !row.state) return null;
    const raw = row.state;
    if (raw instanceof Uint8Array) {
      return new Uint8Array(raw);
    }
    if (Buffer.isBuffer(raw)) {
      return new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
    }
    return null;
  }

  save(roomId: string, state: Uint8Array): void {
    this.upsertStmt.run(roomId, state, Date.now());
  }

  has(roomId: string): boolean {
    const row = this.existsStmt.get(roomId);
    return Boolean(row);
  }

  close(): void {
    this.db.close();
  }
}

class FileSnapshotStore implements SnapshotStore {
  readonly backend = 'file' as const;
  private readonly dir: string;

  constructor(snapshotDir: string) {
    this.dir = path.join(snapshotDir, 'rooms');
    fs.mkdirSync(this.dir, { recursive: true });
  }

  private filePath(roomId: string): string {
    return path.join(this.dir, `${sanitizeRoomKey(roomId)}.yjs`);
  }

  load(roomId: string): Uint8Array | null {
    const target = this.filePath(roomId);
    if (!fs.existsSync(target)) return null;
    const buf = fs.readFileSync(target);
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  }

  save(roomId: string, state: Uint8Array): void {
    const target = this.filePath(roomId);
    const tmp = `${target}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, state);
    fs.renameSync(tmp, target);
  }

  has(roomId: string): boolean {
    return fs.existsSync(this.filePath(roomId));
  }

  close(): void {
    // No persistent handle to close.
  }
}

export async function createSnapshotStore(snapshotDir: string): Promise<SnapshotStore> {
  fs.mkdirSync(snapshotDir, { recursive: true });

  try {
    const sqliteMod = (await import('node:sqlite')) as {
      DatabaseSync: new (filename: string) => SqliteDatabase;
    };
    const dbPath = path.join(snapshotDir, 'snapshots.sqlite');
    const db = new sqliteMod.DatabaseSync(dbPath);
    return new SqliteSnapshotStore(db);
  } catch {
    return new FileSnapshotStore(snapshotDir);
  }
}
