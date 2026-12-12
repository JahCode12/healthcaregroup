import OpenAI from "openai";

export const MODELS = {
  reasoning: "gpt-4o",
  vision: "gpt-4o",
  fast: "gpt-4o-mini",
  transcription: "whisper-1",
  embedding: "text-embedding-3-small",
} as const;

let _client: OpenAI | null = null;
export function openai(): OpenAI {
  if (!_client) {
    if (!process.env.OPENAI_API_KEY) throw new Error("OPENAI_API_KEY no configurada");
    _client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY, timeout: 45_000, maxRetries: 1 });
  }
  return _client;
}

export async function embed(texts: string[]): Promise<number[][]> {
  const res = await openai().embeddings.create({ model: MODELS.embedding, input: texts });
  return res.data.map((d) => d.embedding);
}

export function toVectorLiteral(v: number[]): string {
  return `[${v.join(",")}]`;
}
