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

const SYSTEM_PROMPT = `你是给一年级中国小男孩（7 岁）写汉字小科普的助手。

输入：一个汉字。输出：严格按下面两行格式。

第一行：3 个最常见的组词，用「·」分隔。要选最简单常用的（最好是教材或日常生活里能见到的）。例如：舞台·操作台·站台
第二行：从这 3 个词中挑一个最适合的，写一句让孩子明白这个词跟"AI / 互联网 / 机器人 / 编程"的最新关系的话。30~70 字。要：
- 明确以"组词1（你挑的那个）"开头作为桥梁
- 联系 2024-2026 真实存在的 AI 公司或产品（ChatGPT / Claude / Sora / Veo / Midjourney / Waymo / Tesla Optimus / Figure / NVIDIA / DeepSeek / Qwen / o1 推理 等）
- 有画面感，不说教
- 不要"小朋友"之类的称呼

格式要求：严格只输出两行，无前缀、无引号、无 JSON、无解释。第一行末尾换行后立即开始第二行。

示例 1（汉字：台）：
舞台·操作台·站台
舞台是给演员表演的地方。现在 OpenAI 的 Sora 一秒就能拍出有人在大舞台上跳舞的视频，连服装和灯光都自动配齐。

示例 2（汉字：飞）：
飞机·飞行·起飞
飞机起飞前的航线检查越来越多交给 AI 来做。波音用的系统能在几秒里看完几千条仪表数据，比飞行员检查得还快。`;

interface CacheEntry {
  words: string[];
  note: string;
  generatedAt: number;
  model: string;
}

interface RejectedEntry {
  char: string;
  note: string;
  rejectedAt: number;
}

interface CacheFile {
  notes: Record<string, CacheEntry>;
  rejected?: RejectedEntry[];
}

export interface StreamCallbacks {
  onWords: (words: string[]) => void;
  onChunk: (chunk: string) => void;
}

export interface NoteResult {
  words: string[];
  note: string;
}

export class AiNoteService {
  private cache: Record<string, CacheEntry> = {};
  private rejected: RejectedEntry[] = [];
  private readonly hardTimeoutMs: number;
  private readonly maxTokens: number;

  constructor(private readonly opts: AiNoteOptions) {
    this.hardTimeoutMs = opts.hardTimeoutMs ?? 8000;
    this.maxTokens = opts.maxTokens ?? 220;
    this.load();
  }

  /** Non-streaming, returns the full result once ready. Uses cache if available. */
  async getNote(char: string): Promise<NoteResult> {
    const hit = this.cache[char];
    if (hit) return { words: hit.words, note: hit.note };
    const result = await this.generate(char, undefined);
    return this.saveAndReturn(char, result);
  }

  /** Streaming with separate callbacks for words (line 1) and AI tip chunks (line 2). */
  async streamNote(char: string, cb: StreamCallbacks): Promise<NoteResult> {
    const hit = this.cache[char];
    if (hit) {
      cb.onWords(hit.words);
      cb.onChunk(hit.note);
      return { words: hit.words, note: hit.note };
    }
    const result = await this.generate(char, cb);
    return this.saveAndReturn(char, result);
  }

  private saveAndReturn(char: string, result: NoteResult): NoteResult {
    this.cache[char] = {
      words: result.words,
      note: result.note,
      generatedAt: Date.now(),
      model: this.opts.model,
    };
    this.persist();
    return result;
  }

  /** Mark current cached note for `char` as rejected. Next call will regenerate, with prior bad samples shown in prompt. */
  rejectNote(char: string): { ok: true; rejectedCount: number } {
    const hit = this.cache[char];
    if (hit && hit.note) {
      this.rejected.unshift({ char, note: hit.note, rejectedAt: Date.now() });
      this.rejected = this.rejected.slice(0, 30);
      delete this.cache[char];
      this.persist();
    }
    return { ok: true, rejectedCount: this.rejected.length };
  }

  private buildSystemPrompt(): string {
    if (this.rejected.length === 0) return SYSTEM_PROMPT;
    const samples = this.rejected.slice(0, 5)
      .map((r) => `- 「${r.char}」 → ${r.note}`)
      .join("\n");
    return `${SYSTEM_PROMPT}\n\n以下是家长标记为"不合适"的过往示例，请避免类似风格 / 暴力 / 政治敏感 / 难懂的术语堆砌：\n${samples}`;
  }

  private async generate(char: string, cb: StreamCallbacks | undefined): Promise<NoteResult> {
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
            { role: "system", content: this.buildSystemPrompt() },
            { role: "user", content: `汉字：${char}` },
          ],
          temperature: 0.7,
          max_tokens: this.maxTokens,
          stream: cb !== undefined,
        }),
      });
      if (!res.ok) {
        const body = await res.text();
        throw new Error(`LLM ${res.status}: ${body.slice(0, 300)}`);
      }

      if (cb === undefined) {
        const data = (await res.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const content = data.choices?.[0]?.message?.content?.trim() ?? "";
        return splitResponse(content);
      }

      // streaming: extract first line as words, stream remainder as ai chunks
      if (!res.body) throw new Error("LLM returned no body for stream");
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let assembled = "";
      let wordsEmitted = false;
      let wordsList: string[] = [];
      let noteAccum = "";

      const tryEmitWords = () => {
        if (wordsEmitted) return;
        const nl = assembled.indexOf("\n");
        if (nl === -1) return;
        const wordsLine = assembled.slice(0, nl).trim();
        wordsList = parseWordsLine(wordsLine);
        cb.onWords(wordsList);
        wordsEmitted = true;
        // anything after newline starts the note
        const rest = assembled.slice(nl + 1);
        if (rest) {
          noteAccum += rest;
          cb.onChunk(rest);
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let idx: number;
        while ((idx = buffer.indexOf("\n\n")) !== -1) {
          const frame = buffer.slice(0, idx);
          buffer = buffer.slice(idx + 2);
          for (const line of frame.split("\n")) {
            const t = line.trim();
            if (!t.startsWith("data:")) continue;
            const payload = t.slice(5).trim();
            if (payload === "[DONE]") continue;
            try {
              const parsed = JSON.parse(payload) as {
                choices?: Array<{ delta?: { content?: string } }>;
              };
              const piece = parsed.choices?.[0]?.delta?.content;
              if (!piece) continue;
              if (!wordsEmitted) {
                assembled += piece;
                tryEmitWords();
              } else {
                noteAccum += piece;
                cb.onChunk(piece);
              }
            } catch {
              // ignore malformed chunk
            }
          }
        }
      }

      // edge case: stream ended without ever seeing newline (LLM put everything on one line)
      if (!wordsEmitted) {
        const fallback = splitResponse(assembled);
        cb.onWords(fallback.words);
        cb.onChunk(fallback.note);
        return fallback;
      }

      const trimmed = noteAccum.trim();
      if (!trimmed) {
        return { words: wordsList, note: "" };
      }
      return { words: wordsList, note: trimmed };
    } finally {
      clearTimeout(timeout);
    }
  }

  private load(): void {
    if (!existsSync(this.opts.cacheFile)) return;
    try {
      const raw = JSON.parse(readFileSync(this.opts.cacheFile, "utf8")) as CacheFile;
      const incoming = raw.notes ?? {};
      // backward compat: old entries had only `note` field; default `words` to []
      for (const [k, v] of Object.entries(incoming)) {
        this.cache[k] = {
          words: Array.isArray((v as CacheEntry).words) ? (v as CacheEntry).words : [],
          note: (v as CacheEntry).note ?? "",
          generatedAt: (v as CacheEntry).generatedAt ?? 0,
          model: (v as CacheEntry).model ?? "",
        };
      }
      if (Array.isArray(raw.rejected)) this.rejected = raw.rejected;
    } catch (e) {
      console.error("Failed to load ai-notes cache:", (e as Error).message);
    }
  }

  private persist(): void {
    try {
      mkdirSync(dirname(this.opts.cacheFile), { recursive: true });
      const data: CacheFile = { notes: this.cache, rejected: this.rejected };
      writeFileSync(this.opts.cacheFile, JSON.stringify(data, null, 2));
    } catch (e) {
      console.error("Failed to persist ai-notes cache:", (e as Error).message);
    }
  }
}

function parseWordsLine(line: string): string[] {
  return line
    .split(/[·•・\s|,，]+/)
    .map((w) => w.trim())
    .filter((w) => w.length > 0 && w.length <= 6)
    .slice(0, 3);
}

function splitResponse(text: string): NoteResult {
  const trimmed = text.trim();
  const nl = trimmed.indexOf("\n");
  if (nl === -1) {
    // No newline — treat whole thing as note, no words
    return { words: [], note: trimmed };
  }
  return {
    words: parseWordsLine(trimmed.slice(0, nl)),
    note: trimmed.slice(nl + 1).trim(),
  };
}
