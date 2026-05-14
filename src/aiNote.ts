import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

export interface AiNoteOptions {
  apiKey: string;
  baseUrl: string;
  model: string;
  cacheFile: string;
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

export class AiNoteService {
  private cache: Record<string, CacheEntry> = {};
  private readonly inflight = new Map<string, Promise<string>>();

  constructor(private readonly opts: AiNoteOptions) {
    this.load();
  }

  async getNote(char: string): Promise<string> {
    const hit = this.cache[char];
    if (hit) return hit.note;

    const pending = this.inflight.get(char);
    if (pending) return pending;

    const job = this.generate(char)
      .then((note) => {
        this.cache[char] = { note, generatedAt: Date.now(), model: this.opts.model };
        this.persist();
        return note;
      })
      .finally(() => {
        this.inflight.delete(char);
      });

    this.inflight.set(char, job);
    return job;
  }

  private async generate(char: string): Promise<string> {
    const url = `${this.opts.baseUrl.replace(/\/$/, "")}/chat/completions`;
    const res = await fetch(url, {
      method: "POST",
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
      }),
    });
    if (!res.ok) {
      const body = await res.text();
      throw new Error(`LLM ${res.status}: ${body.slice(0, 300)}`);
    }
    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = data.choices?.[0]?.message?.content?.trim();
    if (!content) throw new Error("LLM returned empty content");
    return content;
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
