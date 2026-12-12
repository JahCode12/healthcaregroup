import { toFile } from "openai";
import { openai, MODELS } from "../openai";

export async function transcribeAudio(buffer: Buffer, mime = "audio/ogg", filename = "nota.ogg") {
  const t0 = Date.now();
  const file = await toFile(buffer, filename, { type: mime });
  const res = await openai().audio.transcriptions.create({
    model: MODELS.transcription,
    file,
    language: "es",
    prompt: "Paciente de terapia física en Lima, Perú. Términos: fisioterapia, SOAT, EPS, Comas, San Juan de Lurigancho, sesiones, dolor, rodilla, columna, ACV.",
  });
  return { text: res.text.trim(), ms: Date.now() - t0 };
}

export interface OrderExtraction {
  doc_type: "orden_medica" | "soat" | "carta_garantia_eps" | "desconocido";
  patient_name: string | null;
  patient_dni: string | null;
  diagnosis: string | null;
  cie10: string | null;
  required_specialty: "trauma" | "neuro" | "pediatria" | null;
  sessions_prescribed: number | null;
  physician_name: string | null;
  physician_cmp: string | null;
  issue_date: string | null;
  insurer: string | null;
  policy_number: string | null;
  accident_date: string | null;
  authorized_sessions: number | null;
  copay_pct: number | null;
  has_stamp: boolean;
  has_signature: boolean;
  legibility_score: number;
  missing_or_illegible_fields: string[];
  observations: string;
}

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  properties: {
    doc_type: { type: "string", enum: ["orden_medica", "soat", "carta_garantia_eps", "desconocido"] },
    patient_name: { type: ["string", "null"] },
    patient_dni: { type: ["string", "null"] },
    diagnosis: { type: ["string", "null"], description: "Diagnóstico tal como lo escribió el médico" },
    cie10: { type: ["string", "null"] },
    required_specialty: { type: ["string", "null"], enum: ["trauma", "neuro", "pediatria", null] },
    sessions_prescribed: { type: ["integer", "null"] },
    physician_name: { type: ["string", "null"] },
    physician_cmp: { type: ["string", "null"] },
    issue_date: { type: ["string", "null"] },
    insurer: { type: ["string", "null"] },
    policy_number: { type: ["string", "null"] },
    accident_date: { type: ["string", "null"] },
    authorized_sessions: { type: ["integer", "null"] },
    copay_pct: { type: ["number", "null"] },
    has_stamp: { type: "boolean" },
    has_signature: { type: "boolean" },
    legibility_score: { type: "number", description: "0 a 1. Menor a 0.6 si el texto clave no se puede leer con certeza" },
    missing_or_illegible_fields: { type: "array", items: { type: "string" } },
    observations: { type: "string" },
  },
  required: [
    "doc_type", "patient_name", "patient_dni", "diagnosis", "cie10", "required_specialty", "sessions_prescribed",
    "physician_name", "physician_cmp", "issue_date", "insurer", "policy_number", "accident_date", "authorized_sessions",
    "copay_pct", "has_stamp", "has_signature", "legibility_score", "missing_or_illegible_fields", "observations",
  ],
} as const;

export async function analyzeMedicalDocument(imageDataUrl: string) {
  const t0 = Date.now();
  const res = await openai().chat.completions.create({
    model: MODELS.vision,
    temperature: 0,
    response_format: { type: "json_schema", json_schema: { name: "medical_document", strict: true, schema: SCHEMA as never } },
    messages: [
      {
        role: "system",
        content:
          "Eres un verificador documental de admisión de un centro de terapia física en Lima, Perú. Extrae SOLO lo que se lee en la imagen; " +
          "no inventes datos. Si un campo no es legible o no existe, usa null y agrégalo a missing_or_illegible_fields. " +
          "Evalúa con rigor la legibilidad (imagen borrosa, cortada o de baja resolución => legibility_score < 0.6). " +
          "has_stamp = hay sello médico visible; has_signature = hay firma visible. Mapea la especialidad: lesiones musculoesqueléticas/post-operatorio/fractura => trauma; " +
          "ACV, parálisis facial, Parkinson, neuropatía => neuro; niños, lenguaje, estimulación temprana => pediatria.",
      },
      {
        role: "user",
        content: [
          { type: "text", text: "Analiza este documento (orden médica, constancia SOAT o carta de garantía EPS)." },
          { type: "image_url", image_url: { url: imageDataUrl, detail: "high" } },
        ],
      },
    ],
  });
  const json = JSON.parse(res.choices[0].message.content ?? "{}") as OrderExtraction;
  return { extraction: json, ms: Date.now() - t0, usage: res.usage };
}
