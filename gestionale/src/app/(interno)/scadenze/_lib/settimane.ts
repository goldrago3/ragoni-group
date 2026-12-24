// Le scadenze divise per settimana, da lunedì a domenica, come si guarda un'agenda: prima quelle
// già passate (da fare subito), poi questa settimana, la prossima e le seguenti. Puro: le date sono
// giorni di calendario 'AAAA-MM-GG' (a Roma, già calcolati dal server), i conti in UTC.

const MESI = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];

const GIORNI = ["domenica", "lunedì", "martedì", "mercoledì", "giovedì", "venerdì", "sabato"];

const GIORNO_MS = 86_400_000;

function inMs(data: string): number {
  const [anno, mese, giorno] = data.split("-").map(Number);
  return Date.UTC(anno ?? 1970, (mese ?? 1) - 1, giorno ?? 1);
}

function daMs(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/** Il lunedì della settimana della data. */
export function lunediDi(data: string): string {
  const ms = inMs(data);
  const giorno = new Date(ms).getUTCDay(); // 0 domenica … 6 sabato
  return daMs(ms - ((giorno + 6) % 7) * GIORNO_MS);
}

/** La data spostata di n giorni. */
export function piuGiorni(data: string, giorni: number): string {
  return daMs(inMs(data) + giorni * GIORNO_MS);
}

/** «dal 14 al 20 dicembre», «dal 28 dicembre al 3 gennaio». */
export function periodo(inizio: string, fine: string): string {
  const [, meseInizio, giornoInizio] = inizio.split("-").map(Number);
  const [, meseFine, giornoFine] = fine.split("-").map(Number);
  const nomeInizio = MESI[(meseInizio ?? 1) - 1] ?? "";
  const nomeFine = MESI[(meseFine ?? 1) - 1] ?? "";
  return meseInizio === meseFine ? `dal ${giornoInizio} al ${giornoFine} ${nomeFine}` : `dal ${giornoInizio} ${nomeInizio} al ${giornoFine} ${nomeFine}`;
}

export interface Settimana<T> {
  /** Il lunedì, 'AAAA-MM-GG': chiave e ancora (#settimana-AAAA-MM-GG). */
  inizio: string;
  /** La domenica. */
  fine: string;
  titolo: string;
  /** «dal 14 al 20 dicembre». */
  periodo: string;
  voci: T[];
}

export interface Agenda<T> {
  /** Prima di oggi, ancora aperte: dalla più vecchia. */
  scadute: T[];
  /** Da questa settimana in poi, anche le settimane vuote fino all'orizzonte (si vede che sono libere). */
  settimane: Settimana<T>[];
}

/**
 * Divide le voci: le scadute prima di oggi, le altre nella loro settimana, per `settimane`
 * settimane a partire da quella di oggi. Le voci oltre l'orizzonte si lasciano fuori (le chiede
 * il server già filtrate). L'ordine dentro ogni gruppo resta quello dato.
 */
export function dividiPerSettimana<T extends { data: string }>(voci: readonly T[], oggi: string, settimane: number): Agenda<T> {
  const primoLunedi = lunediDi(oggi);
  const gruppi: Settimana<T>[] = [];
  for (let i = 0; i < Math.max(1, settimane); i += 1) {
    const inizio = piuGiorni(primoLunedi, i * 7);
    const fine = piuGiorni(inizio, 6);
    gruppi.push({
      inizio,
      fine,
      titolo: i === 0 ? "Questa settimana" : i === 1 ? "La prossima settimana" : `Tra ${i} settimane`,
      periodo: periodo(inizio, fine),
      voci: [],
    });
  }
  const scadute: T[] = [];
  for (const voce of voci) {
    if (voce.data < oggi) {
      scadute.push(voce);
      continue;
    }
    const indice = Math.floor((inMs(voce.data) - inMs(primoLunedi)) / (7 * GIORNO_MS));
    gruppi[indice]?.voci.push(voce);
  }
  return { scadute, settimane: gruppi };
}

export interface Giorno<T> {
  data: string;
  voci: T[];
}

/** Le voci di una settimana raggruppate per giorno, nell'ordine dato (il server le dà già per data). */
export function perGiorno<T extends { data: string }>(voci: readonly T[]): Giorno<T>[] {
  const giorni: Giorno<T>[] = [];
  for (const voce of voci) {
    const ultimo = giorni.at(-1);
    if (ultimo && ultimo.data === voce.data) ultimo.voci.push(voce);
    else giorni.push({ data: voce.data, voci: [voce] });
  }
  return giorni;
}

export interface NomeGiorno {
  /** «Oggi», «Domani» o il giorno della settimana con la maiuscola: «Venerdì». */
  nome: string;
  /** Sotto, in piccolo: «25 dicembre»; per oggi e domani anche il giorno, «mercoledì 23 dicembre». */
  data: string;
}

/** Il giorno come lo dice un'agenda: prima la parola che serve («Oggi», «Venerdì»), poi la data. */
export function nomeGiorno(data: string, oggi: string): NomeGiorno {
  const [, mese, giorno] = data.split("-").map(Number);
  const settimana = GIORNI[new Date(inMs(data)).getUTCDay()] ?? "";
  const numero = `${giorno ?? 1} ${MESI[(mese ?? 1) - 1] ?? ""}`;
  if (data === oggi) return { nome: "Oggi", data: `${settimana} ${numero}` };
  if (data === piuGiorni(oggi, 1)) return { nome: "Domani", data: `${settimana} ${numero}` };
  return { nome: settimana.charAt(0).toLocaleUpperCase("it-IT") + settimana.slice(1), data: numero };
}
