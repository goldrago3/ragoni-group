// Le frasi dell'area riservata nelle due lingue: i testi di testi.ts con i loro segnaposto
// riempiti, i numeri in lettere, le condizioni del contratto, il testo degli avvisi. Funzioni
// pure (frasi.test.ts): le pagine non compongono frasi da sole, così le due lingue restano uguali.
import { mesiInteriTra, type Formula, type Posizione, type VoceStima } from "@/app/(interno)/investitori/valori";
import {
  formatoData,
  formatoDataBreve,
  formatoDataEstesa,
  formatoEuro,
  formatoMese,
  formatoMeseBreve,
  formatoNumero,
  formatoPercentuale,
  formatoSuperficie,
  maiuscolaIniziale,
  type Lingua,
} from "@/lib/formato";
import {
  statoArea,
  type CosaIncasso,
  type Esito,
  type OperazioneArea,
  type RigaRealizzato,
  type RigaStima,
  type StatoArea,
  type StatoTappa,
  type StatoUnitaArea,
  type TipoMovimento,
  type VoceRealizzato,
} from "./calcoli";
import type { TestiArea } from "./testi";

/** Riempie i segnaposto {nome}; quelli senza valore restano come sono (si vede subito che manca). */
export function riempi(testo: string, valori: Readonly<Record<string, string | number>>): string {
  return testo.replace(/\{(\w+)\}/g, (intero, chiave: string) => (Object.hasOwn(valori, chiave) ? String(valori[chiave]) : intero));
}

/**
 * Un importo come lo legge l'investitore: euro interi (specifica §2.4); i centesimi solo dove
 * l'importo li ha davvero e serve leggerli uguali alla ricevuta (movimenti, avvisi di pagamento).
 */
export function euro(valore: number, lingua: Lingua, centesimi = false): string {
  return formatoEuro(valore, { decimali: centesimi && !Number.isInteger(valore) ? 2 : 0, lingua });
}

/** La data breve delle tabelle: «30/04/2027», «30 Apr 2027» (specifica §2.4). */
export function dataBreve(data: string, lingua: Lingua): string {
  return lingua === "it" ? formatoData(data, { lingua }) : `${formatoDataBreve(data, { lingua })} ${data.slice(0, 4)}`;
}

/** La data lunga dei testi: «30 aprile 2027», «30 April 2027». */
export function dataLunga(data: string, lingua: Lingua): string {
  return formatoDataEstesa(data, { lingua });
}

/** «Dati aggiornati al 7 dicembre 2026»: il giorno dell'ultimo dato registrato. */
export function aggiornatoAl(t: TestiArea, lingua: Lingua, data: string): string {
  return riempi(t.comune.aggiornato, { data: dataLunga(data, lingua) });
}

/**
 * Gli avvisi da leggere accanto ad «Avvisi» nel menu: il numero si vede in un quadratino, i
 * lettori di schermo leggono questa frase (specifica §4, nav.nuovi). Null se non ce ne sono.
 */
export function contatoreAvvisi(t: TestiArea, daLeggere: number): { numero: number; testo: string } | null {
  if (!Number.isInteger(daLeggere) || daLeggere <= 0) return null;
  return { numero: daLeggere, testo: riempi(daLeggere === 1 ? t.nav.nuovi : t.nav.nuoviPiu, { n: daLeggere }) };
}

/** Da zero a cinque in lettere («due operazioni»), oltre in cifre. */
export function inLettere(n: number, t: TestiArea, lingua: Lingua): string {
  return t.numeri[n] ?? formatoNumero(n, { lingua });
}

// ─── Panoramica ─────────────────────────────────────────────────────────────────────────────

/** «Oggi hai 75.000 € in due operazioni aperte.», con la forma giusta per una e per nessuna. */
export function enunciato(t: TestiArea, lingua: Lingua, aperte: number, capitale: number): string {
  if (aperte === 0) return t.panoramica.enunciatoZero;
  const valori = { capitale: euro(capitale, lingua), n: inLettere(aperte, t, lingua) };
  return riempi(aperte === 1 ? t.panoramica.enunciatoUna : t.panoramica.enunciato, valori);
}

/** La frase sotto l'enunciato: operazioni chiuse, capitale rientrato, interessi e utili incassati. */
export function sottoEnunciato(t: TestiArea, lingua: Lingua, chiuse: number, rientrato: number, incassati: number): string {
  if (chiuse === 0 && rientrato === 0 && incassati === 0) return t.panoramica.sottoNiente;
  const valori = { rientrato: euro(rientrato, lingua), incassati: euro(incassati, lingua), n: maiuscolaIniziale(inLettere(chiuse, t, lingua)) };
  if (chiuse === 0) return riempi(t.panoramica.sottoNessunaChiusa, valori);
  if (chiuse === 1) return riempi(t.panoramica.sotto, valori);
  return riempi(t.panoramica.sottoChiuse, valori);
}

/**
 * «2 attive, 1 chiusa». La frase della specifica ha le parole al plurale e al singolare scritte
 * dentro: in italiano si accordano al numero.
 */
export function valoreOperazioni(t: TestiArea, lingua: Lingua, attive: number, chiuse: number): string {
  let testo = riempi(t.panoramica.cifre.operazioniValore, { attive, chiuse });
  if (lingua === "it") {
    if (attive === 1) testo = testo.replace("attive", "attiva");
    if (chiuse !== 1) testo = testo.replace("chiusa", "chiuse");
  }
  return testo;
}

/** «Tre operazioni: due aperte, una chiusa.», «Due operazioni, entrambe aperte.», «Una operazione, chiusa.» */
export function introOperazioni(t: TestiArea, lingua: Lingua, aperte: number, chiuse: number): string {
  const o = t.operazioni;
  const totale = aperte + chiuse;
  const lettere = (n: number) => inLettere(n, t, lingua);
  if (totale === 1) return riempi(o.introUna, { stato: aperte === 1 ? o.aperta : o.chiusa });
  const n = maiuscolaIniziale(lettere(totale));
  if (aperte === 0 || chiuse === 0) {
    return riempi(o.introTutte, { n, tutte: totale === 2 ? o.entrambe : o.tutte, stato: aperte > 0 ? o.aperte : o.chiuse });
  }
  return riempi(o.introDue, {
    n,
    aperte: `${lettere(aperte)} ${aperte === 1 ? o.aperta : o.aperte}`,
    chiuse: `${lettere(chiuse)} ${chiuse === 1 ? o.chiusa : o.chiuse}`,
  });
}

/** Che cosa è il prossimo incasso: «Interessi, rata 2 di 3», «Rimborso del capitale»… */
export function cosaIncasso(t: TestiArea, cosa: CosaIncasso): string {
  const p = t.panoramica;
  switch (cosa.tipo) {
    case "rata":
      return riempi(p.prossimoRata, { n: cosa.n, tot: cosa.di });
    case "interessi":
      return p.prossimoInteressi;
    case "rimborso":
      return p.prossimoRimborso;
    case "rientro":
      return cosa.prestito ? p.prossimoRientroPrestito : p.prossimoRientro;
  }
}

// ─── Operazioni ─────────────────────────────────────────────────────────────────────────────

export function nomeFormula(t: TestiArea, formula: Formula): string {
  if (formula === "prestito") return t.formule.prestito;
  if (formula === "quota_utile") return t.formule.quota;
  return t.formule.conto;
}

const PERIODICITA: Record<Lingua, Record<string, string>> = {
  it: {
    scadenza: "interessi alla scadenza",
    trimestrale: "interessi ogni tre mesi",
    semestrale: "interessi ogni sei mesi",
    annuale: "interessi ogni anno",
  },
  en: {
    scadenza: "interest at maturity",
    trimestrale: "interest every three months",
    semestrale: "interest every six months",
    annuale: "interest every year",
  },
};

/**
 * Le condizioni del contratto in una riga, nella lingua di chi legge: «8% annuo, interessi ogni
 * sei mesi, 18 mesi», «50% dell’utile, 24 mesi». Un dato che manca non si scrive (mai uno zero
 * inventato); senza niente da dire, stringa vuota.
 */
export function dettaglioContratto(
  p: Pick<Posizione, "formula" | "tassoAnnuo" | "periodicitaInteressi" | "quotaUtile" | "compensoPercentuale" | "compensoFisso" | "dataInizio" | "scadenza">,
  lingua: Lingua,
): string {
  const en = lingua === "en";
  const pct = (frazione: number) => formatoPercentuale(frazione, { decimali: 2, minimiDecimali: 0, lingua });
  const parti: string[] = [];
  if (p.formula === "prestito") {
    if (p.tassoAnnuo !== null) parti.push(en ? `${pct(p.tassoAnnuo)} a year` : `${pct(p.tassoAnnuo)} annuo`);
    if (p.periodicitaInteressi) parti.push(PERIODICITA[lingua][p.periodicitaInteressi] ?? "");
  } else if (p.formula === "quota_utile") {
    if (p.quotaUtile !== null) parti.push(en ? `${pct(p.quotaUtile)} of the profit` : `${pct(p.quotaUtile)} dell’utile`);
  } else {
    parti.push(p.quotaUtile === null ? (en ? "all the profit" : "tutto l’utile") : en ? `${pct(p.quotaUtile)} of the profit` : `${pct(p.quotaUtile)} dell’utile`);
    if (p.compensoPercentuale !== null) {
      parti.push(en ? `management fee ${pct(p.compensoPercentuale)} of the profit` : `compenso di gestione ${pct(p.compensoPercentuale)} dell’utile`);
    } else if (p.compensoFisso !== null) {
      parti.push(`${en ? "management fee" : "compenso di gestione"} ${euro(p.compensoFisso, lingua, true)}`);
    }
  }
  const mesi = p.dataInizio && p.scadenza ? mesiInteriTra(p.dataInizio, p.scadenza) : null;
  if (mesi !== null) parti.push(mesi === 1 ? (en ? "1 month" : "1 mese") : en ? `${mesi} months` : `${mesi} mesi`);
  return parti.filter((parte) => parte !== "").join(", ");
}

/** Il tipo di operazione: «Frazionamento»; per un immobile comprato all'asta, «Asta, frazionamento». */
export function nomeTipo(t: TestiArea, tipo: string | null, canale: string | null): string | null {
  const nomi: Record<string, string> = {
    frazionamento: t.tipi.frazionamento,
    cambio_uso: t.tipi.cambioUso,
    ristrutturazione: t.tipi.ristrutturazione,
    rivendita: t.tipi.rivendita,
    altro: t.tipi.altro,
  };
  const base = tipo ? (nomi[tipo] ?? null) : null;
  if (canale === "asta") return base ? `${t.tipi.asta}, ${base.charAt(0).toLocaleLowerCase()}${base.slice(1)}` : t.tipi.asta;
  return base;
}

export function nomeStato(t: TestiArea, stato: StatoArea): string {
  const s = t.statoOperazione;
  const nomi: Record<StatoArea, string> = {
    acquisto: s.acquisto,
    acquistata: s.acquistata,
    lavori: s.lavori,
    inVendita: s.inVendita,
    venduta: s.venduta,
    chiusa: s.chiusa,
    interrotta: s.interrotta,
  };
  return nomi[stato];
}

export function nomeMovimento(t: TestiArea, tipo: TipoMovimento): string {
  return t.movimenti.tipi[tipo];
}

/** Un mese 'AAAA-MM' per esteso: «aprile 2027», «April 2027». */
export function testoMese(mese: string, lingua: Lingua, breve = false): string {
  const giorno = `${mese.slice(0, 7)}-01`;
  return breve ? formatoMeseBreve(giorno, { lingua }) : formatoMese(giorno, { lingua });
}

/** «18 mesi», «1 mese». */
export function testoMesi(t: TestiArea, mesi: number): string {
  return mesi === 1 ? t.comune.mese : riempi(t.comune.mesi, { n: mesi });
}

/** Il valore di una stima come si legge: euro interi, il mese per esteso, i mesi. */
export function testoValoreStima(t: TestiArea, lingua: Lingua, riga: Pick<RigaStima, "tipo">, valore: string): string {
  if (riga.tipo === "euro") return euro(Number(valore), lingua);
  if (riga.tipo === "mese") return testoMese(valore, lingua);
  return testoMesi(t, Number(valore));
}

/** Il nome di una voce di stima per l'investitore (il rientro qui è un mese, non un importo). */
export function nomeVoceStima(t: TestiArea, voce: VoceStima): string {
  const nomi: Record<VoceStima, string> = {
    interessi_da_ricevere: t.voci.interessiDaRicevere,
    utile: t.voci.utile,
    rimborso: t.voci.rimborso,
    rientro: t.voci.rientroMese,
    chiusura: t.voci.chiusura,
    durata: t.voci.durata,
  };
  return nomi[voce];
}

export function nomeVoceRealizzato(t: TestiArea, voce: VoceRealizzato): string {
  const nomi: Record<VoceRealizzato, string> = {
    versato: t.voci.versato,
    interessi: t.voci.interessi,
    rientrato: t.voci.rientrato,
    incassato: t.voci.incassato,
    unitaVendute: t.voci.unitaVendute,
    utile: t.voci.utile,
    durata: t.voci.durata,
  };
  return nomi[voce];
}

/** Il valore di una riga di «Realizzato»: euro, unità vendute su quante, durata in mesi; null se non si sa. */
export function valoreRealizzato(t: TestiArea, lingua: Lingua, riga: RigaRealizzato): string | null {
  if (riga.valore === null) return null;
  if (riga.voce === "unitaVendute") return riempi(t.voci.valoreUnita, { n: riga.valore, tot: riga.su ?? 0 });
  if (riga.voce === "durata") return testoMesi(t, riga.valore);
  return euro(riga.valore, lingua);
}

/** Sotto la riga, il giorno del movimento: «il 15/01/2026», oppure «ultimo il …» se sono più d'uno. */
export function quandoRealizzato(t: TestiArea, lingua: Lingua, riga: RigaRealizzato): string | null {
  if (!riga.data) return null;
  return riempi(riga.movimenti > 1 ? t.comune.ultimoIl : t.comune.il, { data: dataBreve(riga.data, lingua) });
}

export function testoEsito(t: TestiArea, esito: Esito): string {
  const frasi: Record<Esito, string> = {
    sopra: t.scheda.esitoSopra,
    target: t.scheda.esitoTarget,
    tra: t.scheda.esitoTra,
    sotto: t.scheda.esitoSotto,
  };
  return frasi[esito];
}

/** Per i lettori di schermo, accanto al nome della tappa: «fatto», «in corso», «da fare». */
export function testoStatoTappa(t: TestiArea, stato: StatoTappa): string {
  if (stato === "fatto") return t.comune.fatto;
  if (stato === "inCorso") return t.comune.inCorso;
  return t.comune.daFare;
}

export function nomeStatoUnita(t: TestiArea, stato: StatoUnitaArea): string {
  return t.scheda.statiUnita[stato];
}

// ─── Lavori ─────────────────────────────────────────────────────────────────────────────────

export interface DescrizioneLavori {
  /** La frase: «55% fatto, 62% previsto a oggi», «Finiti, 28/11/2025», «Non ancora iniziati». */
  testo: string;
  /** Per la barra, solo durante i lavori: fatto e previsto a oggi (0-100). */
  realizzato: number | null;
  previsto: number | null;
  /** La prossima tappa del cantiere, durante i lavori. */
  prossima: string | null;
}

/**
 * I lavori di un'operazione come li dice l'area: in elenco (frasi brevi, senza punto) o nella
 * scheda (frasi intere). Null per un'operazione interrotta: non c'è niente da dire.
 */
export function descriviLavori(
  t: TestiArea,
  lingua: Lingua,
  operazione: Pick<OperazioneArea, "stato" | "unita" | "fineLavori" | "lavoriRealizzato" | "lavoriPrevisto" | "prossimaTappa" | "prossimaData">,
  dove: "elenco" | "scheda",
): DescrizioneLavori | null {
  const o = t.operazioni;
  const s = t.scheda;
  const elenco = dove === "elenco";
  const stato = statoArea(operazione);
  if (stato === "interrotta") return null;
  const nessuno = { realizzato: null, previsto: null, prossima: null };
  if (stato === "lavori") {
    const r = operazione.lavoriRealizzato;
    const p = operazione.lavoriPrevisto;
    const cosa = operazione.prossimaTappa;
    const data = operazione.prossimaData;
    const prossima = !cosa
      ? null
      : data
        ? riempi(elenco ? o.prossimaValore : s.prossima, { cosa, data: dataLunga(data, lingua) })
        : riempi(elenco ? o.prossimaSenzaData : s.prossimaSenzaData, { cosa });
    if (r === null) return { ...nessuno, testo: elenco ? o.lavoriNonDisponibili : s.lavoriNonDisponibili, prossima };
    const testo = p === null ? riempi(elenco ? o.lavoriSoloFatto : s.lavoriSoloFatto, { r }) : riempi(elenco ? o.lavoriValore : s.lavoriTesto, { r, p });
    return { testo, realizzato: r, previsto: p, prossima };
  }
  if (operazione.fineLavori) {
    return { ...nessuno, testo: riempi(elenco ? o.lavoriFinitiIl : s.lavoriFiniti, { data: dataBreve(operazione.fineLavori, lingua) }) };
  }
  if (stato === "acquisto" || stato === "acquistata") return { ...nessuno, testo: elenco ? o.lavoriNonIniziati : s.lavoriNonIniziati };
  return { ...nessuno, testo: elenco ? o.lavoriFiniti : s.lavoriFinitiSenzaData };
}

// ─── Avvisi ─────────────────────────────────────────────────────────────────────────────────

export type TipoAvvisoArea = "lavori" | "venduta" | "pagamento";

function numero(valore: unknown): number | null {
  if (typeof valore === "number" && Number.isFinite(valore)) return valore;
  if (typeof valore === "string" && valore.trim() !== "" && Number.isFinite(Number(valore))) return Number(valore);
  return null;
}

function testo(valore: unknown): string | null {
  return typeof valore === "string" && valore.trim() !== "" ? valore : null;
}

const MOVIMENTO_AVVISO: Record<string, "rimborso" | "interessi" | "utile"> = {
  rimborso_capitale: "rimborso",
  interessi: "interessi",
  distribuzione_utile: "utile",
};

/**
 * Il testo di un avviso: il fatto e il numero, senza commenti (specifica §6.11). I dettagli
 * arrivano dal database così come i trigger li hanno scritti; se mancano, il testo resta vuoto e
 * basta il titolo del tipo.
 */
export function testoAvviso(t: TestiArea, lingua: Lingua, tipo: TipoAvvisoArea, dettagli: Readonly<Record<string, unknown>>): string {
  const a = t.avvisi;
  if (tipo === "pagamento") {
    const importo = numero(dettagli.importo);
    const movimento = MOVIMENTO_AVVISO[String(dettagli.movimento)];
    if (importo === null || !movimento) return "";
    return riempi(a.pagamento, { movimento: a.movimenti[movimento], importo: euro(importo, lingua, true) });
  }
  if (tipo === "venduta") {
    const unita = testo(dettagli.unita);
    if (!unita) return "";
    const prezzo = numero(dettagli.prezzo);
    const mq = numero(dettagli.mq);
    if (prezzo === null) return riempi(a.vendutaSenzaPrezzo, { unita });
    const valori = { unita, prezzo: euro(prezzo, lingua), mq: mq === null ? "" : formatoSuperficie(mq, { lingua }) };
    return riempi(mq === null ? a.venduta : a.vendutaMq, valori);
  }
  const realizzato = numero(dettagli.realizzato);
  if (realizzato === null) return "";
  const previsto = numero(dettagli.previsto);
  return previsto === null ? riempi(a.lavoriSoloFatto, { r: realizzato }) : riempi(a.lavori, { r: realizzato, p: previsto });
}

export function titoloAvviso(t: TestiArea, tipo: TipoAvvisoArea): string {
  return t.avvisi.tipi[tipo];
}

// ─── Profilo ────────────────────────────────────────────────────────────────────────────────

/** Le ultime cifre dell'IBAN lette una per una dai lettori di schermo: «4 2 1». */
export function cifreUnaAUna(cifre: string): string {
  return cifre.split("").join(" ");
}

/** L'indirizzo su una riga: «Via delle Prove 1, 09100 Città Esempio (CA)»; null se non c'è niente. */
export function indirizzoSuUnaRiga(dati: {
  indirizzo: string | null;
  cap: string | null;
  comune: string | null;
  provincia: string | null;
  nazione: string | null;
}): string | null {
  const luogo = [dati.cap, dati.comune].filter((v): v is string => !!v && v.trim() !== "").join(" ");
  const conProvincia = luogo && dati.provincia ? `${luogo} (${dati.provincia})` : luogo;
  const parti = [dati.indirizzo, conProvincia, dati.nazione && dati.nazione !== "IT" ? dati.nazione : null].filter(
    (v): v is string => !!v && v.trim() !== "",
  );
  return parti.length > 0 ? parti.join(", ") : null;
}

/** Il formato e il peso di un file: «PDF, 412 KB». */
export function formatoFile(t: TestiArea, mime: string, nomeFile: string, byte: number): string {
  const kb = Math.max(1, Math.round(byte / 1024));
  if (mime === "application/pdf") return riempi(t.comune.pdf, { kb });
  const estensione = nomeFile.includes(".") ? (nomeFile.split(".").pop() ?? "") : "";
  const formato = (estensione || mime.split("/").pop() || "file").toUpperCase();
  return riempi(t.documenti.file, { formato, kb });
}

// I messaggi del cambio password arrivano in italiano da src/server/auth (sono gli stessi del
// gestionale): per l'area in inglese si traducono qui, riconoscendoli dall'inizio.
const PASSWORD_IN_INGLESE: readonly [RegExp, string][] = [
  [/^Troppi tentativi/, "Too many attempts. Try again in 15 minutes."],
  [/^La sessione è scaduta/, "Your session has expired: sign in again."],
  [/^Non è stato possibile cambiare la password/, "The password could not be changed. Try again."],
  [/^La password attuale non è corretta/, "The current password is not correct."],
  [/^La password nuova deve essere diversa/, "The new password must be different from the current one."],
  [/^La password deve avere almeno (\d+) caratteri/, "The password must have at least $1 characters."],
  [
    /^La password è troppo lunga: può avere al massimo (\d+) caratteri/,
    "The password is too long: it can have at most $1 characters, and accented letters, symbols and emoji count as two or more.",
  ],
  [/^La password non può essere un solo carattere ripetuto/, "The password cannot be a single repeated character."],
  [/^Questa password è tra le più usate/, "This password is among the most used in the world and is guessed in a few attempts: choose another one."],
  [/^La password non può contenere il nome dell.azienda/, "The password cannot contain the name of the company or of the system (ragoni, renovation, gestionale)."],
  [/^La password non può contenere il tuo nome/, "The password cannot contain your first or last name."],
  [/^La password non può contenere la tua email/, "The password cannot contain your email."],
  [/^Le due password nuove non coincidono/, "The two new passwords do not match."],
];

export function messaggioPassword(messaggio: string, lingua: Lingua): string {
  if (lingua === "it") return messaggio;
  for (const [modello, inglese] of PASSWORD_IN_INGLESE) {
    const trovato = modello.exec(messaggio);
    if (trovato) return inglese.replace("$1", trovato[1] ?? "");
  }
  return "The password could not be changed. Try again.";
}
