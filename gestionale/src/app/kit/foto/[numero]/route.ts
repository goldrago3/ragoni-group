// Foto finte per la galleria del campionario: disegni SVG di stanze, generati al volo.
// Nessun file da caricare e nessuna foto di case vere.
import { kitAttivo } from "../../guardia";

const DISEGNI = [
  // Soggiorno con finestra
  `<path d="M60 40 L140 90 L140 300 L60 360 Z M340 40 L260 90 L260 300 L340 360 Z" fill="#dcdad4"/>
   <path d="M60 40 L340 40 L260 90 L140 90 Z" fill="#e8e6e1"/><path d="M60 360 L340 360 L260 300 L140 300 Z" fill="#c9c6bf"/>
   <rect x="170" y="125" width="60" height="95" fill="#f7f6f3" stroke="#000" stroke-width="2"/><path d="M200 125 V220 M170 172 H230" stroke="#000" stroke-width="1.5"/>`,
  // Bagno
  `<rect x="40" y="40" width="320" height="260" fill="#e3e1dc"/><path d="M40 300 H360 V360 H40 Z" fill="#cfccc5"/>
   <path d="M40 220 H360" stroke="#000" stroke-width="1"/><path d="M60 230 h120 v40 q0 20 -20 20 h-80 q-20 0 -20 -20 z" fill="#f7f6f3" stroke="#000" stroke-width="2"/>
   <rect x="250" y="110" width="70" height="90" fill="#f7f6f3" stroke="#000" stroke-width="2"/><circle cx="285" cy="235" r="18" fill="#f7f6f3" stroke="#000" stroke-width="2"/>`,
  // Facciata
  `<rect x="0" y="0" width="400" height="400" fill="#e8e6e1"/><rect x="90" y="70" width="220" height="290" fill="#d6d3cc" stroke="#000" stroke-width="2"/>
   <g fill="#f7f6f3" stroke="#000" stroke-width="1.5"><rect x="115" y="100" width="40" height="55"/><rect x="180" y="100" width="40" height="55"/><rect x="245" y="100" width="40" height="55"/>
   <rect x="115" y="185" width="40" height="55"/><rect x="180" y="185" width="40" height="55"/><rect x="245" y="185" width="40" height="55"/><rect x="180" y="275" width="40" height="85"/></g>`,
  // Cucina
  `<rect x="40" y="40" width="320" height="320" fill="#e3e1dc"/><rect x="40" y="230" width="320" height="130" fill="#cfccc5"/>
   <g fill="#f7f6f3" stroke="#000" stroke-width="1.5"><rect x="60" y="240" width="70" height="100"/><rect x="135" y="240" width="70" height="100"/><rect x="210" y="240" width="70" height="100"/>
   <rect x="60" y="80" width="100" height="70"/><rect x="170" y="80" width="100" height="70"/></g><path d="M40 230 H360" stroke="#000" stroke-width="2"/>`,
  // Pianta
  `<rect x="0" y="0" width="400" height="400" fill="#f3f3f1"/><g fill="none" stroke="#000"><path d="M50 50 H350 V350 H50 Z" stroke-width="6"/>
   <path d="M200 50 V170 M200 220 V350 M50 200 H140 M180 200 H200 M200 260 H350" stroke-width="4"/></g>
   <g fill="#5c5c5c" font-family="Arial, sans-serif" font-size="16"><text x="90" y="130">Camera</text><text x="245" y="160">Soggiorno</text><text x="90" y="280">Bagno</text><text x="250" y="310">Cucina</text></g>`,
  // Umidità sotto la finestra
  `<rect x="0" y="0" width="400" height="400" fill="#e6e4df"/><rect x="130" y="70" width="140" height="150" fill="#f7f6f3" stroke="#000" stroke-width="2"/>
   <path d="M120 240 q40 30 80 10 q50 -20 90 20 q-10 60 -90 70 q-90 0 -80 -100 z" fill="#b8b4aa"/><path d="M60 330 H340" stroke="#000" stroke-width="1"/>`,
];

export async function GET(_richiesta: Request, { params }: { params: Promise<{ numero: string }> }) {
  if (!kitAttivo()) return new Response("Non trovato", { status: 404 });
  const { numero } = await params;
  const indice = Math.abs(Number.parseInt(numero, 10) || 0) % DISEGNI.length;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600" viewBox="0 0 400 400" preserveAspectRatio="xMidYMid slice"><rect width="400" height="400" fill="#efeeea"/>${DISEGNI[indice]}</svg>`;
  return new Response(svg, {
    headers: { "Content-Type": "image/svg+xml; charset=utf-8", "Cache-Control": "public, max-age=3600" },
  });
}
