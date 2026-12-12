/**
 * Genera las 3 imágenes de órdenes médicas de prueba (FICTICIAS, con marca de agua de demo) en /public/sample-orders.
 * Uso: npx tsx scripts/make-sample-orders.ts
 */
import sharp from "sharp";
import { mkdirSync } from "fs";
import path from "path";

const OUT = path.join(process.cwd(), "public", "sample-orders");
mkdirSync(OUT, { recursive: true });

const W = 1000;
const H = 1300;
const hand = "Segoe Script, Comic Sans MS, cursive";
const print = "Arial, Helvetica, sans-serif";

function esc(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
}

function stamp(cx: number, cy: number, l1: string, l2: string, l3: string, color = "#1d3fa8") {
  return `<g opacity="0.78" transform="rotate(-12 ${cx} ${cy})">
    <circle cx="${cx}" cy="${cy}" r="92" fill="none" stroke="${color}" stroke-width="5"/>
    <circle cx="${cx}" cy="${cy}" r="78" fill="none" stroke="${color}" stroke-width="2"/>
    <text x="${cx}" y="${cy - 18}" font-family="${print}" font-size="17" font-weight="bold" fill="${color}" text-anchor="middle">${esc(l1)}</text>
    <text x="${cx}" y="${cy + 8}" font-family="${print}" font-size="15" fill="${color}" text-anchor="middle">${esc(l2)}</text>
    <text x="${cx}" y="${cy + 32}" font-family="${print}" font-size="17" font-weight="bold" fill="${color}" text-anchor="middle">${esc(l3)}</text>
  </g>`;
}

const signature = (x: number, y: number) =>
  `<path d="M${x} ${y} c 20 -60, 40 40, 60 -10 s 30 -50, 50 10 s 25 30, 45 -25 s 20 10, 60 5 m -190 20 c 60 -5, 120 -8, 200 -2" fill="none" stroke="#0b1f5c" stroke-width="3.2" stroke-linecap="round"/>`;

const watermark = `<text x="${W / 2}" y="${H / 2}" font-family="${print}" font-size="54" fill="#c8102e" opacity="0.10" text-anchor="middle" transform="rotate(-30 ${W / 2} ${H / 2})">DOCUMENTO FICTICIO — DEMO ACADÉMICA</text>`;

function line(label: string, value: string, y: number, handwritten = true) {
  return `<text x="70" y="${y}" font-family="${print}" font-size="22" fill="#333">${esc(label)}</text>
  <line x1="${70 + label.length * 11.5}" y1="${y + 6}" x2="930" y2="${y + 6}" stroke="#999" stroke-width="1"/>
  <text x="${80 + label.length * 11.5}" y="${y - 2}" font-family="${handwritten ? hand : print}" font-size="${handwritten ? 26 : 22}" fill="#0b1f5c">${esc(value)}</text>`;
}

function paper(inner: string, tint = "#fdfcf7") {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
  <rect width="100%" height="100%" fill="${tint}"/>
  <rect x="30" y="30" width="${W - 60}" height="${H - 60}" fill="none" stroke="#2b5d8a" stroke-width="3"/>
  ${inner}
  ${watermark}
  </svg>`;
}

const ordenTrauma = paper(`
  <text x="70" y="105" font-family="${print}" font-size="34" font-weight="bold" fill="#2b5d8a">Dr. Ricardo Salinas Paucar</text>
  <text x="70" y="140" font-family="${print}" font-size="21" fill="#2b5d8a">Traumatología y Ortopedia · CMP 045812 · RNE 023114</text>
  <text x="70" y="168" font-family="${print}" font-size="18" fill="#555">Consultorio: Av. Universitaria 6321, Los Olivos · Telf. (01) 000-0000</text>
  <line x1="60" y1="190" x2="940" y2="190" stroke="#2b5d8a" stroke-width="2"/>
  <text x="${W / 2}" y="245" font-family="${print}" font-size="32" font-weight="bold" fill="#222" text-anchor="middle">ORDEN MÉDICA DE TERAPIA FÍSICA</text>
  ${line("Paciente:", "Juan Pablo Ccori Huaranga", 320)}
  ${line("DNI:", "4•••••58", 380)}
  ${line("Edad:", "35 años", 440)}
  ${line("Fecha:", "02/12/2026", 500)}
  ${line("Diagnóstico:", "Post-operatorio reconstrucción LCA", 580)}
  <text x="80" y="635" font-family="${hand}" font-size="26" fill="#0b1f5c">rodilla derecha (CIE-10 S83.5) — 3 semanas post-qx</text>
  ${line("Indicación:", "Fisioterapia y rehabilitación", 710)}
  ${line("N.° de sesiones:", "10 (diez) sesiones", 770)}
  ${line("Frecuencia:", "3 veces por semana", 830)}
  ${line("Observaciones:", "Fortalecimiento cuádriceps, propiocepción", 890)}
  ${signature(560, 1090)}
  <line x1="520" y1="1120" x2="900" y2="1120" stroke="#333" stroke-width="1.5"/>
  <text x="710" y="1150" font-family="${print}" font-size="18" fill="#333" text-anchor="middle">Firma y sello del médico tratante</text>
  ${stamp(330, 1080, "Dr. RICARDO SALINAS P.", "TRAUMATOLOGÍA", "CMP 045812")}
`);

const soat = paper(
  `
  <rect x="30" y="30" width="${W - 60}" height="120" fill="#0f4c81"/>
  <text x="70" y="85" font-family="${print}" font-size="30" font-weight="bold" fill="#fff">Centro Médico San Martín de Porres</text>
  <text x="70" y="125" font-family="${print}" font-size="20" fill="#dbe9f6">Servicio de Emergencia · Av. Túpac Amaru Km 11, Comas</text>
  <text x="${W / 2}" y="215" font-family="${print}" font-size="29" font-weight="bold" fill="#0f4c81" text-anchor="middle">ORDEN DE ATENCIÓN — ACCIDENTE DE TRÁNSITO (SOAT)</text>
  ${line("Aseguradora SOAT:", "Pacífico Seguros", 290, false)}
  ${line("N.° de póliza SOAT:", "7012-0458-2291", 345, false)}
  ${line("Placa del vehículo:", "B7K-482 (motocicleta)", 400, false)}
  ${line("Fecha del accidente:", "28/11/2026", 455, false)}
  ${line("Denuncia policial:", "Comisaría Santa Luzmila N.° 1187-2026", 510, false)}
  ${line("Paciente:", "Juan Pablo Ccori Huaranga", 585)}
  ${line("DNI:", "4•••••58", 640)}
  ${line("Diagnóstico:", "Fractura de radio distal izquierdo", 715)}
  <text x="80" y="768" font-family="${hand}" font-size="26" fill="#0b1f5c">(CIE-10 S52.5) post-inmovilización con yeso 4 semanas</text>
  ${line("Indicación:", "Terapia física y rehabilitación", 840)}
  ${line("N.° de sesiones:", "10 sesiones", 895)}
  ${line("Médico tratante:", "Dra. Carmen Rosa Villegas Ortiz", 950)}
  ${line("CMP:", "052317", 1005, false)}
  ${signature(570, 1150)}
  <line x1="520" y1="1180" x2="900" y2="1180" stroke="#333" stroke-width="1.5"/>
  <text x="710" y="1210" font-family="${print}" font-size="18" fill="#333" text-anchor="middle">Firma y sello</text>
  ${stamp(310, 1135, "Dra. CARMEN VILLEGAS O.", "MEDICINA DE EMERGENCIA", "CMP 052317", "#7a1fa2")}
`,
  "#fbfdff",
);

const borrosa = paper(`
  <text x="70" y="105" font-family="${print}" font-size="30" font-weight="bold" fill="#2b5d8a">Policlínico Parroquial</text>
  <text x="70" y="140" font-family="${print}" font-size="20" fill="#2b5d8a">Consulta externa</text>
  <text x="${W / 2}" y="230" font-family="${print}" font-size="30" font-weight="bold" fill="#222" text-anchor="middle">RECETA / ORDEN</text>
  <text x="80" y="330" font-family="${hand}" font-size="30" fill="#0b1f5c">Pcte: Mar... Hu.... R...</text>
  <text x="80" y="420" font-family="${hand}" font-size="30" fill="#0b1f5c">Dx: lumb... c/ irrad ... (?)</text>
  <text x="80" y="510" font-family="${hand}" font-size="30" fill="#0b1f5c">TF x ... ses.   AF + ...</text>
  <text x="80" y="600" font-family="${hand}" font-size="30" fill="#0b1f5c">c/ ... días</text>
  <path d="M600 900 c 30 -40, 50 20, 90 -15" fill="none" stroke="#0b1f5c" stroke-width="2"/>
`);

async function main() {
  await sharp(Buffer.from(ordenTrauma)).png().toFile(path.join(OUT, "orden-trauma.png"));
  await sharp(Buffer.from(soat)).png().toFile(path.join(OUT, "soat-accidente.png"));
  // Borrosa: desenfoque fuerte + recorte + baja resolución (simula foto de celular mal tomada)
  const blurred = await sharp(Buffer.from(borrosa)).resize(520).blur(2.4).modulate({ brightness: 0.82 }).png().toBuffer();
  await sharp(blurred).extract({ left: 0, top: 50, width: 520, height: 520 }).resize(700).png().toFile(path.join(OUT, "orden-borrosa.png"));
  console.log("Imágenes generadas en", OUT);
}
main();
