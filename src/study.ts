import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

export interface StudyStoreOptions {
  dataFile: string;
  now?: () => number;
}

export interface StudyProfileSnapshot {
  profileId: string;
  roomCode: string | null;
  createdAt: number;
  today: StudyItemSnapshot[];
  history: StudyItemSnapshot[];
  mastered: MasteredStudyItemSnapshot[];
}

export interface StudyItemSnapshot {
  char: string;
  learnedAt: number;
  lastSeenAt: number;
  nextReviewAt: number;
  timesSeen: number;
}

export interface MasteredStudyItemSnapshot extends StudyItemSnapshot {
  masteredAt: number;
}

interface StudyRecord {
  char: string;
  learnedAt: number;
  lastSeenAt: number;
  nextReviewAt: number;
  timesSeen: number;
  masteredAt?: number;
}

interface StudyProfile {
  profileId: string;
  roomCode: string | null;
  createdAt: number;
  records: StudyRecord[];
}

interface StudyFile {
  profiles?: StudyProfile[];
}

const REVIEW_INTERVAL_DAYS = [5, 14, 30];
const DAY_MS = 86_400_000;

export class StudyStore {
  private readonly dataFile: string;
  private readonly now: () => number;
  private readonly profiles = new Map<string, StudyProfile>();

  constructor(opts: StudyStoreOptions) {
    this.dataFile = opts.dataFile;
    this.now = opts.now ?? Date.now;
    this.load();
  }

  ensureProfile(profileId: string): StudyProfileSnapshot {
    const id = normalizeProfileId(profileId);
    let profile = this.profiles.get(id);
    if (!profile) {
      profile = {
        profileId: id,
        roomCode: null,
        createdAt: this.now(),
        records: [],
      };
      this.profiles.set(id, profile);
      this.persist();
    }
    return this.snapshot(profile);
  }

  getProfile(profileId: string): StudyProfileSnapshot | undefined {
    const profile = this.profiles.get(normalizeProfileId(profileId));
    return profile ? this.snapshot(profile) : undefined;
  }

  bindRoom(profileId: string, roomCode: string): StudyProfileSnapshot {
    if (!/^\d{6}$/.test(roomCode)) throw new Error(`invalid room code: ${roomCode}`);
    const profile = this.upsertProfile(profileId);
    profile.roomCode = roomCode;
    this.persist();
    return this.snapshot(profile);
  }

  recordLearned(profileId: string, char: string): StudyProfileSnapshot {
    const profile = this.upsertProfile(profileId);
    const ch = normalizeChar(char);
    const now = this.now();
    let record = profile.records.find((r) => r.char === ch);
    if (!record) {
      record = {
        char: ch,
        learnedAt: now,
        lastSeenAt: now,
        nextReviewAt: now + reviewIntervalMs(1),
        timesSeen: 1,
      };
      profile.records.push(record);
    } else {
      record.lastSeenAt = now;
      if (!record.masteredAt) {
        record.timesSeen += 1;
        record.nextReviewAt = now + reviewIntervalMs(record.timesSeen);
      }
    }
    this.persist();
    return this.snapshot(profile);
  }

  markMastered(profileId: string, char: string): StudyProfileSnapshot {
    const profile = this.upsertProfile(profileId);
    const ch = normalizeChar(char);
    const now = this.now();
    let record = profile.records.find((r) => r.char === ch);
    if (!record) {
      record = {
        char: ch,
        learnedAt: now,
        lastSeenAt: now,
        nextReviewAt: now + reviewIntervalMs(1),
        timesSeen: 1,
      };
      profile.records.push(record);
    }
    record.masteredAt = now;
    record.lastSeenAt = now;
    this.persist();
    return this.snapshot(profile);
  }

  private upsertProfile(profileId: string): StudyProfile {
    const id = normalizeProfileId(profileId);
    let profile = this.profiles.get(id);
    if (!profile) {
      profile = {
        profileId: id,
        roomCode: null,
        createdAt: this.now(),
        records: [],
      };
      this.profiles.set(id, profile);
    }
    return profile;
  }

  private snapshot(profile: StudyProfile): StudyProfileSnapshot {
    const now = this.now();
    const active = profile.records.filter((r) => r.masteredAt === undefined);
    const mastered = profile.records.filter((r) => r.masteredAt !== undefined);
    return {
      profileId: profile.profileId,
      roomCode: profile.roomCode,
      createdAt: profile.createdAt,
      today: active
        .filter((r) => r.nextReviewAt <= now)
        .sort((a, b) => a.nextReviewAt - b.nextReviewAt || b.lastSeenAt - a.lastSeenAt)
        .map(copyRecord),
      history: active
        .sort((a, b) => b.lastSeenAt - a.lastSeenAt)
        .map(copyRecord),
      mastered: mastered
        .sort((a, b) => (b.masteredAt ?? 0) - (a.masteredAt ?? 0))
        .map((r) => ({ ...copyRecord(r), masteredAt: r.masteredAt! })),
    };
  }

  private load(): void {
    if (!existsSync(this.dataFile)) return;
    try {
      const raw = JSON.parse(readFileSync(this.dataFile, "utf8")) as StudyFile;
      for (const p of raw.profiles ?? []) {
        const id = normalizeProfileId(p.profileId);
        this.profiles.set(id, {
          profileId: id,
          roomCode: typeof p.roomCode === "string" ? p.roomCode : null,
          createdAt: numberOrNow(p.createdAt, this.now()),
          records: Array.isArray(p.records) ? p.records.map(normalizeRecord).filter(Boolean) as StudyRecord[] : [],
        });
      }
    } catch (e) {
      console.error("Failed to load study file:", (e as Error).message);
    }
  }

  private persist(): void {
    try {
      mkdirSync(dirname(this.dataFile), { recursive: true });
      const data: StudyFile = { profiles: [...this.profiles.values()] };
      writeFileSync(this.dataFile, JSON.stringify(data, null, 2));
    } catch (e) {
      console.error("Failed to persist study file:", (e as Error).message);
    }
  }
}

function normalizeProfileId(profileId: string): string {
  const id = profileId.trim().replace(/\s+/g, " ");
  if (!id) throw new Error("profile id is required");
  if (id.length > 32) throw new Error("profile id is too long");
  return id;
}

function normalizeChar(char: string): string {
  const ch = char.trim();
  if (!/^\p{Script=Han}$/u.test(ch)) throw new Error(`expect a single han char: ${char}`);
  return ch;
}

function reviewIntervalMs(timesSeen: number): number {
  const days = REVIEW_INTERVAL_DAYS[Math.min(timesSeen - 1, REVIEW_INTERVAL_DAYS.length - 1)];
  return days * DAY_MS;
}

function copyRecord(r: StudyRecord): StudyItemSnapshot {
  return {
    char: r.char,
    learnedAt: r.learnedAt,
    lastSeenAt: r.lastSeenAt,
    nextReviewAt: r.nextReviewAt,
    timesSeen: r.timesSeen,
  };
}

function numberOrNow(value: unknown, now: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : now;
}

function normalizeRecord(value: Partial<StudyRecord>): StudyRecord | null {
  if (typeof value.char !== "string" || !/^\p{Script=Han}$/u.test(value.char)) return null;
  const now = Date.now();
  return {
    char: value.char,
    learnedAt: numberOrNow(value.learnedAt, now),
    lastSeenAt: numberOrNow(value.lastSeenAt, now),
    nextReviewAt: numberOrNow(value.nextReviewAt, now + reviewIntervalMs(1)),
    timesSeen: Math.max(1, Math.floor(numberOrNow(value.timesSeen, 1))),
    masteredAt: typeof value.masteredAt === "number" ? value.masteredAt : undefined,
  };
}
