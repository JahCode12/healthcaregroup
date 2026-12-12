/** Cliente mínimo de la Bot API de Telegram (usado para descargar archivos y como respaldo si n8n no responde). */
const API = "https://api.telegram.org";

function token(): string {
  const t = process.env.TELEGRAM_BOT_TOKEN;
  if (!t) throw new Error("TELEGRAM_BOT_TOKEN no configurado");
  return t;
}

export function hasTelegram() {
  return Boolean(process.env.TELEGRAM_BOT_TOKEN);
}

export async function tgDownloadFile(fileId: string): Promise<{ buffer: Buffer; path: string }> {
  const meta = await fetch(`${API}/bot${token()}/getFile?file_id=${encodeURIComponent(fileId)}`).then((r) => r.json());
  if (!meta.ok) throw new Error(`Telegram getFile falló: ${meta.description}`);
  const path: string = meta.result.file_path;
  const res = await fetch(`${API}/file/bot${token()}/${path}`);
  if (!res.ok) throw new Error(`Descarga Telegram falló: ${res.status}`);
  return { buffer: Buffer.from(await res.arrayBuffer()), path };
}

export async function tgSendMessage(chatId: string, text: string, buttons?: { text: string; data: string }[][]) {
  const body: Record<string, unknown> = { chat_id: chatId, text: text.slice(0, 4000) };
  if (buttons) body.reply_markup = { inline_keyboard: buttons.map((row) => row.map((b) => ({ text: b.text, callback_data: b.data }))) };
  const res = await fetch(`${API}/bot${token()}/sendMessage`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  }).then((r) => r.json());
  if (!res.ok) throw new Error(`Telegram sendMessage falló: ${res.description}`);
  return res;
}

export async function tgGetMe() {
  const res = await fetch(`${API}/bot${token()}/getMe`, { signal: AbortSignal.timeout(4000) }).then((r) => r.json());
  return res.ok ? (res.result as { username: string; first_name: string }) : null;
}
