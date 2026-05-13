import { describe, test, expect, beforeEach, afterEach } from "bun:test";
import { mkdtempSync, rmSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { RoomStore } from "../src/rooms";

let tmpDir: string;
let dataFile: string;

beforeEach(() => {
  tmpDir = mkdtempSync(join(tmpdir(), "hwp-rooms-"));
  dataFile = join(tmpDir, "rooms.json");
});

afterEach(() => {
  rmSync(tmpDir, { recursive: true, force: true });
});

describe("RoomStore", () => {
  test("create 返回 6 位数字房间", () => {
    const store = new RoomStore({ ttlMs: 60_000, dataFile });
    const room = store.create();
    expect(room.code).toMatch(/^\d{6}$/);
    expect(room.word).toBe(null);
    expect(room.recent).toEqual([]);
  });

  test("get 命中返回快照、不命中返回 undefined", () => {
    const store = new RoomStore({ ttlMs: 60_000, dataFile });
    const room = store.create();
    const got = store.get(room.code);
    expect(got?.code).toBe(room.code);
    expect(store.get("000000")).toBeUndefined();
  });

  test("setWord 写入字、更新 recent、更新 lastActiveAt", async () => {
    const store = new RoomStore({ ttlMs: 60_000, dataFile });
    const room = store.create();
    const before = store.get(room.code)!.lastActiveAt;
    await new Promise((r) => setTimeout(r, 5));
    store.setWord(room.code, "累");
    const after = store.get(room.code)!;
    expect(after.word).toBe("累");
    expect(after.recent).toEqual(["累"]);
    expect(after.lastActiveAt).toBeGreaterThan(before);
  });

  test("setWord 重复字会前移 recent", () => {
    const store = new RoomStore({ ttlMs: 60_000, dataFile });
    const r = store.create();
    store.setWord(r.code, "累");
    store.setWord(r.code, "葡");
    store.setWord(r.code, "累");
    expect(store.get(r.code)!.recent).toEqual(["累", "葡"]);
  });

  test("setWord 不存在的房间抛错", () => {
    const store = new RoomStore({ ttlMs: 60_000, dataFile });
    expect(() => store.setWord("999999", "累")).toThrow(/no such room/i);
  });

  test("touch 更新 lastActiveAt", async () => {
    const store = new RoomStore({ ttlMs: 60_000, dataFile });
    const r = store.create();
    const before = store.get(r.code)!.lastActiveAt;
    await new Promise((res) => setTimeout(res, 5));
    store.touch(r.code);
    expect(store.get(r.code)!.lastActiveAt).toBeGreaterThan(before);
  });

  test("sweepExpired 删除超过 TTL 的房间", () => {
    const store = new RoomStore({ ttlMs: 10, dataFile });
    const r = store.create();
    (store as any).rooms.get(r.code).lastActiveAt = Date.now() - 999_999;
    const removed = store.sweepExpired();
    expect(removed).toEqual([r.code]);
    expect(store.get(r.code)).toBeUndefined();
  });

  test("setWord 后写盘文件存在且可被新实例读回", () => {
    const store = new RoomStore({ ttlMs: 60_000, dataFile });
    const r = store.create();
    store.setWord(r.code, "累");
    expect(existsSync(dataFile)).toBe(true);
    const reloaded = new RoomStore({ ttlMs: 60_000, dataFile });
    const got = reloaded.get(r.code);
    expect(got?.word).toBe("累");
    expect(got?.recent).toEqual(["累"]);
  });

  test("启动时读取已有数据文件", () => {
    const seed = {
      rooms: [
        {
          code: "424242",
          word: "好",
          recent: ["好"],
          createdAt: 1,
          lastActiveAt: Date.now(),
        },
      ],
    };
    writeFileSync(dataFile, JSON.stringify(seed));
    const store = new RoomStore({ ttlMs: 60_000, dataFile });
    expect(store.get("424242")?.word).toBe("好");
  });

  test("启动时若发现数据文件中有过期房间则丢弃且不写回", () => {
    const seed = {
      rooms: [
        {
          code: "424242",
          word: "好",
          recent: ["好"],
          createdAt: 1,
          lastActiveAt: 1,
        },
      ],
    };
    writeFileSync(dataFile, JSON.stringify(seed));
    const store = new RoomStore({ ttlMs: 60_000, dataFile });
    expect(store.get("424242")).toBeUndefined();
  });
});
