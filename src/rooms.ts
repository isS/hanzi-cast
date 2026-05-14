import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { generateCode } from "./codes.ts";
import { RecentChars } from "./recent.ts";

export interface RoomSnapshot {
  code: string;
  word: string | null;
  recent: string[];
  paired: boolean;
  createdAt: number;
  lastActiveAt: number;
}

interface InternalRoom {
  code: string;
  word: string | null;
  recentChars: RecentChars;
  paired: boolean;
  createdAt: number;
  lastActiveAt: number;
}

export interface RoomStoreOptions {
  ttlMs: number;
  dataFile: string;
  recentMax?: number;
}

export class RoomStore {
  private readonly rooms = new Map<string, InternalRoom>();
  private readonly ttlMs: number;
  private readonly dataFile: string;
  private readonly recentMax: number;

  constructor(opts: RoomStoreOptions) {
    this.ttlMs = opts.ttlMs;
    this.dataFile = opts.dataFile;
    this.recentMax = opts.recentMax ?? 10;
    this.load();
  }

  create(): RoomSnapshot {
    const code = generateCode((c) => this.rooms.has(c));
    const now = Date.now();
    const recentChars = new RecentChars(this.recentMax);
    this.rooms.set(code, {
      code,
      word: null,
      recentChars,
      paired: false,
      createdAt: now,
      lastActiveAt: now,
    });
    this.persist();
    return this.snapshot(code)!;
  }

  get(code: string): RoomSnapshot | undefined {
    return this.snapshot(code);
  }

  setWord(code: string, word: string): RoomSnapshot {
    const room = this.rooms.get(code);
    if (!room) throw new Error(`no such room: ${code}`);
    room.word = word;
    room.recentChars.push(word);
    room.lastActiveAt = Date.now();
    this.persist();
    return this.snapshot(code)!;
  }

  markPaired(code: string): RoomSnapshot | undefined {
    const room = this.rooms.get(code);
    if (!room) return undefined;
    const changed = !room.paired;
    room.paired = true;
    room.lastActiveAt = Date.now();
    if (changed) this.persist();
    return this.snapshot(code);
  }

  touch(code: string): void {
    const room = this.rooms.get(code);
    if (!room) return;
    room.lastActiveAt = Date.now();
    this.persist();
  }

  sweepExpired(): string[] {
    const now = Date.now();
    const removed: string[] = [];
    for (const [code, room] of this.rooms) {
      if (now - room.lastActiveAt > this.ttlMs) {
        this.rooms.delete(code);
        removed.push(code);
      }
    }
    if (removed.length > 0) this.persist();
    return removed;
  }

  private snapshot(code: string): RoomSnapshot | undefined {
    const room = this.rooms.get(code);
    if (!room) return undefined;
    return {
      code: room.code,
      word: room.word,
      recent: room.recentChars.list(),
      paired: room.paired,
      createdAt: room.createdAt,
      lastActiveAt: room.lastActiveAt,
    };
  }

  private load(): void {
    if (!existsSync(this.dataFile)) return;
    try {
      const raw = JSON.parse(readFileSync(this.dataFile, "utf8")) as {
        rooms?: Array<Partial<RoomSnapshot> & { code: string; recent: string[]; word: string | null; createdAt: number; lastActiveAt: number }>;
      };
      const now = Date.now();
      for (const r of raw.rooms ?? []) {
        if (now - r.lastActiveAt > this.ttlMs) continue;
        const recentChars = new RecentChars(this.recentMax);
        for (let i = r.recent.length - 1; i >= 0; i--) {
          recentChars.push(r.recent[i]);
        }
        this.rooms.set(r.code, {
          code: r.code,
          word: r.word,
          recentChars,
          paired: r.paired ?? false,
          createdAt: r.createdAt,
          lastActiveAt: r.lastActiveAt,
        });
      }
    } catch (e) {
      console.error("Failed to load rooms file:", (e as Error).message);
    }
  }

  private persist(): void {
    try {
      mkdirSync(dirname(this.dataFile), { recursive: true });
      const data = {
        rooms: [...this.rooms.values()].map((r) => ({
          code: r.code,
          word: r.word,
          recent: r.recentChars.list(),
          paired: r.paired,
          createdAt: r.createdAt,
          lastActiveAt: r.lastActiveAt,
        })),
      };
      writeFileSync(this.dataFile, JSON.stringify(data));
    } catch (e) {
      console.error("Failed to persist rooms file:", (e as Error).message);
    }
  }
}
