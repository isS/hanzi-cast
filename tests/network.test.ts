import { describe, test, expect } from "bun:test";
import { getLanIp, findFreePort } from "../src/network";

describe("getLanIp", () => {
  test("返回字符串、形如 IPv4", () => {
    const ip = getLanIp();
    expect(typeof ip).toBe("string");
    expect(ip).toMatch(/^\d+\.\d+\.\d+\.\d+$/);
  });

  test("不返回 0.0.0.0", () => {
    expect(getLanIp()).not.toBe("0.0.0.0");
  });
});

describe("findFreePort", () => {
  test("起始端口空闲则原样返回", async () => {
    const port = await findFreePort(65000, 5);
    expect(port).toBeGreaterThanOrEqual(65000);
    expect(port).toBeLessThan(65005);
  });

  test("起始端口被占用则取下一个", async () => {
    const server = Bun.serve({ port: 65010, fetch: () => new Response("x") });
    try {
      const port = await findFreePort(65010, 5);
      expect(port).toBeGreaterThan(65010);
      expect(port).toBeLessThanOrEqual(65014);
    } finally {
      server.stop();
    }
  });

  test("超过 maxTries 抛错", async () => {
    const servers = [65020, 65021, 65022].map((p) =>
      Bun.serve({ port: p, fetch: () => new Response("x") })
    );
    try {
      await expect(findFreePort(65020, 3)).rejects.toThrow(/no free port/i);
    } finally {
      servers.forEach((s) => s.stop());
    }
  });
});
