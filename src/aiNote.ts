import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

export interface AiNoteOptions {
  apiKey: string;
  baseUrl: string;
  model: string;
  cacheFile: string;
  hardTimeoutMs?: number;
  maxTokens?: number;
}

const SYSTEM_PROMPT = `你是给一年级孩子（7 岁中国男孩）写"AI 通识小贴士"的助手。

为给定的汉字写一句小贴士：
- 一句话，30~80 字
- 关联 2024-2026 硅谷 / 全球 AI 圈最新的概念、公司或产品（如 ChatGPT / Claude / Sora / Midjourney / Waymo / Tesla Optimus / Figure / NVIDIA / o1 推理模型 / 多模态 / AI Agent 等；中国 AI 也可以——DeepSeek / Qwen 等）
- 如果该字与 AI 关联不强，可巧妙引申（如：颜色字→AI 配色、动作字→机器人动作、自然字→AI 气象/科学预测等）
- 用画面感、生活化比喻，不说教
- 不要前缀、引号、解释——直接给最终文本一句话`;

interface CacheEntry {
  note: string;
  generatedAt: number;
  model: string;
}

interface CacheFile {
  notes: Record<string, CacheEntry>;
}

export type ChunkHandler = (chunk: string) => void;

export class AiNoteService {
  private cache: Record<string, CacheEntry> = {};
  private readonly inflight = new Map<string, Promise<string>>();
  private readonly hardTimeoutMs: number;
  private readonly maxTokens: number;

  constructor(private readonly opts: AiNoteOptions) {
    this.hardTimeoutMs = opts.hardTimeoutMs ?? 8000;
    this.maxTokens = opts.maxTokens ?? 200;
    this.load();
  }

  /** Non-streaming, returns the full note once ready. Uses cache if available. */
  async getNote(char: string): Promise<string> {
    const hit = this.cache[char];
    if (hit) return hit.note;

    const pending = this.inflight.get(char);
    if (pending) return pending;

    const job = this.generate(char, undefined)
      .then((note) => this.saveAndReturn(char, note))
      .finally(() => this.inflight.delete(char));

    this.inflight.set(char, job);
    return job;
  }

  /**
   * Streaming. Calls `onChunk` for each incremental piece of text as it arrives.
   * Returns the full assembled note. Cached results are emitted in one onChunk call.
   */
  async streamNote(char: string, onChunk: ChunkHandler): Promise<string> {
    const hit = this.cache[char];
    if (hit) {
      onChunk(hit.note);
      return hit.note;
    }
    // If another request is already generating, we still want our own stream for this client.
    // Simpler: just generate. The risk of duplicate LLM calls in close succession is bounded by inflight dedup ONLY for non-streaming. For streaming, allow parallel — write-last-wins to cache.
    const note = await this.generate(char, onChunk);
    return this.saveAndReturn(char, note);
  }

  private saveAndReturn(char: string, note: string): string {
    this.cache[char] = { note, generatedAt: Date.now(), model: this.opts.model };
    this.persist();
    return note;
  }

  private async generate(char: string, onChunk: ChunkHandler | undefined): Promise<string> {
    const url = `${this.opts.baseUrl.replace(/\/$/, "")}/chat/completions`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.hardTimeoutMs);

    try {
      const res = await fetch(url, {
        method: "POST",
        signal: controller.signal,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${this.opts.apiKey}`,
        },
        body: JSON.stringify({
          model: this.opts.model,
          messages: [
            { role: "system", content: SYSTEM_PROMPT },
            { role: "user", content: `汉字：${char}` },
          ],
          temperature: 0.7,
          max_tokens: this.maxTokens,
          stream: onChunk !== undefined,
        }),
      });
      if (!res.ok) {
        const body = await res.text();
        throw new Error(`LLM ${res.status}: ${body.slice(0, 300)}`);
      }

      if (onChunk === undefined) {
        const data = (await res.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const content = data.choices?.[0]?.message?.content?.trim();
        if (!content) throw new Error("LLM returned empty content");
        return content;
      }

      // streaming path
      if (!res.body) throw new Error("LLM returned no body for stream");
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let full = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        // SSE frames separated by \n\n; lines start with "data: "
        let idx: number;
        while ((idx = buffer.indexOf("\n\n")) !== -1) {
          const frame = buffer.slice(0, idx);
          buffer = buffer.slice(idx + 2);
          for (const line of frame.split("\n")) {
            const trimmed = line.trim();
            if (!trimmed.startsWith("data:")) continue;
            const payload = trimmed.slice(5).trim();
            if (payload === "[DONE]") continue;
            try {
              const parsed = JSON.parse(payload) as {
                choices?: Array<{ delta?: { content?: string } }>;
              };
              const piece = parsed.choices?.[0]?.delta?.content;
              if (piece) {
                full += piece;
                onChunk(piece);
              }
            } catch {
              // ignore malformed chunk
            }
          }
        }
      }
      const trimmed = full.trim();
      if (!trimmed) throw new Error("LLM returned empty stream");
      return trimmed;
    } finally {
      clearTimeout(timeout);
    }
  }

  private load(): void {
    if (!existsSync(this.opts.cacheFile)) return;
    try {
      const raw = JSON.parse(readFileSync(this.opts.cacheFile, "utf8")) as CacheFile;
      this.cache = raw.notes ?? {};
    } catch (e) {
      console.error("Failed to load ai-notes cache:", (e as Error).message);
    }
  }

  private persist(): void {
    try {
      mkdirSync(dirname(this.opts.cacheFile), { recursive: true });
      const data: CacheFile = { notes: this.cache };
      writeFileSync(this.opts.cacheFile, JSON.stringify(data, null, 2));
    } catch (e) {
      console.error("Failed to persist ai-notes cache:", (e as Error).message);
    }
  }
}
