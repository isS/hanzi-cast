import { describe, test, expect } from "bun:test";
import { RateLimit, clientIp } from "../src/rateLimit";

describe("RateLimit", () => {
  test("初始不被 ban", () => {
    const rl = new RateLimit({ maxFails: 3, banMs: 60_000 });
    expect(rl.bannedFor("1.2.3.4")).toBe(0);
  });

  test("失败 < maxFails 不 ban", () => {
    const rl = new RateLimit({ maxFails: 3, banMs: 60_000 });
    expect(rl.recordFail("1.2.3.4")).toBe(false);
    expect(rl.recordFail("1.2.3.4")).toBe(false);
    expect(rl.bannedFor("1.2.3.4")).toBe(0);
  });

  test("失败到 maxFails 触发 ban", () => {
    const rl = new RateLimit({ maxFails: 3, banMs: 60_000 });
    rl.recordFail("1.2.3.4");
    rl.recordFail("1.2.3.4");
    const newBan = rl.recordFail("1.2.3.4");
    expect(newBan).toBe(true);
    expect(rl.bannedFor("1.2.3.4")).toBeGreaterThan(50_000);
  });

  test("ban 过期后清干净", () => {
    let t = 1000;
    const rl = new RateLimit({ maxFails: 2, banMs: 100, now: () => t });
    rl.recordFail("1.2.3.4");
    rl.recordFail("1.2.3.4");  // ban now
    expect(rl.bannedFor("1.2.3.4")).toBe(100);
    t = 1101;  // 已过期
    expect(rl.bannedFor("1.2.3.4")).toBe(0);
    rl.sweep();
    expect(rl.snapshot()).toEqual([]);
  });

  test("成功立刻清除", () => {
    const rl = new RateLimit({ maxFails: 3, banMs: 60_000 });
    rl.recordFail("1.2.3.4");
    rl.recordFail("1.2.3.4");
    rl.recordSuccess("1.2.3.4");
    // 之前的 2 次失败被清，现在重新累计
    expect(rl.recordFail("1.2.3.4")).toBe(false);
    expect(rl.bannedFor("1.2.3.4")).toBe(0);
  });

  test("不同 IP 互不干扰", () => {
    const rl = new RateLimit({ maxFails: 2, banMs: 60_000 });
    rl.recordFail("1.1.1.1");
    rl.recordFail("1.1.1.1");
    expect(rl.bannedFor("1.1.1.1")).toBeGreaterThan(0);
    expect(rl.bannedFor("2.2.2.2")).toBe(0);
  });
});

describe("clientIp", () => {
  test("X-Forwarded-For 取第一个", () => {
    const req = new Request("http://localhost/", {
      headers: { "X-Forwarded-For": "1.2.3.4, 5.6.7.8" },
    });
    expect(clientIp(req)).toBe("1.2.3.4");
  });

  test("没有 XFF 回退 X-Real-IP", () => {
    const req = new Request("http://localhost/", {
      headers: { "X-Real-IP": "9.9.9.9" },
    });
    expect(clientIp(req)).toBe("9.9.9.9");
  });

  test("都没有，返回 fallback", () => {
    const req = new Request("http://localhost/");
    expect(clientIp(req, "unknown")).toBe("unknown");
  });
});
