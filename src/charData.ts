import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";

export type FetchImpl = (url: string) => Promise<Response>;

const UNPKG_BASE = "https://unpkg.com/hanzi-writer-data@latest";

export async function fetchCharData(
  char: string,
  cacheDir: string,
  fetchImpl: FetchImpl = fetch
): Promise<string | null> {
  const file = join(cacheDir, `${char}.json`);
  if (existsSync(file)) {
    return readFileSync(file, "utf8");
  }
  const url = `${UNPKG_BASE}/${char}.json`;
  const res = await fetchImpl(url);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`unpkg returned ${res.status}`);
  const body = await res.text();
  mkdirSync(cacheDir, { recursive: true });
  writeFileSync(file, body);
  return body;
}
