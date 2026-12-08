// Il link di un annuncio o di una procedura, ripulito: due link che portano alla stessa pagina
// devono risultare uguali, così il controllo dei doppioni funziona. Si tolgono i parametri di
// tracciamento, il frammento, «www.» e la barra finale; host in minuscolo, sempre https.

const TRACCIAMENTO = /^(utm_[a-z]+|fbclid|gclid|gclsrc|dclid|msclkid|mc_cid|mc_eid|yclid|igshid|_hs[a-z]+|ref|ref_src|source|from|si|s_kwcid|campaign|adgroup|tracking|trk)$/i;

export function normalizzaLink(testo: string): string | null {
  const pulito = testo.trim();
  if (!pulito) return null;
  let indirizzo: URL;
  try {
    indirizzo = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(pulito) ? pulito : `https://${pulito}`);
  } catch {
    return null;
  }
  if (indirizzo.protocol !== "https:" && indirizzo.protocol !== "http:") return null;
  if (!indirizzo.hostname.includes(".")) return null;
  indirizzo.protocol = "https:";
  indirizzo.hostname = indirizzo.hostname.toLowerCase().replace(/^www\./, "");
  indirizzo.hash = "";
  indirizzo.username = "";
  indirizzo.password = "";
  indirizzo.port = "";
  for (const chiave of [...indirizzo.searchParams.keys()]) {
    if (TRACCIAMENTO.test(chiave)) indirizzo.searchParams.delete(chiave);
  }
  indirizzo.searchParams.sort();
  let risultato = indirizzo.toString();
  if (indirizzo.pathname.length > 1 && risultato.endsWith("/") && !indirizzo.search) risultato = risultato.slice(0, -1);
  if (indirizzo.pathname === "/" && !indirizzo.search) risultato = risultato.replace(/\/$/, "");
  return risultato.length <= 600 ? risultato : null;
}
