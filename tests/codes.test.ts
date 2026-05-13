import { describe, test, expect } from "bun:test";
import { generateCode } from "../src/codes";

describe("generateCode", () => {
  test("返回 6 位数字字符串", () => {
    const code = generateCode(() => false);
    expect(code).toMatch(/^\d{6}$/);
  });

  test("允许前导零", () => {
    let calls = 0;
    const fakeRng = () => {
      calls++;
      return 0.000001;
    };
    const code = generateCode(() => false, fakeRng);
    expect(code).toBe("000001");
    expect(calls).toBe(1);
  });

  test("碰撞时重试", () => {
    let calls = 0;
    const fakeRng = () => {
      calls++;
      return calls === 1 ? 0.123456 : 0.234567;
    };
    const used = new Set(["123456"]);
    const code = generateCode((c) => used.has(c), fakeRng);
    expect(code).toBe("234567");
    expect(calls).toBe(2);
  });

  test("超过 10 次都碰撞则抛错", () => {
    expect(() => generateCode(() => true)).toThrow(/exhausted|collision/i);
  });
});
