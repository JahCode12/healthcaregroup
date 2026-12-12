/**
 * Migra el esquema, vectoriza la base de conocimiento (text-embedding-3-small) y carga el escenario Demoday.
 * Uso: npm run db:setup
 */
import { config } from "dotenv";
config({ path: ".env.local" });
import { readFileSync } from "fs";
import { createHash } from "crypto";
import { neon } from "@neondatabase/serverless";
import OpenAI from "openai";
import { KB_DOCS } from "../src/lib/kb";
import { resetDemoScenario } from "../src/lib/seed";

async function main() {
  const sql = neon(process.env.DATABASE_URL!);
  console.log("1/3 Migrando esquema…");
  const schema = readFileSync("db/schema.sql", "utf8");
  // Divide respetando bloques $$ … $$ de funciones plpgsql
  const statements: string[] = [];
  let buf = "";
  let inDollar = false;
  for (const line of schema.split("\n")) {
    if (line.trim().startsWith("--") && !inDollar) continue;
    buf += line + "\n";
    const count = (line.match(/\$\$/g) ?? []).length;
    if (count % 2 === 1) inDollar = !inDollar;
    if (!inDollar && line.trim().endsWith(";")) {
      statements.push(buf.trim());
      buf = "";
    }
  }
  for (const s of statements) await sql.query(s);
  console.log(`   ${statements.length} sentencias OK`);

  console.log("2/3 Vectorizando base de conocimiento…");
  const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
  const pending = [];
  for (const d of KB_DOCS) {
    const hash = createHash("sha256").update(d.title + d.content).digest("hex");
    const exists = await sql.query("SELECT 1 FROM knowledge_base_chunks WHERE content_hash=$1", [hash]);
    if (!exists.length) pending.push({ ...d, hash });
  }
  if (pending.length) {
    const emb = await openai.embeddings.create({ model: "text-embedding-3-small", input: pending.map((d) => `${d.title}\n${d.content}`) });
    await sql.query("DELETE FROM knowledge_base_chunks WHERE doc_id = ANY($1)", [pending.map((d) => d.doc_id)]);
    for (let i = 0; i < pending.length; i++) {
      const d = pending[i];
      await sql.query(
        "INSERT INTO knowledge_base_chunks (doc_id,title,category,content,content_hash,embedding) VALUES ($1,$2,$3,$4,$5,$6::vector)",
        [d.doc_id, d.title, d.category, d.content, d.hash, `[${emb.data[i].embedding.join(",")}]`],
      );
    }
  }
  console.log(`   ${pending.length} chunks nuevos vectorizados (${KB_DOCS.length} en total)`);

  console.log("3/3 Cargando escenario Demoday…");
  const r = await resetDemoScenario();
  console.log("   ", r);
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
