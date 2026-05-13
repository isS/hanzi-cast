import { describe, test, expect, beforeEach, afterEach } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync, existsSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fetchCharData } from "../src/charData";

let cacheDir: string;

beforeEach(() => {
  cacheDir = mkdtempSync(join(tmpdir(), "hwp-test-"));
});

afterEach(() => {
  rmSync(cacheDir, { recursive: true, force: true });
});

describe("fetchCharData", () => {
  test("缓存命中：直接返回，不调用 fetch", async () => {
    writeFileSync(join(cacheDir, "累.json"), '{"cached":true}');
    let called = false;
    const fetchImpl = async () => {
      called = true;
      return new Response("nope");
    };
    const result = await fetchCharData("累", cacheDir, fetchImpl);
    expect(result).toBe('{"cached":true}');
    expect(called).toBe(false);
  });

  test("缓存未命中：调用 fetch，写入缓存，返回内容", async () => {
    const fetchImpl = async (url: string) => {
      expect(url).toContain("累.json");
      return new Response('{"fetched":true}', { status: 200 });
    };
    const result = await fetchCharData("累", cacheDir, fetchImpl);
    expect(result).toBe('{"fetched":true}');
    expect(existsSync(join(cacheDir, "累.json"))).toBe(true);
    expect(readFileSync(join(cacheDir, "累.json"), "utf8")).toBe('{"fetched":true}');
  });

  test("远端 404：返回 null，不写缓存", async () => {
    const fetchImpl = async () => new Response("not found", { status: 404 });
    const result = await fetchCharData("𰻞", cacheDir, fetchImpl);
    expect(result).toBe(null);
    expect(existsSync(join(cacheDir, "𰻞.json"))).toBe(false);
  });

  test("远端网络错误：抛出，不写缓存", async () => {
    const fetchImpl = async () => {
      throw new Error("network down");
    };
    await expect(fetchCharData("累", cacheDir, fetchImpl)).rejects.toThrow("network down");
    expect(existsSync(join(cacheDir, "累.json"))).toBe(false);
  });
});
