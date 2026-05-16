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

const SYSTEM_PROMPT = `你是给一年级中国小学生（7 岁）写汉字卡片的助手。

输入：一个汉字。输出：严格按下面 5 行格式，每行一条，无前缀、无引号、无 JSON、无解释。

第 1 行：3 个最常见的组词，用「·」分隔。选最简单常用的（教材或日常生活能见到的）。
第 2 行：部首字 · 结构。结构必须是这几种之一：独体 / 上下 / 左右 / 上中下 / 左中右 / 半包围 / 全包围 / 品字。例：夕 · 上下。
第 3 行：一句话释义。≤25 字，用 7 岁孩子能懂的口语，不要字典体（不要"指…""谓…"）。直接讲是什么。
第 4 行：一句例句。≤20 字，要让该字明显出现在句中，最好用第一行任一组词。
第 5 行：一句 AI 通识小贴士。30~70 字。要：
- 以第一行某一组词开头作为桥梁
- 联系 2024-2026 真实存在的 AI 公司或产品（ChatGPT / Claude / Sora / Veo / Midjourney / Waymo / Tesla Optimus / Figure / NVIDIA / DeepSeek / Qwen / o1 推理 等）
- 画面感，不说教，不要"小朋友"之类称呼

示例（汉字：梦）：
做梦·美梦·梦想
夕 · 上下
睡觉时脑子里出现的画面。
昨晚我做了一个甜甜的美梦。
做梦的画面像 OpenAI 的 Sora 给你生成的视频——你说一句话，它一秒拍出来一个故事。

示例（汉字：飞）：
飞机·起飞·飞行
飞 · 独体
鸟或东西在空中移动。
小鸟在天上飞来飞去。
飞机的自动驾驶越来越靠 AI——波音的系统几秒看完几千条仪表数据，比飞行员还快。`;

interface CacheEntry {
  words: string[];
  radical?: string;
  structure?: string;
  meaning?: string;
  example?: string;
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
  onMeta?: (meta: { radical?: string; structure?: string }) => void;
  onMeaning?: (meaning: string) => void;
  onExample?: (example: string) => void;
  onChunk: (chunk: string) => void;
}

export interface NoteResult {
  words: string[];
  radical?: string;
  structure?: string;
  meaning?: string;
  example?: string;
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

  /** Streaming: emits words/meta/meaning/example once each, then chunk events for the AI tip. */
  async streamNote(char: string, cb: StreamCallbacks): Promise<NoteResult> {
    const hit = this.cache[char];
    if (hit) {
      cb.onWords(hit.words);
      if (cb.onMeta && (hit.radical || hit.structure)) {
        cb.onMeta({ radical: hit.radical, structure: hit.structure });
      }
      if (cb.onMeaning && hit.meaning) cb.onMeaning(hit.meaning);
      if (cb.onExample && hit.example) cb.onExample(hit.example);
      cb.onChunk(hit.note);
      return { words: hit.words, radical: hit.radical, structure: hit.structure, meaning: hit.meaning, example: hit.example, note: hit.note };
    }
    const result = await this.generate(char, cb);
    return this.saveAndReturn(char, result);
  }

  private saveAndReturn(char: string, result: NoteResult): NoteResult {
    this.cache[char] = {
      words: result.words,
      radical: result.radical,
      structure: result.structure,
      meaning: result.meaning,
      example: result.example,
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

      // streaming: parse 5 lines incrementally
      // line 1: words (·)
      // line 2: radical · structure
      // line 3: meaning
      // line 4: example
      // line 5+: AI note (streamed as chunks)
      if (!res.body) throw new Error("LLM returned no body for stream");
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";        // SSE frame buffer
      let raw = "";           // assembled LLM content
      let lineIdx = 0;        // 0=words, 1=meta, 2=meaning, 3=example, 4=note
      let words: string[] = [];
      let radical: string | undefined;
      let structure: string | undefined;
      let meaning: string | undefined;
      let example: string | undefined;
      let noteAccum = "";

      const finalizeLine = (text: string) => {
        const t = text.trim();
        if (lineIdx === 0) {
          words = parseWordsLine(t);
          cb.onWords(words);
        } else if (lineIdx === 1) {
          const meta = parseMetaLine(t);
          radical = meta.radical; structure = meta.structure;
          if (cb.onMeta && (radical || structure)) cb.onMeta({ radical, structure });
        } else if (lineIdx === 2) {
          meaning = t;
          if (cb.onMeaning && meaning) cb.onMeaning(meaning);
        } else if (lineIdx === 3) {
          example = t;
          if (cb.onExample && example) cb.onExample(example);
        }
        lineIdx++;
      };

      const consume = (piece: string) => {
        raw += piece;
        // If we've already started the note line, stream chunks directly
        if (lineIdx >= 4) {
          noteAccum += piece;
          cb.onChunk(piece);
          return;
        }
        // Otherwise scan raw for newlines and finalize lines as they complete
        while (lineIdx < 4) {
          const nl = raw.indexOf("\n");
          if (nl === -1) return;
          finalizeLine(raw.slice(0, nl));
          raw = raw.slice(nl + 1);
          if (lineIdx >= 4 && raw) {
            // remainder belongs to note line
            noteAccum += raw;
            cb.onChunk(raw);
            raw = "";
          }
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
              if (piece) consume(piece);
            } catch {
              // ignore malformed chunk
            }
          }
        }
      }

      // Stream done — handle stragglers: if we never finished line 1 (no newline ever), split the raw text by lines
      if (lineIdx < 4) {
        const rest = raw;
        raw = "";
        for (const seg of rest.split("\n")) {
          if (lineIdx < 4) finalizeLine(seg);
          else { noteAccum += (noteAccum ? "\n" : "") + seg; cb.onChunk(seg); }
        }
      }

      return {
        words,
        radical,
        structure,
        meaning,
        example,
        note: noteAccum.trim(),
      };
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
        const e = v as CacheEntry;
        this.cache[k] = {
          words: Array.isArray(e.words) ? e.words : [],
          radical: e.radical,
          structure: e.structure,
          meaning: e.meaning,
          example: e.example,
          note: e.note ?? "",
          generatedAt: e.generatedAt ?? 0,
          model: e.model ?? "",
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
  const lines = text.split("\n").map((l) => l.trim());
  const words = parseWordsLine(lines[0] || "");
  const meta = parseMetaLine(lines[1] || "");
  const meaning = lines[2] || undefined;
  const example = lines[3] || undefined;
  const note = lines.slice(4).join("\n").trim();
  return { words, radical: meta.radical, structure: meta.structure, meaning, example, note };
}

function parseMetaLine(line: string): { radical?: string; structure?: string } {
  const parts = line.split(/[·•・\s|,，]+/).map((s) => s.trim()).filter(Boolean);
  return { radical: parts[0], structure: parts[1] };
}
