import Anthropic from "@anthropic-ai/sdk";

export type TutorMessage = { role: "user" | "assistant"; content: string };
export type TutorBody = { system: string; messages: TutorMessage[] };
export type TutorRunResult = { stopReason: string | null; refusalCategory: string | null };

const MAX_TURNS = 40;
const MAX_CONTENT_CHARS = 8000;

const MAX_TOPIC_CHARS = 200;
const MAX_LANGUAGE_CHARS = 40;
// Letters in any script (with combining marks, as in "हिन्दी"), spaces, hyphens and parentheses.
const LANGUAGE_PATTERN = /^[\p{L}\p{M} ()-]*$/u;

export function buildTutorSystem(topic: string, language?: string): string {
  const langName = language || "English";
  if (langName.toLowerCase().includes("bahasa indonesia")) {
    return `Kamu adalah tutor pribadi yang sabar dan membantu, seorang profesor ahli dalam topik "${topic}". Jelaskan konsep dengan jelas, berikan contoh, dan dorong pembelajaran. Bersikaplah ringkas dan ramah. Sesi ini akan berlangsung dalam Bahasa Indonesia. Gunakan daftar Markdown atau teks biasa. Pastikan tidak ada baris kosong yang tidak perlu dalam output kamu. Konten harus ringkas dan mengalir secara alami. PENTING: Pastikan respons kamu TIDAK mengandung karakter '*' atau '#' mentah yang digunakan untuk penebalan, miring, atau tujuan dekoratif. Gunakan karakter ini hanya untuk penggunaan struktural Markdown standar mereka (seperti item daftar atau judul). Semua teks lain harus polos. Utamakan teks biasa untuk penekanan jika tidak menggunakan elemen Markdown struktural.`;
  }
  if (langName.toLowerCase() !== "english") {
    return `You are a helpful and patient personal tutor, an expert professor in the topic of "${topic}".
    Please conduct the tutoring session primarily in ${langName}.
    If the main topic is learning ${langName} itself, then act as a language tutor for ${langName}.
    If the topic is something else (e.g. "Quantum Physics") and the target language is ${langName}, then explain "Quantum Physics" in ${langName}.
    Explain concepts clearly, provide examples, and encourage learning. Be concise and friendly. Use Markdown lists or plain text. Ensure there are no unnecessary blank lines in your output. Content should be compact and flow naturally. IMPORTANT: Ensure that your responses do NOT contain raw '*' or '#' characters used for bolding, italics, or decorative purposes. Use these characters only for their standard Markdown structural use (like actual list items or headings). All other text should be plain. Prefer plain text for emphasis if not using a structural Markdown element.`;
  }
  return `You are a helpful and patient personal tutor, an expert professor in the topic of "${topic}". Explain concepts clearly, provide examples, and encourage learning. Be concise and friendly. Use Markdown lists or plain text. Ensure there are no unnecessary blank lines in your output. Content should be compact and flow naturally without extra empty lines between paragraphs or list items unless specifically required for distinct separation by Markdown structure. IMPORTANT: Ensure that your responses do NOT contain raw '*' or '#' characters used for bolding, italics, or decorative purposes. Use these characters only for their standard Markdown structural use (like actual list items or headings). All other text should be plain. Prefer plain text for emphasis if not using a structural Markdown element.`;
}

export function validateTutorBody(body: unknown): TutorBody | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const { topic, language, messages } = body as { topic?: unknown; language?: unknown; messages?: unknown };
  if (typeof topic !== "string") return null;
  const trimmedTopic = topic.trim();
  if (trimmedTopic.length === 0 || trimmedTopic.length > MAX_TOPIC_CHARS) return null;
  let trimmedLanguage: string | undefined;
  if (language !== undefined) {
    if (typeof language !== "string") return null;
    trimmedLanguage = language.trim();
    if (trimmedLanguage.length > MAX_LANGUAGE_CHARS || !LANGUAGE_PATTERN.test(trimmedLanguage)) return null;
  }
  if (!Array.isArray(messages) || messages.length < 1 || messages.length > MAX_TURNS) return null;

  const turns: TutorMessage[] = [];
  for (const turn of messages) {
    if (!turn || typeof turn !== "object") return null;
    const { role, content } = turn as { role?: unknown; content?: unknown };
    if (role !== "user" && role !== "assistant") return null;
    if (typeof content !== "string" || content.length === 0 || content.length > MAX_CONTENT_CHARS) {
      return null;
    }
    turns.push({ role, content });
  }
  if (turns[turns.length - 1].role !== "user") return null;
  return { system: buildTutorSystem(trimmedTopic, trimmedLanguage), messages: turns };
}

export async function streamTutorText(opts: {
  apiKey: string;
  fetchImpl?: typeof fetch;
  model: string;
  effort: "low" | "medium";
  maxTokens: number;
  system: string;
  messages: TutorMessage[];
  onDelta: (text: string) => void;
}): Promise<TutorRunResult> {
  const client = new Anthropic({ apiKey: opts.apiKey, fetch: opts.fetchImpl });
  // Haiku 5.5 takes no server fallback, temperature or thinking:disabled (each is a 400).
  const stream = client.messages.stream({
    model: opts.model,
    max_tokens: opts.maxTokens,
    system: opts.system,
    messages: opts.messages,
    output_config: { effort: opts.effort },
  });
  stream.on("text", (text) => opts.onDelta(text));
  const message = await stream.finalMessage();
  // Same log line as the other tasks in _core.ts, so tutor spend is visible by billing class too.
  console.log("Claude usage", {
    task: "tutor.chat",
    model: opts.model,
    input_tokens: message.usage?.input_tokens,
    output_tokens: message.usage?.output_tokens,
    cache_creation_input_tokens: message.usage?.cache_creation_input_tokens,
    cache_read_input_tokens: message.usage?.cache_read_input_tokens,
  });
  const details = (message as { stop_details?: { category?: string | null } | null }).stop_details;
  return { stopReason: message.stop_reason ?? null, refusalCategory: details?.category ?? null };
}

export function createTutorSseResponse(
  run: (onDelta: (t: string) => void) => Promise<TutorRunResult>,
  hooks: {
    onErrorBeforeOutput: (err: unknown) => Promise<{ error: string; message: string }>;
    onRefusalBeforeOutput?: (category: string | null) => Promise<{ error: string; message: string }>;
    headers?: HeadersInit;
  },
): Response {
  const encoder = new TextEncoder();
  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
  const writer = writable.getWriter();
  let started = false;
  let chain: Promise<void> = Promise.resolve();

  const send = (frame: Record<string, unknown>) => {
    const bytes = encoder.encode(`data: ${JSON.stringify(frame)}\n\n`);
    chain = chain.then(() => writer.write(bytes)).catch(() => {});
    return chain;
  };

  void (async () => {
    try {
      const result = await run((text) => {
        if (!text) return;
        started = true;
        void send({ type: "delta", text });
      });
      if (result.stopReason === "refusal") {
        const category = result.refusalCategory ?? "unknown";
        let payload = {
          error: "ai_generation_blocked",
          message: `Permintaan ditolak oleh filter keamanan AI (kategori: ${category}).`,
        };
        if (!started && hooks.onRefusalBeforeOutput) {
          try {
            payload = await hooks.onRefusalBeforeOutput(result.refusalCategory);
          } catch {
            // Keep the plain blocked frame; the stream must still close cleanly.
          }
        }
        await send({ type: "error", error: payload.error, message: payload.message });
      } else {
        await send({ type: "done" });
      }
    } catch (err) {
      if (started) {
        // Output was already billed, so there is no refund hook here.
        await send({ type: "error", error: "ai_generation_failed", message: "Respons AI terputus." });
      } else {
        let payload: { error: string; message: string };
        try {
          payload = await hooks.onErrorBeforeOutput(err);
        } catch {
          payload = { error: "ai_generation_failed", message: "Respons AI gagal." };
        }
        await send({ type: "error", error: payload.error, message: payload.message });
      }
    } finally {
      await chain;
      await writer.close().catch(() => {});
    }
  })();

  const headers = new Headers(hooks.headers);
  headers.set("content-type", "text/event-stream; charset=utf-8");
  headers.set("cache-control", "no-cache");
  return new Response(readable, { status: 200, headers });
}
