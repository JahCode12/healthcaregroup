import sharp from "sharp";

export async function thumbFromBuffer(buf: Buffer): Promise<string> {
  const out = await sharp(buf).rotate().resize({ width: 520, withoutEnlargement: true }).jpeg({ quality: 70 }).toBuffer();
  return `data:image/jpeg;base64,${out.toString("base64")}`;
}

export function dataUrlToBuffer(dataUrl: string): { buffer: Buffer; mime: string } {
  const m = dataUrl.match(/^data:([^;]+);base64,(.*)$/);
  if (!m) throw new Error("data URL inválida");
  return { mime: m[1], buffer: Buffer.from(m[2], "base64") };
}

/** Normaliza cualquier imagen (HEIC no, pero sí PNG/JPEG/WebP) a JPEG apto para Vision. */
export async function visionDataUrl(buf: Buffer): Promise<string> {
  const out = await sharp(buf).rotate().resize({ width: 1600, withoutEnlargement: true }).jpeg({ quality: 88 }).toBuffer();
  return `data:image/jpeg;base64,${out.toString("base64")}`;
}
