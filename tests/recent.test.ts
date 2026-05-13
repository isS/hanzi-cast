import { describe, test, expect } from "bun:test";
import { RecentChars } from "../src/recent";

describe("RecentChars", () => {
  test("初始为空数组", () => {
    const r = new RecentChars(10);
    expect(r.list()).toEqual([]);
  });

  test("push 后最新的在前", () => {
    const r = new RecentChars(10);
    r.push("累");
    r.push("葡");
    expect(r.list()).toEqual(["葡", "累"]);
  });

  test("push 重复的字会前移而非重复出现", () => {
    const r = new RecentChars(10);
    r.push("累");
    r.push("葡");
    r.push("累");
    expect(r.list()).toEqual(["累", "葡"]);
  });

  test("超过上限时丢弃最旧的", () => {
    const r = new RecentChars(3);
    r.push("一");
    r.push("二");
    r.push("三");
    r.push("四");
    expect(r.list()).toEqual(["四", "三", "二"]);
  });

  test("list() 返回快照，外部 mutate 不影响内部", () => {
    const r = new RecentChars(10);
    r.push("累");
    const snap = r.list();
    snap.push("假");
    expect(r.list()).toEqual(["累"]);
  });
});
