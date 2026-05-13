import { describe, test, expect } from "bun:test";
import { firstHanChar } from "../src/han";

describe("firstHanChar", () => {
  test("单个汉字直接返回", () => {
    expect(firstHanChar("累")).toBe("累");
  });

  test("多字词返回第一个汉字", () => {
    expect(firstHanChar("葡萄")).toBe("葡");
  });

  test("前面有空格也能取到", () => {
    expect(firstHanChar("  累  ")).toBe("累");
  });

  test("前面有英文/数字，跳过取第一个汉字", () => {
    expect(firstHanChar("abc累")).toBe("累");
    expect(firstHanChar("123中文")).toBe("中");
  });

  test("没有汉字返回 null", () => {
    expect(firstHanChar("hello")).toBe(null);
    expect(firstHanChar("")).toBe(null);
    expect(firstHanChar("   ")).toBe(null);
    expect(firstHanChar("123")).toBe(null);
  });

  test("罕见 CJK 扩展汉字也能识别", () => {
    expect(firstHanChar("𠀀")).toBe("𠀀");
  });
});
