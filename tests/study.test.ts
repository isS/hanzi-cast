import { describe, test, expect, beforeEach, afterEach } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { StudyStore } from "../src/study.ts";

let tmpDir: string;
let dataFile: string;
let now = Date.UTC(2026, 4, 16, 8, 0, 0);

beforeEach(() => {
  tmpDir = mkdtempSync(join(tmpdir(), "hwp-study-"));
  dataFile = join(tmpDir, "study.json");
  now = Date.UTC(2026, 4, 16, 8, 0, 0);
});

afterEach(() => {
  rmSync(tmpDir, { recursive: true, force: true });
});

const days = (n: number) => n * 86_400_000;

describe("StudyStore", () => {
  test("ensureProfile creates a lightweight profile id and keeps it stable", () => {
    const store = new StudyStore({ dataFile, now: () => now });

    const created = store.ensureProfile(" 小宝 ");
    const same = store.ensureProfile("小宝");

    expect(created.profileId).toBe("小宝");
    expect(same.createdAt).toBe(created.createdAt);
    expect(same.roomCode).toBe(null);
    expect(same.today).toEqual([]);
    expect(same.history).toEqual([]);
    expect(same.mastered).toEqual([]);
  });

  test("bindRoom stores the room code on the profile", () => {
    const store = new StudyStore({ dataFile, now: () => now });

    store.ensureProfile("小宝");
    const profile = store.bindRoom("小宝", "123456");

    expect(profile.roomCode).toBe("123456");
  });

  test("recordLearned creates a history item with a five day first review", () => {
    const store = new StudyStore({ dataFile, now: () => now });

    const profile = store.recordLearned("小宝", "学");

    expect(profile.history.map((x) => x.char)).toEqual(["学"]);
    expect(profile.history[0].timesSeen).toBe(1);
    expect(profile.history[0].nextReviewAt).toBe(now + days(5));
    expect(profile.today).toEqual([]);
  });

  test("due words appear in today and repeated learning schedules the next interval", () => {
    const store = new StudyStore({ dataFile, now: () => now });
    store.recordLearned("小宝", "学");

    now += days(5);
    expect(store.getProfile("小宝")!.today.map((x) => x.char)).toEqual(["学"]);

    const reviewed = store.recordLearned("小宝", "学");
    expect(reviewed.today).toEqual([]);
    expect(reviewed.history[0].timesSeen).toBe(2);
    expect(reviewed.history[0].nextReviewAt).toBe(now + days(14));
  });

  test("markMastered moves a word out of active history into archive", () => {
    const store = new StudyStore({ dataFile, now: () => now });
    store.recordLearned("小宝", "学");

    const profile = store.markMastered("小宝", "学");

    expect(profile.history).toEqual([]);
    expect(profile.today).toEqual([]);
    expect(profile.mastered.map((x) => x.char)).toEqual(["学"]);
    expect(profile.mastered[0].masteredAt).toBe(now);
  });

  test("persists profiles and study records to disk", () => {
    const store = new StudyStore({ dataFile, now: () => now });
    store.bindRoom("小宝", "123456");
    store.recordLearned("小宝", "学");
    store.markMastered("小宝", "学");

    const reloaded = new StudyStore({ dataFile, now: () => now });
    const profile = reloaded.getProfile("小宝")!;

    expect(profile.roomCode).toBe("123456");
    expect(profile.mastered.map((x) => x.char)).toEqual(["学"]);
  });
});
